import Redis from 'ioredis';
import { env } from './env.js';

/**
 * Centralized Redis configuration.
 * Note: BullMQ requires 'maxRetriesPerRequest: null' to manage its own job retries and blocking commands.
 */
export const redisConfig = {
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  password: env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: null,
};

/**
 * Creates a new configured ioredis client instance.
 * @returns {Redis}
 */
export const createRedisClient = () => {
  const client = new Redis(redisConfig);

  client.on('error', (err) => {
    console.error(`[Redis Error] ${err.message}`);
  });

  return client;
};

export default redisConfig;
