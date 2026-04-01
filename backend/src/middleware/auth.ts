// backend/src/middleware/auth.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { verifyToken } from '../lib/auth';
import { AppError } from '../lib/errors';

/**
 * Extends the Fastify type system so request.user is typed everywhere.
 */
declare module 'fastify' {
  interface FastifyRequest {
    user?: {
      userId:   string;
      tenantId: string;
      role:     string;
      phone:    string;
    };
    tenantId?: string; // Set by tenantMiddleware before authGuard runs
  }
}

/**
 * Auth guard — validates the Bearer JWT on every protected route.
 *
 * Usage in routes:
 *   app.get('/path', { preHandler: [authGuard] }, handler)
 *
 * Attaches decoded payload to request.user for downstream use.
 * Cross-checks token tenantId against request.tenantId (set by tenantMiddleware)
 * to prevent token reuse across SACCOs.
 */
export const authGuard = async (
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> => {
  const authHeader = request.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    throw new AppError('Authorization header missing or malformed', 401, 'AUTH_MISSING');
  }

  const token = authHeader.slice(7);
  const payload = verifyToken(token); // Throws AUTH_EXPIRED or AUTH_INVALID on failure

  // Cross-tenant check: token must belong to this SACCO's subdomain
  if (request.tenantId && payload.tenantId !== request.tenantId) {
    throw new AppError('Token does not match this SACCO', 403, 'AUTH_TENANT_MISMATCH');
  }

  request.user = {
    userId:   payload.userId,
    tenantId: payload.tenantId,
    role:     payload.role,
    phone:    payload.phone,
  };
};