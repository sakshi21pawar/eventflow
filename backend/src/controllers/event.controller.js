import crypto from 'node:crypto';
import Event from '../models/Event.js';
import Endpoint from '../models/Endpoint.js';
import Delivery from '../models/Delivery.js';
import { generateEventId } from '../utils/ids.js';
import { deliveryQueue, DEFAULT_DELIVERY_JOB_OPTIONS } from '../queues/delivery.queue.js';

const canonicalize = (value) => {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonicalize(value[key])])
    );
  }
  return value;
};

const hashPayload = (type, data) =>
  crypto.createHash('sha256').update(JSON.stringify(canonicalize({ type, data }))).digest('hex');

const respondForExistingEvent = async (res, event, payloadHash) => {
  if (event.idempotencyPayloadHash !== payloadHash) {
    return res.status(409).json({
      error: 'Idempotency-Key has already been used with a different event type or payload.',
      eventId: event.eventId,
    });
  }

  const expectedDeliveries = await Endpoint.countDocuments({
    workspaceId: event.workspaceId,
    enabled: true,
    subscribedEvents: { $in: [event.type, '*'] },
  });
  let deliveries = [];
  for (let check = 0; check < 10; check += 1) {
    deliveries = await Delivery.find({ workspaceId: event.workspaceId, eventId: event.eventId })
      .select('_id status')
      .lean();
    if (deliveries.length || !expectedDeliveries) break;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  if (expectedDeliveries && !deliveries.length) {
    return res.status(503).json({
      error: 'The original event is still being queued. Retry this request with the same Idempotency-Key.',
      eventId: event.eventId,
      status: 'queue_pending',
    });
  }
  return res.status(202).json({
    message: 'Duplicate request. The original event and deliveries are unchanged.',
    eventId: event.eventId,
    deliveriesCreated: deliveries.length,
    deliveries: deliveries.map(({ _id, status }) => ({ deliveryId: _id, status })),
    status: 'accepted',
    idempotentReplay: true,
  });
};

/**
 * Event Ingestion Controller
 * POST /api/v1/events
 * Ingests an incoming event from producer apps, matches subscribed endpoints,
 * provisions Delivery records, and enqueues BullMQ delivery jobs.
 */
export const ingestEvent = async (req, res, next) => {
  try {
    const workspaceId = req.workspaceId;
    const body = req.body || {};

    const type = body.type || body.eventType;
    const data = body.data !== undefined ? body.data : body.payload;

    // 1. Validate required fields
    if (!type || typeof type !== 'string' || !type.trim()) {
      return res.status(400).json({
        error: 'Event type is required (e.g. "payment.completed").',
      });
    }

    if (data === undefined || data === null || typeof data !== 'object') {
      return res.status(400).json({
        error: 'Event data payload is required and must be a valid JSON object.',
      });
    }

    const eventType = type.trim();
    const rawIdempotencyKey = req.get('Idempotency-Key');
    const idempotencyKey = rawIdempotencyKey?.trim();
    if (
      rawIdempotencyKey !== undefined &&
      (!idempotencyKey || idempotencyKey.length > 255 || /[\r\n]/.test(idempotencyKey))
    ) {
      return res.status(400).json({ error: 'Idempotency-Key must be 1 to 255 characters.' });
    }
    const payloadHash = idempotencyKey ? hashPayload(eventType, data) : null;

    // Fast path for producer retries. The unique database index below remains
    // the authority when concurrent requests both pass this lookup.
    if (idempotencyKey) {
      const existing = await Event.findOne({ workspaceId, idempotencyKey }).select('+idempotencyPayloadHash');
      if (existing) return respondForExistingEvent(res, existing, payloadHash);
    }

    // 2. Generate unique public event ID (evt_...)
    const eventId = generateEventId();

    // 3. Save Event in MongoDB
    let event;
    try {
      event = await Event.create({
        workspaceId,
        eventId,
        type: eventType,
        data,
        ...(idempotencyKey
          ? { idempotencyKey, idempotencyPayloadHash: payloadHash }
          : {}),
      });
    } catch (createError) {
      if (idempotencyKey && createError.code === 11000) {
        const winner = await Event.findOne({ workspaceId, idempotencyKey }).select('+idempotencyPayloadHash');
        if (winner) return respondForExistingEvent(res, winner, payloadHash);
      }
      throw createError;
    }

    // 4. Find enabled endpoints in this workspace subscribing to this event type (or wildcard '*')
    const matchingEndpoints = await Endpoint.find({
      workspaceId,
      enabled: true,
      subscribedEvents: { $in: [eventType, '*'] },
    });

    // 5. Create pending Delivery documents for matching endpoints
    let deliveriesCreated = 0;
    let createdDeliveries = [];
    if (matchingEndpoints.length > 0) {
      const deliveryDocs = matchingEndpoints.map((endpoint) => ({
        workspaceId,
        eventId: event.eventId,
        endpointId: endpoint._id,
        status: 'pending',
        attemptCount: 0,
      }));

      createdDeliveries = await Delivery.insertMany(deliveryDocs);
      deliveriesCreated = createdDeliveries.length;

      // 6. Enqueue BullMQ job for each newly created Delivery
      // Job payload contains only { deliveryId } so Worker retrieves fresh MongoDB records
      try {
        const jobs = createdDeliveries.map((delivery) => ({
          name: 'send-webhook',
          data: { deliveryId: delivery._id.toString() },
          opts: {
            ...DEFAULT_DELIVERY_JOB_OPTIONS,
            jobId: `delivery-${delivery._id.toString()}`,
          },
        }));

        await deliveryQueue.addBulk(jobs);
      } catch (queueError) {
        console.error('[Event Ingestion Error] Failed to enqueue BullMQ jobs:', queueError.message);

        // Deliveries are safely saved in MongoDB with status 'pending' (for future sweeper re-enqueue).
        // Report 503 so producer is aware jobs could not be queued immediately.
        return res.status(503).json({
          error: 'Event recorded, but failed to queue delivery jobs. Deliveries remain pending.',
          eventId: event.eventId,
          deliveriesCreated,
          status: 'queue_failed',
        });
      }
    }

    // 7. Return HTTP 202 Accepted
    return res.status(202).json({
      message:
        deliveriesCreated > 0
          ? 'Event accepted and queued for delivery.'
          : 'Event accepted, but no matching enabled endpoints found.',
      eventId: event.eventId,
      deliveriesCreated,
      deliveries: createdDeliveries.map((delivery) => ({
        deliveryId: delivery._id,
        endpointId: delivery.endpointId,
        status: delivery.status,
      })),
      status: 'accepted',
    });
  } catch (error) {
    next(error);
  }
};

export default {
  ingestEvent,
};
