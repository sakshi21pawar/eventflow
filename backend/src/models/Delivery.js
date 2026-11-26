import mongoose from 'mongoose';

const deliverySchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: [true, 'Workspace ID is required'],
      index: true,
    },
    eventId: {
      type: String,
      required: [true, 'Event ID is required'],
      index: true,
    },
    endpointId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Endpoint',
      required: [true, 'Endpoint ID is required'],
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'success', 'failed', 'failed_permanent'],
      default: 'pending',
      index: true,
    },
    attemptCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    processingJobId: {
      type: String,
      default: null,
    },
    processingToken: {
      type: String,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

// Compound indexes for sweeper recovery and status monitoring
deliverySchema.index({ workspaceId: 1, status: 1 });
deliverySchema.index({ workspaceId: 1, createdAt: -1 });
deliverySchema.index({ eventId: 1, endpointId: 1 });
deliverySchema.index({ workspaceId: 1, eventId: 1 });

export const Delivery = mongoose.model('Delivery', deliverySchema);
export default Delivery;
