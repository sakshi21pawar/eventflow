import { Queue } from 'bullmq';
import { redisConfig } from '../config/redis.js';

export const DELIVERY_QUEUE_NAME = 'webhook-delivery';

/**
 * Maximum number of HTTP delivery attempts per job, including the first request.
 */
export const MAX_HTTP_DELIVERY_ATTEMPTS = 4;

/**
 * Default options for webhook delivery jobs.
 *
 * BullMQ owns retry scheduling and its attempt count matches the business limit.
 *
 * Exponential backoff delays (base 2000ms):
 *   Retry 1: ~2s
 *   Retry 2: ~4s
 *   Retry 3: ~8s
 */
export const DEFAULT_DELIVERY_JOB_OPTIONS = {
  attempts: MAX_HTTP_DELIVERY_ATTEMPTS,
  backoff: {
    type: 'exponential',
    delay: 2000,
    jitter: 0.1,
  },
  removeOnComplete: false,
  removeOnFail: false,
};

/**
 * Reusable BullMQ Queue instance for webhook deliveries.
 * Producers (such as the event ingestion controller) push delivery jobs to this queue,
 * which will be consumed and executed asynchronously by background worker processes.
 */
export const deliveryQueue = new Queue(DELIVERY_QUEUE_NAME, {
  connection: redisConfig,
  defaultJobOptions: DEFAULT_DELIVERY_JOB_OPTIONS,
});

export default deliveryQueue;
