// backend/src/routes/reporting.routes.ts
import { FastifyInstance } from 'fastify';
import { authGuard } from '../middleware/auth';
import { authorize } from '../middleware/role';
import * as reportingController from '../controllers/reporting.controller';

/**
 * STANDARD 13: Reporting & Export Routes
 * SACCO_ADMIN and ORGANIZER can export reports.
 */
const reportGuard = [authGuard, authorize(['ORGANIZER', 'SACCO_ADMIN', 'SUPER_ADMIN'])];

export async function reportingRoutes(app: FastifyInstance) {
  // Transaction reports (date-range filterable)
  app.get('/transactions/csv', { preHandler: reportGuard }, reportingController.exportTransactionsCSV);
  app.get('/transactions/pdf', { preHandler: reportGuard }, reportingController.exportTransactionsPDF);

  // Per-group member contribution breakdown
  app.get('/members/:groupId/csv', { preHandler: reportGuard }, reportingController.exportMemberContributionsCSV);

  // Loan register (all loans across tenant)
  app.get('/loans/csv', { preHandler: reportGuard }, reportingController.exportLoanRegisterCSV);

  // Per-group cycle history
  app.get('/cycles/:groupId/csv', { preHandler: reportGuard }, reportingController.exportCycleSummaryCSV);
}