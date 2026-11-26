import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { createDeliveryWorker, handleDeliveryJobFailure } from './delivery.worker.js';
import { DELIVERY_QUEUE_NAME } from '../queues/delivery.queue.js';

const startWorker = async () => {
  try {
    // 1. Connect to MongoDB before consuming jobs
    await connectDB();

    // 2. Initialize the BullMQ delivery worker with concurrency 5
    const worker = createDeliveryWorker({ concurrency: 5 });

    console.log(`========================================`);
    console.log(`  EventFlow Webhook Worker Started!     `);
    console.log(`  Environment: ${env.NODE_ENV}          `);
    console.log(`  Queue:       ${DELIVERY_QUEUE_NAME}   `);
    console.log(`  Concurrency: 5                        `);
    console.log(`  Retries:     Max 4 attempts (Exp Backoff: ~2s, ~4s, ~8s)`);
    console.log(`  Waiting for webhook delivery jobs...  `);
    console.log(`========================================`);

    // 3. Event listeners for visibility and final failure handling
    worker.on('completed', (job, result) => {
      if (result?.status === 'already_delivered') {
        console.log(`[Worker:Skipped] Job ${job.id} (delivery: ${result.deliveryId}) was already successfully delivered.`);
      } else if (result?.status === 'already_failed_permanent') {
        console.log(`[Worker:Skipped] Job ${job.id} (delivery: ${result.deliveryId}) was already permanently failed.`);
      } else if (result?.skipped) {
        console.warn(`[Worker:Skipped] Job ${job.id} (delivery: ${result.deliveryId}) skipped with status ${result.status || 'unknown'}.`);
      } else {
        console.log(
          `[Worker:Completed] Job ${job.id} (delivery: ${result.deliveryId}) attempt #${result.attemptNumber} succeeded [HTTP ${result.statusCode}]`
        );
      }
    });

    worker.on('failed', async (job, err) => {
      if (!job) return;
      try {
        const failure = await handleDeliveryJobFailure(job, err);
        if (failure.final && failure.finalized) {
          console.error(
            `[Worker:FinalFailure] Job ${job.id} (delivery: ${failure.deliveryId}) exhausted ${failure.attempts} attempts. Status: failed_permanent.`
          );
        } else if (failure.final) {
          console.error(
            `[Worker:FinalFailure] Job ${job.id} exhausted ${failure.attempts} attempts, but delivery ${failure.deliveryId} is still owned or not in a retryable failed state.`
          );
        } else {
          console.warn(
            `[Worker:RetryScheduled] Job ${job.id} (delivery: ${failure.deliveryId}) attempt #${failure.delivery?.attemptCount || '?'} failed: ${err.message}. Retry scheduled with exponential backoff.`
          );
        }
      } catch (dbError) {
        console.error(
          `[Worker:FailureHandler] Could not update delivery ${job.data?.deliveryId}: ${dbError.message}`
        );
      }
    });

    worker.on('error', (err) => {
      console.error(`[Worker:Error] Internal worker error: ${err.message}`);
    });

    // 4. Graceful shutdown handler
    const shutdown = async (signal) => {
      console.log(`\n[Worker] Received ${signal}. Shutting down worker gracefully...`);
      try {
        await worker.close();
        console.log('[Worker] BullMQ Worker closed.');
        await mongoose.disconnect();
        console.log('[Worker] MongoDB connection closed.');
        process.exit(0);
      } catch (shutdownError) {
        console.error('[Worker] Error during shutdown:', shutdownError.message);
        process.exit(1);
      }
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    console.error('[Worker Startup Error] Failed to start worker:', error.message);
    process.exit(1);
  }
};

startWorker();
