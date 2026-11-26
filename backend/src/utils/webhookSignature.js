import crypto from 'node:crypto';

/** Format: t=<unix-milliseconds>,v1=<hex HMAC-SHA256(timestamp + "." + rawBody)> */
export const createWebhookSignature = (secret, timestamp, rawBody) => {
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex');
  return `t=${timestamp},v1=${digest}`;
};

export default createWebhookSignature;
