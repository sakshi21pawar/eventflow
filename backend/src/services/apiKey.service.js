import crypto from 'crypto';
import ApiKey from '../models/ApiKey.js';

/**
 * Computes SHA-256 hash of a string.
 * @param {string} key
 * @returns {string} Hex encoded hash
 */
export const hashApiKey = (key) => {
  return crypto.createHash('sha256').update(key).digest('hex');
};

/**
 * Generates a cryptographically secure random API key.
 * Stores only its SHA-256 hash and a visible prefix in MongoDB.
 * Returns the raw key only once.
 * 
 * @param {Object} params
 * @param {string} params.workspaceId
 * @param {string} [params.name]
 * @returns {Promise<{ rawKey: string, apiKey: Object }>}
 */
export const createApiKey = async ({ workspaceId, name }) => {
  if (!workspaceId) {
    throw new Error('Workspace ID is required to generate an API key');
  }

  // Generate 24 random bytes (48 hex chars) prefixed with ef_live_
  const randomPart = crypto.randomBytes(24).toString('hex');
  const rawKey = `ef_live_${randomPart}`;

  // Store the prefix (e.g. 'ef_live_abcdef12') so users can identify the key in their dashboard
  const keyPrefix = rawKey.substring(0, 16);

  // Compute SHA-256 hash for secure storage
  const keyHash = hashApiKey(rawKey);

  const apiKeyDoc = await ApiKey.create({
    workspaceId,
    name: (name && name.trim()) || 'Default API Key',
    keyPrefix,
    keyHash,
  });

  return {
    rawKey,
    apiKey: apiKeyDoc,
  };
};

export default {
  hashApiKey,
  createApiKey,
};
