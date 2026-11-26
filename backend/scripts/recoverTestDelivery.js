import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import Delivery from '../src/models/Delivery.js';
import { deliveryQueue, DEFAULT_DELIVERY_JOB_OPTIONS, MAX_HTTP_DELIVERY_ATTEMPTS } from '../src/queues/delivery.queue.js';

const deliveryId = '6b07cdaa878688d8d25edc00';
const states = ['waiting', 'delayed', 'active', 'completed', 'failed', 'paused', 'waiting-children', 'prioritized'];

const jobsForDelivery = async () => {
  const counts = await deliveryQueue.getJobCounts(...states);
  const matches = [];
  for (const state of states) {
    const total = Number(counts[state] || 0);
    for (let start = 0; start < total; start += 500) {
      const jobs = await deliveryQueue.getJobs([state], start, Math.min(start + 499, total - 1));
      for (const job of jobs) {
        if (String(job.data?.deliveryId) === deliveryId) {
          matches.push({ job, state });
        }
      }
    }
  }
  return matches;
};

const run = async () => {
  if (!process.argv.includes('--confirm')) {
    throw new Error('Refusing to enqueue recovery without --confirm.');
  }

  await connectDB();
  const delivery = await Delivery.findById(deliveryId).select('_id status attemptCount processingJobId +processingToken').lean();
  if (!delivery) throw new Error(`Delivery ${deliveryId} was not found.`);
  if (delivery.status !== 'processing' || delivery.processingJobId !== null || delivery.processingToken != null) {
    throw new Error(`Expected processing with no owner; current status is ${delivery.status}.`);
  }
  if (!Number.isInteger(delivery.attemptCount) || delivery.attemptCount < 1 || delivery.attemptCount >= MAX_HTTP_DELIVERY_ATTEMPTS) {
    throw new Error(`Attempt count ${delivery.attemptCount} leaves no valid recovery attempt budget.`);
  }

  const matches = await jobsForDelivery();
  const originalJobId = `delivery-${deliveryId}`;
  const original = matches.find(({ job }) => job.id === originalJobId);
  if (matches.length !== 1 || !original || original.state !== 'completed' || original.job.returnvalue?.status !== 'already_processing') {
    throw new Error('Queue state no longer matches the confirmed orphaned test delivery; no job was added.');
  }
  if (Number(original.job.opts?.attempts) !== MAX_HTTP_DELIVERY_ATTEMPTS) {
    throw new Error('Original job attempt configuration does not match the expected four-attempt setup.');
  }

  const recoveryJobId = `${originalJobId}-recovery-${delivery.attemptCount}`;
  const existingRecovery = await deliveryQueue.getJob(recoveryJobId);
  if (existingRecovery) {
    throw new Error(`Recovery job ${recoveryJobId} already exists; refusing to enqueue another.`);
  }

  const remainingAttempts = MAX_HTTP_DELIVERY_ATTEMPTS - delivery.attemptCount;
  await deliveryQueue.add(
    'send-webhook',
    { deliveryId },
    { ...DEFAULT_DELIVERY_JOB_OPTIONS, attempts: remainingAttempts, jobId: recoveryJobId }
  );
  console.log(JSON.stringify({ deliveryId, recoveryJobId, attemptCountBeforeRecovery: delivery.attemptCount, remainingAttempts }));
};

try {
  await run();
  await mongoose.disconnect();
  process.exit(0);
} catch (error) {
  console.error(`[Recovery refused/failed] ${error.message}`);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
}
