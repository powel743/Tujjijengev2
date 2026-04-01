// backend/src/routes/admin.routes.ts
import { FastifyInstance } from 'fastify';
import { authGuard } from '../middleware/auth';
import { authorize } from '../middleware/role';
import * as adminController from '../controllers/admin.controller';

/**
 * STANDARD 11: SACCO Admin Routes
 * All routes: auth required + SACCO_ADMIN or SUPER_ADMIN only.
 */
const adminGuard = [authGuard, authorize(['SACCO_ADMIN', 'SUPER_ADMIN'])];

export async function adminRoutes(app: FastifyInstance) {
  app.get('/dashboard',          { preHandler: adminGuard }, adminController.getDashboard);
  app.get('/chamas',             { preHandler: adminGuard }, adminController.getChamaDirectory);
  app.get('/members',            { preHandler: adminGuard }, adminController.getAllMembers);
  app.get('/transactions',       { preHandler: adminGuard }, adminController.getTransactionLedger);
  app.get('/audit-logs',         { preHandler: adminGuard }, adminController.getAuditLogs);
  app.get('/pending-approvals',  { preHandler: adminGuard }, adminController.getPendingApprovals);
  // 1. Add this to fetch the config (likely used to populate the UI)
app.get('/config', { preHandler: adminGuard }, adminController.getTenantConfig);
  app.patch('/config',           { preHandler: adminGuard }, adminController.updateTenantConfig);
}