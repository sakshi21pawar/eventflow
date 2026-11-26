import mongoose from 'mongoose';

const apiKeySchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: [true, 'Workspace ID is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'API key name or label is required'],
      trim: true,
    },
    keyPrefix: {
      type: String,
      required: [true, 'Key prefix is required'],
      trim: true,
    },
    keyHash: {
      type: String,
      required: [true, 'Key hash is required'],
      unique: true,
      index: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

apiKeySchema.index({ workspaceId: 1, revokedAt: 1, createdAt: -1 });

export const ApiKey = mongoose.model('ApiKey', apiKeySchema);
export default ApiKey;
