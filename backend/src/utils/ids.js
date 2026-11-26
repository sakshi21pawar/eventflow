import crypto from 'crypto';

/**
 * Generates a unique event identifier prefixed with 'evt_'.
 * Example: evt_7f8a9b0c1d2e3f4a5b6c7d8e
 * @returns {string}
 */
export const generateEventId = () => {
  return `evt_${crypto.randomBytes(16).toString('hex')}`;
};

export default {
  generateEventId,
};
