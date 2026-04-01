// backend/src/controllers/organizer.controller.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { withTenantRLS } from '../lib/prisma-rls';
import { TransactionService } from '../services/transaction.service';
import { LoanService } from '../services/loan.service';
import { AppError } from '../lib/errors';
import { v4 as uuidv4 } from 'uuid';

/**
 * STANDARD 12: Organizer Portal Controller
 *
 * Endpoints:
 *   GET  /api/organizer/groups                  — My chamas
 *   GET  /api/organizer/groups/:groupId/tracker — Payment tracker (who paid/who hasn't)
 *   POST /api/organizer/payments/manual         — Record cash payment for a member
 *   GET  /api/organizer/loans                   — Pending loan requests across my chamas
 *   POST /api/organizer/loans/:loanId/approve   — Approve and disburse loan
 *   POST /api/organizer/loans/:loanId/reject    — Reject loan request
 *   GET  /api/organizer/members/:memberId       — Member detail view with full history
 */

// ─── Schemas ──────────────────────────────────────────────────────────────────

const manualPaymentSchema = z.object({
  memberId:    z.string().uuid(),
  groupId:     z.string().uuid(),
  amount:      z.number().positive(),
  note:        z.string().optional(),
});

const loanApproveSchema = z.object({
  memberPhone: z.string().min(10),
  groupId:     z.string().uuid(),
});

const loanRejectSchema = z.object({
  memberPhone: z.string().min(10),
  reason:      z.string().min(5),
});

// ─── My Chamas ────────────────────────────────────────────────────────────────

export const getMyGroups = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;

  // Return all groups in the tenant that this organizer can manage
  const groups = await withTenantRLS(tenantId, async (db) =>
    db.group.findMany({
      where: { tenantId },
      include: {
        _count: { select: { members: true } },
        cycles: {
          where: { isCompleted: false },
          take: 1,
          orderBy: { startDate: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    })
  );

  return reply.send({ status: 'success', data: { groups, total: groups.length } });
};

// ─── Payment Tracker ──────────────────────────────────────────────────────────

/**
 * GET /api/organizer/groups/:groupId/tracker
 * The organizer's primary screen: who has paid this cycle vs who hasn't.
 * Returns a status-per-member list with amounts and payment method.
 */
export const getPaymentTracker = async (
  request: FastifyRequest<{ Params: { groupId: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { groupId } = request.params;

  const tracker = await withTenantRLS(tenantId, async (db) => {
    const group = await db.group.findUnique({
      where: { id: groupId },
      include: {
        members: {
          include: {
            user: { select: { firstName: true, lastName: true, phone: true } },
          },
        },
        cycles: {
          where: { isCompleted: false },
          orderBy: { startDate: 'desc' },
          take: 1,
        },
      },
    });
    if (!group) throw new AppError('Chama not found', 404, 'GROUP_NOT_FOUND');

    const activeCycle = group.cycles[0];
    if (!activeCycle) throw new AppError('No active cycle', 404, 'NO_ACTIVE_CYCLE');

    // Get all contributions this cycle
    const cycleTxs = await db.transaction.findMany({
      where: {
        groupId,
        type: 'CONTRIBUTION',
        status: 'COMPLETED',
        createdAt: { gte: activeCycle.startDate },
      },
      select: { memberId: true, amount: true, paymentMethod: true, createdAt: true, gatewayReference: true },
    });

    // Build paid map (memberId → payment detail)
    const paidMap = new Map(cycleTxs.map((t) => [t.memberId, t]));

    // Build tracker rows
    const memberStatus = group.members.map((member) => {
      const payment = paidMap.get(member.id);
      return {
        memberId:     member.id,
        memberNumber: member.memberNumber,
        name:         `${member.user.firstName} ${member.user.lastName}`,
        phone:        member.user.phone,
        status:       payment ? 'PAID' : 'UNPAID',
        amountPaid:   payment?.amount ?? 0,
        paymentMethod: payment?.paymentMethod ?? null,
        paidAt:       payment?.createdAt ?? null,
        reference:    payment?.gatewayReference ?? null,
        reputationScore: member.reputationScore,
      };
    });

    const paidCount   = memberStatus.filter((m) => m.status === 'PAID').length;
    const unpaidCount = group.members.length - paidCount;
    const dueDate     = new Date(activeCycle.startDate);
    dueDate.setDate(dueDate.getDate() + group.cycleDurationDays);

    return {
      groupName: group.name,
      groupType: group.type,
      cyclePotAmount: activeCycle.potAmount,
      expectedTotal:  group.contributionAmount.mul(group.members.length),
      dueDate,
      paidCount,
      unpaidCount,
      completionRate: group.members.length > 0
        ? `${((paidCount / group.members.length) * 100).toFixed(0)}%`
        : '0%',
      members: memberStatus,
    };
  });

  return reply.send({ status: 'success', data: tracker });
};

// ─── Record Manual Payment ────────────────────────────────────────────────────

/**
 * POST /api/organizer/payments/manual
 * Organizer records a cash payment on behalf of a member.
 * Generates a system reference for audit trail.
 */
export const recordManualPayment = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const data = manualPaymentSchema.parse(request.body);

  // Generate internal cash reference
  const cashReference = `CASH-${uuidv4().replace(/-/g, '').slice(0, 10).toUpperCase()}`;

  const result = await TransactionService.recordDeposit({
    tenantId,
    memberId:         data.memberId,
    amount:           data.amount,
    gatewayReference: cashReference,
    paymentMethod:    'MANUAL',
    rawResponse:      { note: data.note, recordedBy: request.user!.userId },
  });

  return reply.status(201).send({
    status: 'success',
    message: `Cash payment of KES ${data.amount} recorded. Reference: ${cashReference}`,
    data: {
      transactionId:  result.transactionId,
      reference:      cashReference,
      newBalance:     result.newBalance,
      reputationDelta: result.reputationDelta,
    },
  });
};

// ─── Loan Management ──────────────────────────────────────────────────────────

/**
 * GET /api/organizer/loans
 * Pending loan requests across all chamas in this tenant.
 * Includes eligibility data to help organizer decide.
 */
export const getPendingLoans = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;

  // Pending = loans that exist but have NOT been marked defaulted or fully paid
  // and were created within the last 30 days (i.e., awaiting disbursal decision)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const loans = await withTenantRLS(tenantId, async (db) =>
    db.loan.findMany({
      where: {
        isFullyPaid: false,
        isDefaulted: false,
        amountRepaid: { equals: 0 }, // Never had a payment → still pending
        member: { group: { tenantId } },
      },
      include: {
        member: {
          include: {
            user:  { select: { firstName: true, lastName: true, phone: true } },
            group: { select: { name: true } },
          },
        },
      },
      orderBy: { dueDate: 'asc' },
    })
  );

  // Attach live eligibility to each pending loan
  const loansWithEligibility = await Promise.all(
    loans.map(async (loan) => {
      const eligibility = await LoanService.checkEligibility(tenantId, loan.memberId);
      return { ...loan, eligibility };
    })
  );

  return reply.send({
    status: 'success',
    data: { loans: loansWithEligibility, total: loans.length },
  });
};

/**
 * POST /api/organizer/loans/:loanId/approve
 */
export const approveLoan = async (
  request: FastifyRequest<{ Params: { loanId: string } }>,
  reply: FastifyReply
) => {
  const tenantId  = request.tenantId!;
  const approverId = request.user!.userId;
  const { loanId } = request.params;
  const data = loanApproveSchema.parse(request.body);

  const result = await LoanService.approveLoan({
    tenantId,
    loanId,
    approverId,
    memberPhone: data.memberPhone,
    groupId:     data.groupId,
  });

  return reply.send({
    status: 'success',
    message: 'Loan approved and disbursed via M-Pesa.',
    data: { mpesaConversationId: result.mpesaConversationId },
  });
};

/**
 * POST /api/organizer/loans/:loanId/reject
 */
export const rejectLoan = async (
  request: FastifyRequest<{ Params: { loanId: string } }>,
  reply: FastifyReply
) => {
  const tenantId  = request.tenantId!;
  const rejecterId = request.user!.userId;
  const { loanId } = request.params;
  const data = loanRejectSchema.parse(request.body);

  await LoanService.rejectLoan({
    tenantId,
    loanId,
    rejecterId,
    memberPhone: data.memberPhone,
    reason:      data.reason,
  });

  return reply.send({ status: 'success', message: 'Loan request rejected. Member notified.' });
};

// ─── Member Detail View ───────────────────────────────────────────────────────

/**
 * GET /api/organizer/members/:memberId
 * Full member profile with payment history (last 12 months), loans, and score.
 */
export const getOrganizerMemberDetail = async (
  request: FastifyRequest<{ Params: { memberId: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { memberId } = request.params;

  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);

  const detail = await withTenantRLS(tenantId, async (db) => {
    const member = await db.member.findUnique({
      where: { id: memberId },
      include: {
        user:  { select: { firstName: true, lastName: true, phone: true, email: true, createdAt: true } },
        group: { select: { name: true, type: true, contributionAmount: true, cycleDurationDays: true } },
        loans: { orderBy: { dueDate: 'desc' } },
        reputationLogs: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!member) throw new AppError('Member not found', 404, 'MEMBER_NOT_FOUND');

    const paymentHistory = await db.transaction.findMany({
      where: {
        memberId,
        status: 'COMPLETED',
        createdAt: { gte: twelveMonthsAgo },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Calculate payment rate (paid months / total months since joining)
    const memberMonths = Math.max(
      Math.ceil((Date.now() - member.joinedAt.getTime()) / (30 * 24 * 60 * 60 * 1000)),
      1
    );
    const paidMonths = paymentHistory.filter((t) => t.type === 'CONTRIBUTION').length;
    const paymentRate = `${Math.min(Math.round((paidMonths / memberMonths) * 100), 100)}%`;

    return { member, paymentHistory, paymentRate, memberMonths };
  });

  return reply.send({ status: 'success', data: detail });
};