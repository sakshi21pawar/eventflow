import crypto from 'node:crypto';

const required = {
  secret: process.env.EVENTFLOW_SIGNING_SECRET,
  timestamp: process.env.EVENTFLOW_TIMESTAMP,
  signature: process.env.EVENTFLOW_SIGNATURE,
  rawBody: process.env.EVENTFLOW_RAW_BODY,
};

const missing = Object.entries(required)
  .filter(([, value]) => value === undefined || value === '')
  .map(([name]) => name);

const fail = (reason) => {
  console.error(`Signature verification failed: ${reason}`);
  process.exitCode = 1;
};

if (missing.length) {
  fail(`missing required environment value(s): ${missing.join(', ')}.`);
} else {
  // EventFlow timestamps are Unix milliseconds. The header format is
  // t=<timestamp>,v1=<hex HMAC-SHA256(timestamp + "." + rawBody)>.
  const match = /^t=(\d+),v1=([a-f0-9]{64})$/i.exec(required.signature);

  if (!match) {
    fail('the signature header must use the format t=<timestamp>,v1=<64-character hex digest>.');
  } else if (match[1] !== required.timestamp) {
    fail('the timestamp environment value does not match the timestamp in the signature header.');
  } else {
    const timestamp = Number(required.timestamp);
    if (!Number.isSafeInteger(timestamp)) {
      fail('the timestamp must be a valid Unix millisecond value.');
    } else if (Math.abs(Date.now() - timestamp) > 5 * 60 * 1000) {
      fail('the timestamp is outside the five-minute verification window.');
    } else {
      const expected = crypto
        .createHmac('sha256', required.secret)
        .update(`${required.timestamp}.${required.rawBody}`, 'utf8')
        .digest();
      const received = Buffer.from(match[2], 'hex');

      if (expected.length !== received.length) {
        fail('the received digest has an unexpected length.');
      } else if (!crypto.timingSafeEqual(expected, received)) {
        fail('the signature digest does not match the supplied timestamp and raw body.');
      } else {
        console.log('Signature verification passed.');
      }
    }
  }
}
