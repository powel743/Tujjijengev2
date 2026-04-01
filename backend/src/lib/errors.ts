// backend/src/lib/errors.ts
import { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import * as Sentry from '@sentry/node';

/**
 * HIGH-TRUST INFRASTRUCTURE: Professional Error Handling
 * This ensures we never leak system secrets to the user.
 */

export class AppError extends Error {
  constructor(
    public message: string,
    public statusCode: number = 400,
    public code: string = 'BAD_REQUEST'
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const errorHandler = (
  error: any,
  request: FastifyRequest,
  reply: FastifyReply
) => {
  // 1. Handle Validation Errors (Zod)
  if (error instanceof z.ZodError) {
    return reply.status(400).send({
      status: 'error',
      code: 'VALIDATION_ERROR',
      message: 'Invalid input data',
      issues: error.format(),
    });
  }

  // 2. Handle Known Application Errors
  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      status: 'error',
      code: error.code,
      message: error.message,
    });
  }

  // 3. Handle Unexpected System Errors (The "Safety" Catch)
  // Log to Sentry for the engineering team
  Sentry.captureException(error, {
    extra: {
      url: request.url,
      method: request.method,
      body: request.body,
    },
  });

  // Log to local console for development
  request.log.error(error);

  // Send a generic message to the user (Protecting system info)
  return reply.status(500).send({
    status: 'error',
    code: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected error occurred. Our team has been notified.',
  });
};