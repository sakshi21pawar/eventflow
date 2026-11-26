import { randomUUID } from 'node:crypto';
import { Worker } from 'bullmq';
import { redisConfig } from '../config/redis.js';
import { DELIVERY_QUEUE_NAME, MAX_HTTP_DELIVERY_ATTEMPTS } from '../queues/delivery.queue.js';
import Delivery from '../models/Delivery.js';
import DeliveryAttempt from '../models/DeliveryAttempt.js';
import Event from '../models/Event.js';
import Endpoint from '../models/Endpoint.js';
import { resolvePublicHttpUrl } from '../utils/ssrf.js';
import { postJsonToResolvedPublicUrl } from '../utils/webhookHttp.js';
import { createWebhookSignature } from '../utils/webhookSignature.js';

/**
 * Processes a single webhook delivery job with attempt tracking and retry support.
 * @param {import('bullmq').Job} job
 */
export const processDeliveryJob = async (job) => {
  const { deliveryId } = job.data || {};

  if (!deliveryId) {
    throw new Error(`Job ${job.id} missing deliveryId in payload.`);
  }

  const jobId = String(job.id);
  const delivery = await Delivery.findById(deliveryId);
  if (!delivery) {
    throw new Error(`Delivery record not found: ${deliveryId}`);
  }

  if (delivery.status === 'success' || delivery.status === 'failed_permanent') {
    return {
      deliveryId,
      status: delivery.status === 'success' ? 'already_delivered' : 'already_failed_permanent',
      skipped: true,
    };
  }

  // Claim a retryable or ownerless legacy processing record atomically. A
  // fresh token distinguishes two executions of the same BullMQ job ID.
  const processingToken = randomUUID();
  const claimedDelivery = await Delivery.findOneAndUpdate(
    {
      _id: delivery._id,
      $or: [
        { status: { $in: ['pending', 'failed'] } },
        { status: 'processing', processingJobId: null, processingToken: null },
      ],
    },
    {
      $set: { status: 'processing', processingJobId: jobId, processingToken },
    },
    { new: true }
  );
  if (!claimedDelivery) {
    const current = await Delivery.findById(delivery._id).select('status').lean();
    if (current?.status === 'success' || current?.status === 'failed_permanent') {
      return {
        deliveryId: delivery._id.toString(),
        status: current.status === 'success' ? 'already_delivered' : 'already_failed_permanent',
        skipped: true,
      };
    }
    // Returning normally would make BullMQ mark this job completed and drop
    // its retries. Throwing keeps the conflict retryable without sending HTTP.
    const conflictError = new Error(`Delivery ${deliveryId} is owned by another active processing attempt.`);
    conflictError.code = 'DELIVERY_CLAIM_CONFLICT';
    throw conflictError;
  }

  const finishOwnedDelivery = async (status) => {
    const result = await Delivery.updateOne(
      { _id: delivery._id, status: 'processing', processingJobId: jobId, processingToken },
      { $set: { status, processingJobId: null, processingToken: null } }
    );
    if (result.matchedCount !== 1) {
      throw new Error(`Processing ownership was lost for delivery ${deliveryId}.`);
    }
  };

  let event;
  let endpoint;
  let target;
  try {
    [event, endpoint] = await Promise.all([
      Event.findOne({ eventId: claimedDelivery.eventId, workspaceId: claimedDelivery.workspaceId }),
      Endpoint.findOne({ _id: claimedDelivery.endpointId, workspaceId: claimedDelivery.workspaceId }),
    ]);
    if (!event) throw new Error(`Event ${claimedDelivery.eventId} not found for delivery ${deliveryId}.`);
    if (!endpoint) throw new Error(`Endpoint ${claimedDelivery.endpointId} not found for delivery ${deliveryId}.`);
    if (!endpoint.enabled) throw new Error(`Endpoint ${endpoint._id} is disabled. Delivery aborted.`);

    // Resolve immediately before the request; the HTTP helper pins the socket
    // to a validated address to resist DNS rebinding.
    target = await resolvePublicHttpUrl(endpoint.url);
  } catch (preflightError) {
    await finishOwnedDelivery('failed');
    throw preflightError;
  }

  // 6. Construct HTTP POST request
  const webhookBody = {
    eventId: event.eventId,
    type: event.type,
    data: event.data,
    timestamp: event.createdAt,
  };
  const rawRequestBody = JSON.stringify(webhookBody);
  const requestTimestamp = String(Date.now());
  let signature;
  try {
    signature = createWebhookSignature(endpoint.signingSecret, requestTimestamp, rawRequestBody);
  } catch (preflightError) {
    await finishOwnedDelivery('failed');
    throw preflightError;
  }

  // Count only after all preflight work succeeds and immediately before the
  // outbound request. The ownership predicate prevents a second execution
  // from incrementing or sending under a lost claim.
  const attemptDelivery = await Delivery.findOneAndUpdate(
    { _id: delivery._id, status: 'processing', processingJobId: jobId, processingToken },
    { $inc: { attemptCount: 1 } },
    { new: true }
  );
  if (!attemptDelivery) throw new Error(`Processing ownership was lost before sending delivery ${deliveryId}.`);
  const currentAttempt = attemptDelivery.attemptCount;
  const startedAt = new Date();
  const startTime = Date.now();

  let response = null;
  let responseBody = null;
  let errorMessage = null;
  let httpStatusCode = null;

  try {
    response = await postJsonToResolvedPublicUrl(target, rawRequestBody, {
      'Content-Type': 'application/json',
      'User-Agent': 'EventFlow-Worker/1.0',
      'X-EventFlow-Event-Id': event.eventId,
      'X-EventFlow-Delivery-Id': delivery._id.toString(),
      'X-EventFlow-Timestamp': requestTimestamp,
      'X-EventFlow-Signature': signature,
    });

    httpStatusCode = response.status;
    responseBody = response.body || null;
  } catch (networkError) {
    errorMessage = networkError.message || 'Network request failed';
  }

  const durationMs = Date.now() - startTime;
  const completedAt = new Date();

  // 7. Evaluate HTTP outcome
  if (response && response.ok) {
    // --- Successful Delivery (HTTP 2xx) ---
    await DeliveryAttempt.create({
      deliveryId: delivery._id,
      attemptNumber: currentAttempt,
      status: 'success',
      httpStatusCode,
      responseBody,
      durationMs,
      startedAt,
      completedAt,
    });

    await finishOwnedDelivery('success');

    return {
      deliveryId: delivery._id.toString(),
      statusCode: httpStatusCode,
      attemptNumber: currentAttempt,
      success: true,
    };
  }

  // --- Failed Delivery (Non-2xx HTTP response or Network Failure) ---
  const failureMessage = errorMessage || `Webhook destination returned HTTP ${httpStatusCode}: ${responseBody || 'Error'}`;

  await DeliveryAttempt.create({
    deliveryId: delivery._id,
    attemptNumber: currentAttempt,
    status: 'failed',
    httpStatusCode: httpStatusCode || undefined,
    responseBody: responseBody || undefined,
    errorMessage: failureMessage,
    durationMs,
    startedAt,
    completedAt,
  });

  // Leave permanent failure to the BullMQ final-failure handler. Failed is
  // accurate while this job waits for its next exponential-backoff retry.
  await finishOwnedDelivery('failed');

  // Throw error so BullMQ can schedule the next retry with exponential backoff
  throw new Error(failureMessage);
};

/**
 * Creates and configures the BullMQ Worker for webhook deliveries.
 * @param {Object} [options]
 * @param {number} [options.concurrency=5]
 * @returns {Worker}
 */
export const createDeliveryWorker = (options = {}) => {
  const concurrency = options.concurrency || 5;

  const worker = new Worker(DELIVERY_QUEUE_NAME, processDeliveryJob, {
    connection: redisConfig,
    concurrency,
  });

  return worker;
};

/**
 * Finalizes delivery state after BullMQ has emitted a failed event.
 * Intermediate failures remain retryable and are left in `failed` status.
 * @param {import('bullmq').Job} job
 * @param {Error} err
 */
export const handleDeliveryJobFailure = async (job, err) => {
  if (!job) return { final: false };

  const deliveryId = job.data?.deliveryId;
  const attempts = Number(job.opts?.attempts) || MAX_HTTP_DELIVERY_ATTEMPTS;
  const isFinal = job.attemptsMade >= attempts;
  const delivery = deliveryId ? await Delivery.findById(deliveryId).catch(() => null) : null;

  let finalized = false;
  if (isFinal && deliveryId && err?.code !== 'DELIVERY_CLAIM_CONFLICT') {
    // Only finalize an attempt that has already released its claim as failed.
    // A stale failure event must never overwrite a live owner's processing state.
    const update = await Delivery.updateOne(
      { _id: deliveryId, status: 'failed', processingJobId: null, processingToken: null },
      { $set: { status: 'failed_permanent', processingJobId: null, processingToken: null } }
    );
    finalized = update.matchedCount === 1;
  }

  return { final: isFinal, finalized, delivery, deliveryId, attempts, error: err };
};

export default createDeliveryWorker;
