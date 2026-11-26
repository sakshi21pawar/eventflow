import mongoose from 'mongoose';

const deliveryAttemptSchema = new mongoose.Schema(
  {
    deliveryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Delivery',
      required: [true, 'Delivery ID is required'],
      index: true,
    },
    attemptNumber: {
      type: Number,
      required: [true, 'Attempt number is required'],
      min: 1,
    },
    status: {
      type: String,
      enum: ['success', 'failed'],
      required: [true, 'Attempt status is required'],
    },
    httpStatusCode: {
      type: Number,
      default: null,
    },
    responseBody: {
      type: String,
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
    },
    durationMs: {
      type: Number,
      default: null,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    completedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for chronological attempt retrieval per delivery
deliveryAttemptSchema.index({ deliveryId: 1, attemptNumber: 1 });
deliveryAttemptSchema.index({ startedAt: 1, deliveryId: 1 });

export const DeliveryAttempt = mongoose.model('DeliveryAttempt', deliveryAttemptSchema);
export default DeliveryAttempt;
