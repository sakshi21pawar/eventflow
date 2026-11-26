import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Delivery from '../models/Delivery.js';
import { deliveryQueue, DEFAULT_DELIVERY_JOB_OPTIONS } from '../queues/delivery.queue.js';

export const replayDelivery = async (req, res, next) => {
  try {
    const { deliveryId } = req.params;
    const workspaceId = req.user?.workspaceId;
    if (!mongoose.Types.ObjectId.isValid(deliveryId)) {
      return res.status(404).json({ error: 'Delivery not found.' });
    }

    const claimed = await Delivery.findOneAndUpdate(
      { _id: deliveryId, workspaceId, status: 'failed_permanent' },
      { $set: { status: 'pending', processingJobId: null, processingToken: null } },
      { new: true }
    );
    if (!claimed) {
      const delivery = await Delivery.findOne({ _id: deliveryId, workspaceId }).select('status');
      if (!delivery) return res.status(404).json({ error: 'Delivery not found.' });
      return res.status(409).json({
        error:
          delivery.status === 'processing'
            ? 'Delivery is currently processing and cannot be replayed.'
            : 'Only permanently failed deliveries can be replayed.',
        status: delivery.status,
      });
    }

    const jobId = `delivery-${deliveryId}-replay-${crypto.randomUUID()}`;
    try {
      await deliveryQueue.add(
        'send-webhook',
        { deliveryId: claimed._id.toString() },
        { ...DEFAULT_DELIVERY_JOB_OPTIONS, jobId }
      );
    } catch (queueError) {
      await Delivery.updateOne(
        { _id: claimed._id, status: 'pending' },
        { $set: { status: 'failed_permanent', processingJobId: null, processingToken: null } }
      );
      return res.status(503).json({ error: 'Replay could not be queued. The delivery remains failed_permanent.' });
    }

    return res.status(202).json({
      message: 'Delivery replay queued.',
      deliveryId: claimed._id,
      status: 'pending',
      jobId,
    });
  } catch (error) {
    next(error);
  }
};

export default { replayDelivery };
