// backend/src/middleware/role.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { AppError } from '../lib/errors';

/**
 * Role-Based Access Control guard factory.
 *
 * Usage in routes (always AFTER authGuard):
 *   app.post('/path', {
 *     preHandler: [authGuard, authorize(['SACCO_ADMIN', 'SUPER_ADMIN'])]
 *   }, handler)
 *
 * Role hierarchy (higher roles inherit all lower permissions):
 *   SUPER_ADMIN > SACCO_ADMIN > ORGANIZER > MEMBER
 *
 * SUPER_ADMIN is always allowed through regardless of the allowedRoles list.
 */

type Role = 'SUPER_ADMIN' | 'SACCO_ADMIN' | 'ORGANIZER' | 'MEMBER';

export const authorize = (allowedRoles: Role[]) => {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const userRole = request.user?.role as Role;

    if (!userRole) {
      throw new AppError('Unauthorized — no user on request. Run authGuard first.', 401, 'AUTH_MISSING');
    }

    // SUPER_ADMIN bypasses all role checks
    if (userRole === 'SUPER_ADMIN') return;

    if (!allowedRoles.includes(userRole)) {
      throw new AppError(
        `Access denied. Required: ${allowedRoles.join(' or ')}. Your role: ${userRole}`,
        403,
        'FORBIDDEN'
      );
    }
  };
};