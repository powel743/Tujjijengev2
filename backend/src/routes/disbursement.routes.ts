// backend/src/routes/disbursement.routes.ts
import { FastifyInstance } from 'fastify';
import { authGuard } from '../middleware/auth';
import { authorize } from '../middleware/role';
import {
  getMgrStatus,
  processMgrDisbursement,
  processWithdrawal,
  handleB2CResult,
  handleB2CTimeout,
  getCurrentCycle,
  getCycleHistory,
} from '../controllers/disbursement.controller';

export async function disbursementRoutes(app: FastifyInstance) {
  // Get MGR readiness status (Who is next, pot amount, progress)
  app.get<{ Params: { groupId: string } }>(
    '/mgr/:groupId',
    { preHandler: [authGuard] },
    getMgrStatus
  );
  
  // MGR pot payout — organizer/admin only
  app.post(
    '/mgr',
    { preHandler: [authGuard, authorize(['ORGANIZER', 'SACCO_ADMIN'])] },
    processMgrDisbursement
  );

  // Welfare/custom withdrawal approval — organizer/admin only
  app.post(
    '/withdrawal',
    { preHandler: [authGuard, authorize(['ORGANIZER', 'SACCO_ADMIN'])] },
    processWithdrawal
  );
}

export async function cycleRoutes(app: FastifyInstance) {
  // Current active cycle for a group
  app.get<{ Params: { groupId: string } }>(
    '/:groupId/current',
    { preHandler: [authGuard] },
    getCurrentCycle
  );

  // Full cycle history
  app.get<{ Params: { groupId: string } }>(
    '/:groupId/history',
    { preHandler: [authGuard] },
    getCycleHistory
  );
}

export async function mpesaB2CWebhookRoutes(app: FastifyInstance) {
  // Async B2C result from Safaricom (no auth — Safaricom server)
  app.post('/result', handleB2CResult);
  app.post('/timeout', handleB2CTimeout);
}