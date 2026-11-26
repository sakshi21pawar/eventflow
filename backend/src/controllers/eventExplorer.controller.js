import mongoose from 'mongoose';
import Delivery from '../models/Delivery.js';
import Endpoint from '../models/Endpoint.js';
import Event from '../models/Event.js';

const EVENT_ID_PATTERN = /^evt_[a-zA-Z0-9_-]{1,128}$/;
const PAGE_SIZE_MAX = 100;

const badRequest = (res, error) => res.status(400).json({ error });

const parseIntegerQuery = (value, fallback, label, max = Number.MAX_SAFE_INTEGER) => {
  if (value === undefined) return { value: fallback };
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return { error: `${label} must be a positive integer.` };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) return { error: `${label} must be between 1 and ${max}.` };
  return { value: parsed };
};

const parseDate = (value, label, endOfDay = false) => {
  if (value === undefined) return { value: undefined };
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { error: `${label} must use YYYY-MM-DD format.` };
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return { error: `${label} is not a valid calendar date.` };
  }
  if (endOfDay) date.setUTCDate(date.getUTCDate() + 1);
  return { value: date };
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Event status is the most severe delivery state: permanent failure, failure,
 * processing, pending, then success. Events with no deliveries remain distinct.
 */
const deriveEventStatus = (statuses) => {
  if (!statuses.length) return 'no_deliveries';
  if (statuses.includes('failed_permanent')) return 'failed_permanent';
  if (statuses.includes('failed')) return 'failed';
  if (statuses.includes('processing')) return 'processing';
  if (statuses.includes('pending')) return 'pending';
  return 'success';
};

const requireWorkspaceId = (req, res) => {
  const id = req.user?.workspaceId;
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    res.status(403).json({ error: 'Authenticated user has no valid workspace.' });
    return null;
  }
  return new mongoose.Types.ObjectId(id);
};

export const listEventTypes = async (req, res, next) => {
  try {
    const workspaceId = requireWorkspaceId(req, res);
    if (!workspaceId) return;
    const types = await Event.distinct('type', { workspaceId });
    return res.json({ types: types.sort((a, b) => a.localeCompare(b)) });
  } catch (error) {
    next(error);
  }
};

export const listEvents = async (req, res, next) => {
  try {
    const workspaceId = requireWorkspaceId(req, res);
    if (!workspaceId) return;

    const pageResult = parseIntegerQuery(req.query.page, 1, 'page');
    if (pageResult.error) return badRequest(res, pageResult.error);
    const pageSizeResult = parseIntegerQuery(req.query.pageSize, 10, 'pageSize', PAGE_SIZE_MAX);
    if (pageSizeResult.error) return badRequest(res, pageSizeResult.error);

    const pageSize = pageSizeResult.value;
    let page = pageResult.value;
    const { search, type } = req.query;
    if (search !== undefined && (typeof search !== 'string' || search.length > 200)) {
      return badRequest(res, 'search must be a string no longer than 200 characters.');
    }
    if (type !== undefined && (typeof type !== 'string' || type.length > 120)) {
      return badRequest(res, 'type must be a string no longer than 120 characters.');
    }

    const fromResult = parseDate(req.query.from, 'from');
    if (fromResult.error) return badRequest(res, fromResult.error);
    const toResult = parseDate(req.query.to, 'to', true);
    if (toResult.error) return badRequest(res, toResult.error);
    if (fromResult.value && toResult.value && fromResult.value >= toResult.value) {
      return badRequest(res, 'from must be on or before to.');
    }

    const filter = { workspaceId };
    if (type) filter.type = type;
    if (search?.trim()) {
      const expression = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ eventId: expression }, { type: expression }];
    }
    if (fromResult.value || toResult.value) {
      filter.createdAt = {};
      if (fromResult.value) filter.createdAt.$gte = fromResult.value;
      if (toResult.value) filter.createdAt.$lt = toResult.value;
    }

    const total = await Event.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    page = Math.min(page, totalPages);
    const events = await Event.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .select('eventId type createdAt');

    const eventIds = events.map((event) => event.eventId);
    const deliveryRows = eventIds.length
      ? await Delivery.aggregate([
          { $match: { workspaceId, eventId: { $in: eventIds } } },
          { $group: { _id: { eventId: '$eventId', status: '$status' }, count: { $sum: 1 } } },
        ])
      : [];
    const deliveriesByEvent = new Map();
    for (const row of deliveryRows) {
      const current = deliveriesByEvent.get(row._id.eventId) || { count: 0, statuses: [] };
      current.count += row.count;
      current.statuses.push(row._id.status);
      deliveriesByEvent.set(row._id.eventId, current);
    }

    return res.json({
      events: events.map((event) => {
        const deliverySummary = deliveriesByEvent.get(event.eventId) || { count: 0, statuses: [] };
        return {
          eventId: event.eventId,
          type: event.type,
          createdAt: event.createdAt,
          deliveryCount: deliverySummary.count,
          status: deriveEventStatus(deliverySummary.statuses),
        };
      }),
      pagination: { page, pageSize, total, totalPages },
    });
  } catch (error) {
    next(error);
  }
};

export const getEventDetails = async (req, res, next) => {
  try {
    const workspaceId = requireWorkspaceId(req, res);
    if (!workspaceId) return;
    const { eventId } = req.params;
    if (typeof eventId !== 'string' || !EVENT_ID_PATTERN.test(eventId)) {
      return res.status(400).json({ error: 'Event ID must be a valid evt_ identifier.' });
    }

    const event = await Event.findOne({ workspaceId, eventId }).select('workspaceId eventId type data createdAt updatedAt').lean();
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const deliveries = await Delivery.find({ workspaceId, eventId })
      .sort({ createdAt: 1 })
      .populate({ path: 'endpointId', select: 'name url', match: { workspaceId } })
      .select('_id endpointId status attemptCount createdAt')
      .lean();

    return res.json({
      event,
      status: deriveEventStatus(deliveries.map((delivery) => delivery.status)),
      deliveries: deliveries.map((delivery) => ({
        deliveryId: delivery._id,
        endpoint: delivery.endpointId
          ? { id: delivery.endpointId._id, name: delivery.endpointId.name, url: delivery.endpointId.url }
          : null,
        status: delivery.status,
        attemptCount: delivery.attemptCount,
        createdAt: delivery.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
};

export default { listEventTypes, listEvents, getEventDetails };
