// backend/src/controllers/reporting.controller.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import {
  generateTransactionCSV,
  generateMemberContributionCSV,
  generateLoanRegisterCSV,
  generateCycleSummaryCSV,
  generateTransactionHTMLReport,
} from '../services/reporting.service';
import { withTenantRLS } from '../lib/prisma-rls';

/**
 * STANDARD 13: Reporting & Export Controller
 *
 * GET /api/reports/transactions/csv    — Transaction statement CSV
 * GET /api/reports/transactions/pdf    — Transaction HTML report (print to PDF)
 * GET /api/reports/members/csv        — Member contribution breakdown CSV
 * GET /api/reports/loans/csv          — Loan register CSV
 * GET /api/reports/cycles/csv         — Cycle summary CSV
 */

const dateRangeSchema = z.object({
  startDate:     z.string().datetime().optional(),
  endDate:       z.string().datetime().optional(),
  groupId:       z.string().uuid().optional(),
  paymentMethod: z.enum(['MPESA', 'CARD', 'MANUAL']).optional(),
});

// ─── Transactions CSV ─────────────────────────────────────────────────────────

export const exportTransactionsCSV = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const query = dateRangeSchema.parse(request.query);

  const csv = await generateTransactionCSV({
    tenantId,
    startDate:     query.startDate ? new Date(query.startDate) : undefined,
    endDate:       query.endDate   ? new Date(query.endDate)   : undefined,
    groupId:       query.groupId,
    paymentMethod: query.paymentMethod as any,
  });

  const filename = `transactions_${new Date().toISOString().split('T')[0]}.csv`;
  reply
    .header('Content-Type', 'text/csv; charset=utf-8')
    .header('Content-Disposition', `attachment; filename="${filename}"`)
    .send('\uFEFF' + csv); // BOM for Excel UTF-8 compatibility
};

// ─── Transactions HTML (Print to PDF) ────────────────────────────────────────

export const exportTransactionsPDF = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const query = dateRangeSchema.parse(request.query);

  // Get SACCO name for the report header
  const tenant = await withTenantRLS(tenantId, async (db) =>
    db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { name: true } })
  );

  const html = await generateTransactionHTMLReport({
    tenantId,
    saccoName: tenant.name,
    startDate: query.startDate ? new Date(query.startDate) : undefined,
    endDate:   query.endDate   ? new Date(query.endDate)   : undefined,
    groupId:   query.groupId,
  });

  reply
    .header('Content-Type', 'text/html; charset=utf-8')
    .send(html);
};

// ─── Member Contributions CSV ─────────────────────────────────────────────────

export const exportMemberContributionsCSV = async (
  request: FastifyRequest<{ Params: { groupId: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { groupId } = request.params;

  const csv = await generateMemberContributionCSV(tenantId, groupId);
  const filename = `member_contributions_${groupId.slice(0, 8)}_${new Date().toISOString().split('T')[0]}.csv`;

  reply
    .header('Content-Type', 'text/csv; charset=utf-8')
    .header('Content-Disposition', `attachment; filename="${filename}"`)
    .send('\uFEFF' + csv);
};

// ─── Loan Register CSV ────────────────────────────────────────────────────────

export const exportLoanRegisterCSV = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;

  const csv = await generateLoanRegisterCSV(tenantId);
  const filename = `loan_register_${new Date().toISOString().split('T')[0]}.csv`;

  reply
    .header('Content-Type', 'text/csv; charset=utf-8')
    .header('Content-Disposition', `attachment; filename="${filename}"`)
    .send('\uFEFF' + csv);
};

// ─── Cycle Summary CSV ────────────────────────────────────────────────────────

export const exportCycleSummaryCSV = async (
  request: FastifyRequest<{ Params: { groupId: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { groupId } = request.params;

  const csv = await generateCycleSummaryCSV(tenantId, groupId);
  const filename = `cycles_${groupId.slice(0, 8)}_${new Date().toISOString().split('T')[0]}.csv`;

  reply
    .header('Content-Type', 'text/csv; charset=utf-8')
    .header('Content-Disposition', `attachment; filename="${filename}"`)
    .send('\uFEFF' + csv);
};