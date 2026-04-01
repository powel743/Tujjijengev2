// backend/src/lib/redis.ts
import Redis from 'ioredis';
import { env } from './env';

/**
 * Shared Redis connection.
 * Used by BullMQ workers/queues and any direct cache operations.
 *
 * BullMQ requires a dedicated connection per queue/worker — do not share
 * this instance directly with BullMQ. Instead import redisConnection
 * from lib/queue.ts which creates the correct BullMQ-compatible connection.
 */
export const redis = new Redis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  maxRetriesPerRequest: null, // Required for BullMQ compatibility
  enableReadyCheck: false,
});

redis.on('connect', () => {
  console.log(`✅ Redis connected — ${env.REDIS_HOST}:${env.REDIS_PORT}`);
});

redis.on('error', (err) => {
  console.error('❌ Redis connection error:', err.message);
});