import mongoose from 'mongoose';

const endpointSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: [true, 'Workspace ID is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Endpoint name is required'],
      trim: true,
    },
    url: {
      type: String,
      required: [true, 'Endpoint URL is required'],
      trim: true,
    },
    subscribedEvents: {
      type: [String],
      required: [true, 'At least one subscribed event type is required'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'subscribedEvents must contain at least one event type',
      },
    },
    signingSecret: {
      type: String,
      required: [true, 'Signing secret is required'],
    },
    enabled: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for querying active endpoints by workspace
endpointSchema.index({ workspaceId: 1, enabled: 1 });

export const Endpoint = mongoose.model('Endpoint', endpointSchema);
export default Endpoint;
