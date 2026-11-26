import ApiKey from '../models/ApiKey.js';
import { hashApiKey } from '../services/apiKey.service.js';

/**
 * API Key Authentication Middleware
 * Used by producer applications to ingest events (e.g. POST /api/v1/events).
 * Accepts 'Authorization: Bearer <raw_key>' or 'x-api-key: <raw_key>'.
 */
export const authApiKey = async (req, res, next) => {
  try {
    let rawKey = null;

    const authHeader = req.headers.authorization || req.headers.Authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      rawKey = authHeader.replace(/^Bearer\s+/i, '').trim();
    } else if (req.headers['x-api-key']) {
      rawKey = String(req.headers['x-api-key']).trim();
    }

    if (!rawKey) {
      return res.status(401).json({
        error: 'API key is required. Provide via Authorization header (Bearer <key>) or x-api-key header.',
      });
    }

    // Compute SHA-256 hash of the presented key
    const keyHash = hashApiKey(rawKey);

    // Look up the stored key by its hash
    const apiKeyDoc = await ApiKey.findOne({ keyHash, revokedAt: null });
    if (!apiKeyDoc) {
      return res.status(401).json({
        error: 'Invalid API key.',
      });
    }

    // Associate the request with the API key's workspace
    req.workspaceId = apiKeyDoc.workspaceId;
    req.apiKey = apiKeyDoc;

    next();
  } catch (error) {
    next(error);
  }
};

export default authApiKey;
