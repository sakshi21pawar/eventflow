import mongoose from 'mongoose';

const eventSchema = new mongoose.Schema(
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
      unique: true,
      index: true,
      trim: true,
    },
    type: {
      type: String,
      required: [true, 'Event type is required'],
      trim: true,
    },
    data: {
      type: mongoose.Schema.Types.Mixed,
      required: [true, 'Event data payload is required'],
      default: {},
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 255,
    },
    idempotencyPayloadHash: {
      type: String,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

// Compound indexes for workspace-scoped dashboard querying and chronological filtering
eventSchema.index({ workspaceId: 1, createdAt: -1 });
eventSchema.index({ workspaceId: 1, type: 1 });
eventSchema.index(
  { workspaceId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  }
);

export const Event = mongoose.model('Event', eventSchema);
export default Event;
