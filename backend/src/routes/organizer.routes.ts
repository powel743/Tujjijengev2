// backend/src/routes/organizer.routes.ts
import { FastifyInstance } from 'fastify';
import { authGuard } from '../middleware/auth';
import { authorize } from '../middleware/role';
import * as organizerController from '../controllers/organizer.controller';

/**
 * STANDARD 12: Organizer Routes
 * ORGANIZER and SACCO_ADMIN can access all these endpoints.
 */
const orgGuard = [authGuard, authorize(['ORGANIZER', 'SACCO_ADMIN', 'SUPER_ADMIN'])];

export async function organizerRoutes(app: FastifyInstance) {
  // My chamas list
  app.get('/groups', { preHandler: orgGuard }, organizerController.getMyGroups);

  // Per-chama payment tracker (who paid / who hasn't)
  app.get('/groups/:groupId/tracker', { preHandler: orgGuard }, organizerController.getPaymentTracker);

  // Record cash payment on behalf of member
  app.post('/payments/manual', { preHandler: orgGuard }, organizerController.recordManualPayment);

  // Loan management
  app.get('/loans',                       { preHandler: orgGuard }, organizerController.getPendingLoans);
  app.post('/loans/:loanId/approve',      { preHandler: orgGuard }, organizerController.approveLoan);
  app.post('/loans/:loanId/reject',       { preHandler: orgGuard }, organizerController.rejectLoan);

  // Member detail (full profile + 12-month history)
  app.get('/members/:memberId',           { preHandler: orgGuard }, organizerController.getOrganizerMemberDetail);
}