// backend/src/lib/logger.ts
import pino from 'pino';
import { env } from './env';

/**
 * Structured logger (Pino).
 * Import this in services and jobs that run outside the Fastify request cycle
 * (e.g., BullMQ workers, scheduled jobs).
 *
 * Inside Fastify route handlers, use request.log instead — it includes
 * the request ID automatically for tracing.
 */
export const logger = pino({
  level: env.LOG_LEVEL || 'info',
  transport:
    env.NODE_ENV !== 'production'
      ? { target: 'pino-pretty', options: { colorize: true } }
      : undefined,
});