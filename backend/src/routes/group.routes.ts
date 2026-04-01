// backend/src/routes/group.routes.ts
import { FastifyInstance } from 'fastify';
import { authGuard } from '../middleware/auth';
import { authorize } from '../middleware/role';
import * as groupController from '../controllers/group.controller';

/**
 * CRITICAL 4: Group Routes
 * Auth required on all. Role guards enforce organizer vs admin separation.
 */
export async function groupRoutes(app: FastifyInstance) {
  // Organizer: create a new chama (pending approval)
  app.post('/', { preHandler: [authGuard, authorize(['ORGANIZER', 'SACCO_ADMIN'])] }, groupController.createGroup);

  // All authenticated users: list chamas
  app.get('/', { preHandler: [authGuard] }, groupController.listGroups);

  // All authenticated users: get single chama with members + cycle
  app.get<{ Params: { groupId: string } }>(
    '/:groupId',
    { preHandler: [authGuard] },
    groupController.getGroup as any
  );

  // All authenticated users: dashboard summary
  app.get<{ Params: { groupId: string } }>(
    '/:groupId/summary',
    { preHandler: [authGuard] },
    groupController.getGroupSummary as any
  );

  // SACCO Admin only: approve a pending chama
  app.patch('/approve', { preHandler: [authGuard, authorize(['SACCO_ADMIN', 'SUPER_ADMIN'])] }, groupController.approveGroup);

  // SACCO Admin only: reject a pending chama
  app.patch('/reject', { preHandler: [authGuard, authorize(['SACCO_ADMIN', 'SUPER_ADMIN'])] }, groupController.rejectGroup);
}