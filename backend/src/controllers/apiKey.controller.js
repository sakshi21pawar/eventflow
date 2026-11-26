import mongoose from 'mongoose';
import ApiKey from '../models/ApiKey.js';
import { createApiKey } from '../services/apiKey.service.js';

const safeApiKey = (apiKey) => ({
  id: apiKey._id,
  name: apiKey.name,
  keyPrefix: apiKey.keyPrefix,
  createdAt: apiKey.createdAt,
  revokedAt: apiKey.revokedAt || null,
  status: apiKey.revokedAt ? 'revoked' : 'active',
});

/** List safe API key metadata for the authenticated workspace. GET /api/keys */
export const listKeys = async (req, res, next) => {
  try {
    const workspaceId = req.user?.workspaceId;
    if (!workspaceId || !mongoose.Types.ObjectId.isValid(workspaceId)) {
      return res.status(403).json({ error: 'Authenticated user has no valid workspace.' });
    }
    const apiKeys = await ApiKey.find({ workspaceId })
      .select('_id name keyPrefix createdAt revokedAt')
      .sort({ createdAt: -1, _id: -1 })
      .lean();
    return res.json({ apiKeys: apiKeys.map(safeApiKey) });
  } catch (error) {
    next(error);
  }
};

/** Generate a new API key for the authenticated workspace. POST /api/keys */
export const generateKey = async (req, res, next) => {
  try {
    const { name } = req.body || {};
    const workspaceId = req.user?.workspaceId;
    if (!workspaceId || !mongoose.Types.ObjectId.isValid(workspaceId)) {
      return res.status(403).json({ error: 'Authenticated user has no valid workspace.' });
    }
    if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 100)) {
      return res.status(400).json({ error: 'API key name must be between 1 and 100 characters.' });
    }

    const { rawKey, apiKey } = await createApiKey({ workspaceId, name });
    return res.status(201).json({
      message: 'API key generated successfully. Store it safely; it will not be shown again.',
      apiKey: rawKey,
      keyDetails: safeApiKey(apiKey),
    });
  } catch (error) {
    next(error);
  }
};

/** Soft revoke a key while retaining its audit record. POST /api/keys/:id/revoke */
export const revokeKey = async (req, res, next) => {
  try {
    const { id } = req.params;
    const workspaceId = req.user?.workspaceId;
    if (!workspaceId || !mongoose.Types.ObjectId.isValid(workspaceId)) {
      return res.status(403).json({ error: 'Authenticated user has no valid workspace.' });
    }
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ error: 'API key not found.' });

    const apiKey = await ApiKey.findOneAndUpdate(
      { _id: id, workspaceId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { new: true, projection: { _id: 1, name: 1, keyPrefix: 1, createdAt: 1, revokedAt: 1 } }
    ).lean();
    if (apiKey) return res.json({ message: 'API key revoked.', apiKey: safeApiKey(apiKey) });

    const existing = await ApiKey.findOne({ _id: id, workspaceId })
      .select('_id name keyPrefix createdAt revokedAt')
      .lean();
    if (!existing) return res.status(404).json({ error: 'API key not found.' });
    return res.json({ message: 'API key was already revoked.', apiKey: safeApiKey(existing) });
  } catch (error) {
    next(error);
  }
};

export default { listKeys, generateKey, revokeKey };
