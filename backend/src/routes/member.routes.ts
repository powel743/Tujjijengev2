// backend/src/routes/member.routes.ts
import { FastifyInstance } from 'fastify';
import { authGuard } from '../middleware/auth';
import { authorize } from '../middleware/role';
import * as memberController from '../controllers/member.controller';

/**
 * CRITICAL 5: Member Routes
 */
export async function memberRoutes(app: FastifyInstance) {
  // SACCO Admin: cross-chama member lookup (must be before /:memberId to avoid conflict)
  app.get('/lookup', { preHandler: [authGuard, authorize(['SACCO_ADMIN', 'SUPER_ADMIN'])] }, memberController.lookupMember);

  // Organizer: add member to chama
  app.post('/', { preHandler: [authGuard, authorize(['ORGANIZER', 'SACCO_ADMIN'])] }, memberController.addMember);

  // Organizer: remove member (triggers payout calculation)
  app.delete('/', { preHandler: [authGuard, authorize(['ORGANIZER', 'SACCO_ADMIN'])] }, memberController.removeMember);

  // Organizer: transfer member between chamas
  app.post('/transfer', { preHandler: [authGuard, authorize(['ORGANIZER', 'SACCO_ADMIN'])] }, memberController.transferMember);

  // Any authenticated user: view member profile
  app.get<{ Params: { memberId: string } }>(
    '/:memberId',
    { preHandler: [authGuard] },
    memberController.getMember
  );

  // Any authenticated user: view reputation score breakdown
  app.get<{ Params: { memberId: string } }>(
    '/:memberId/score',
    { preHandler: [authGuard] },
    memberController.getMemberScore
  );
}