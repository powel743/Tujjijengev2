// backend/src/controllers/disbursement.controller.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { withTenantRLS } from '../lib/prisma-rls';
import { AppError } from '../lib/errors';
import { sendB2CDisbursement, resolveMpesaCredentials, parseB2CResult } from '../services/mpesa.service';
import { TransactionService } from '../services/transaction.service';
import { v4 as uuidv4 } from 'uuid';

/**
 * HIGH 8: MGR Disbursement + Payment Cycle Management
 *
 * Endpoints:
 * GET  /api/disbursements/mgr/:groupId    — Who receives next pot + readiness check
 * POST /api/disbursements/mgr/process     — Approve & B2C to winner, auto-start next cycle
 * POST /api/disbursements/withdrawal      — Organizer approves member withdrawal (B2C)
 * POST /api/disbursements/manual          — Record cash/welfare disbursement
 * GET  /api/cycles/:groupId/current       — Get current active cycle
 * GET  /api/cycles/:groupId/history       — Cycle history with pot amounts
 */

// ─── Schemas ──────────────────────────────────────────────────────────────────

const processMgrSchema = z.object({
  groupId: z.string().uuid(),
  recipientMemberId: z.string().uuid(),
  cycleId: z.string().uuid(),
});

const withdrawalSchema = z.object({
  groupId:   z.string().uuid(),
  memberId:  z.string().uuid(),
  amount:    z.number().positive(),
  reason:    z.string().min(3),
});

const manualSchema = z.object({
  groupId: z.string().uuid(),
  memberId: z.string().uuid(),
  amount: z.number().positive(),
  reference: z.string().min(3),
  type: z.enum(['MGR_PAYOUT', 'WITHDRAWAL']),
  note: z.string().optional(),
});

// ─── MGR Payout ───────────────────────────────────────────────────────────────

export const getMgrStatus = async (
  request: FastifyRequest<{ Params: { groupId: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { groupId } = request.params;

  const result = await withTenantRLS(tenantId, async (db) => {
    const group = await db.group.findUnique({
      where: { id: groupId },
      include: {
        members: {
          include: { user: { select: { firstName: true, lastName: true, phone: true } } },
          orderBy: { joinedAt: 'asc' },
        },
        cycles: { where: { isCompleted: false }, orderBy: { startDate: 'desc' }, take: 1 },
      },
    });
    if (!group) throw new AppError('Chama not found', 404, 'GROUP_NOT_FOUND');
    if (group.type !== 'MGR') throw new AppError('MGR endpoint only', 400, 'NOT_MGR');

    const activeCycle = group.cycles[0];
    if (!activeCycle) throw new AppError('No active cycle', 400, 'NO_ACTIVE_CYCLE');

    const completedPayouts = await db.transaction.findMany({
      where: { groupId, type: 'MGR_PAYOUT', status: 'COMPLETED' }, select: { memberId: true },
    });
    const paidIds = new Set(completedPayouts.map((t) => t.memberId));
    const nextRecipient = group.members.find((m) => !paidIds.has(m.id));
    const allPaid = group.members.every((m) => m.walletBalance.greaterThanOrEqualTo(group.contributionAmount));

    return {
      groupName: group.name, activeCycle, potAmount: activeCycle.potAmount,
      expectedPot: group.contributionAmount.mul(group.members.length),
      allMembersPaid: allPaid, readyForDisbursement: allPaid && !!nextRecipient,
      cycleProgress: `${paidIds.size}/${group.members.length} rounds complete`,
      nextRecipient: nextRecipient ? {
        memberId: nextRecipient.id,
        name: `${nextRecipient.user.firstName} ${nextRecipient.user.lastName}`,
        phone: nextRecipient.user.phone, roundNumber: paidIds.size + 1,
      } : null,
    };
  });

  return reply.send({ status: 'success', data: result });
};

/**
 * POST /api/disbursements/mgr/process
 * Organizer approves the current cycle's pot payout to the next recipient.
 */
export const processMgrDisbursement = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const adminId  = request.user!.userId;
  const data = processMgrSchema.parse(request.body);

  const { recipient, potAmount, tenant } = await withTenantRLS(tenantId, async (db) => {
    const member = await db.member.findUniqueOrThrow({
      where: { id: data.recipientMemberId },
      include: { user: { select: { firstName: true, phone: true } }, group: { select: { contributionAmount: true, name: true } } },
    });
    const memberCount = await db.member.count({ where: { groupId: data.groupId } });
    const tenant = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    return { recipient: member, potAmount: member.group.contributionAmount.mul(memberCount), tenant };
  });

  // Resolve this SACCO's M-Pesa credentials (DB record -> .env fallback for dev)
  const credentials = resolveMpesaCredentials(tenant);

  // Send B2C disbursement to recipient
  const b2c = await sendB2CDisbursement(tenantId, {
    credentials,
    phone: recipient.user.phone, amount: potAmount.toNumber(),
    reference: `MGR-${data.cycleId.slice(0, 8)}`, occasion: `MGR Payout — ${recipient.group.name}`,
  });

  // Record disbursement + close cycle atomically
  await withTenantRLS(tenantId, async (db) => {
    await db.transaction.create({
      data: {
        tenantId, groupId: data.groupId, memberId: data.recipientMemberId,
        amount: potAmount, type: 'MGR_PAYOUT', status: 'COMPLETED',
        paymentMethod: 'MPESA', gatewayReference: b2c.conversationId,
      },
    });
    await db.paymentCycle.update({ where: { id: data.cycleId }, data: { isCompleted: true, endDate: new Date() } });

    const totalMembers = await db.member.count({ where: { groupId: data.groupId } });
    const donePayouts  = await db.transaction.count({ where: { groupId: data.groupId, type: 'MGR_PAYOUT', status: 'COMPLETED' } });
    
    // Open the next cycle immediately if not all members have been paid
    if (donePayouts < totalMembers) {
      await db.paymentCycle.create({ data: { groupId: data.groupId, startDate: new Date(), potAmount: 0, isCompleted: false } });
    }
    
    // Audit log
    await db.auditLog.create({
      data: { tenantId, actorId: adminId, action: 'MGR_DISBURSEMENT',
        details: { groupId: data.groupId, recipientMemberId: data.recipientMemberId, amount: potAmount.toNumber() } },
    });
  });

  return reply.send({ status: 'success', message: `KES ${potAmount.toFixed(2)} sent to ${recipient.user.firstName}.`, data: { conversationId: b2c.conversationId } });
};

// ─── Withdrawal Approval ──────────────────────────────────────────────────────

/**
 * POST /api/disbursements/withdrawal
 * Organizer approves a welfare/custom chama withdrawal request via M-Pesa B2C.
 */
export const processWithdrawal = async (
  request: FastifyRequest,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const adminId  = request.user!.userId;
  const data = withdrawalSchema.parse(request.body);

  // Validate member balance & fetch tenant credentials
  const { member, tenant } = await withTenantRLS(tenantId, async (db) => {
    const m = await db.member.findUniqueOrThrow({
      where: { id: data.memberId },
      include: { user: { select: { phone: true, firstName: true } } },
    });
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    return { member: m, tenant: t };
  });

  const { Decimal } = await import('@prisma/client/runtime/library');
  if (member.walletBalance.lessThan(new Decimal(data.amount))) {
    throw new AppError(
      `Insufficient balance. Member has KES ${member.walletBalance.toFixed(2)}`,
      400,
      'INSUFFICIENT_BALANCE'
    );
  }

  const reference = `WDR-${uuidv4().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
  
  // Resolve multi-tenant M-Pesa credentials
  const credentials = resolveMpesaCredentials(tenant);

  // B2C to member
  const b2cResult = await sendB2CDisbursement(tenantId, {
    credentials,
    phone: member.user.phone,
    amount: data.amount,
    reference,
    occasion: `Withdrawal — ${data.reason}`,
  });

  // Record in ledger
  await TransactionService.recordDisbursement({
    tenantId,
    memberId: data.memberId,
    groupId: data.groupId,
    amount: data.amount,
    disbursementType: 'WITHDRAWAL',
    reference: b2cResult.conversationId,
    initiatedByAdminId: adminId,
  });

  return reply.send({
    status: 'success',
    message: `KES ${data.amount.toLocaleString('en-KE')} withdrawal processed for ${member.user.firstName}.`,
    data: { reference, mpesaConversationId: b2cResult.conversationId },
  });
};

// ─── Manual Disbursement ──────────────────────────────────────────────────────

/**
 * POST /api/disbursements/manual
 * Organizer records a manual/cash payout that happened outside the platform.
 */
export const recordManualDisbursement = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const adminId  = request.user!.userId;
  const data = manualSchema.parse(request.body);

  await TransactionService.recordDisbursement({
    tenantId, memberId: data.memberId, groupId: data.groupId,
    amount: data.amount, disbursementType: data.type,
    reference: data.reference, initiatedByAdminId: adminId,
  });

  return reply.send({ status: 'success', message: 'Disbursement recorded.' });
};

// ─── B2C Result Webhook ───────────────────────────────────────────────────────

/**
 * POST /api/webhooks/mpesa/b2c/result
 * Async result from Safaricom confirming B2C success or failure.
 */
export const handleB2CResult = async (
  request: FastifyRequest,
  reply: FastifyReply
) => {
  const result = parseB2CResult(request.body);

  if (!result.success) {
    request.log.error({ result }, `B2C Disbursement failed. Code: ${result.errorCode}`);
    // TODO: trigger compensating action (notify admin, flag transaction for review)
  } else {
    request.log.info(`B2C confirmed: ${result.transactionId} — KES ${result.amount} to ${result.phone}`);
  }

  // Always respond 200 to stop Safaricom retries
  return reply.send({ ResultCode: 0, ResultDesc: 'Accepted' });
};

/**
 * POST /api/webhooks/mpesa/b2c/timeout
 * Safaricom fires this if B2C takes too long — treat as failure.
 */
export const handleB2CTimeout = async (
  request: FastifyRequest,
  reply: FastifyReply
) => {
  request.log.error({ body: request.body }, 'B2C timeout — disbursement may have failed');
  return reply.send({ ResultCode: 0, ResultDesc: 'Acknowledged' });
};

// ─── Payment Cycle Management ─────────────────────────────────────────────────

/**
 * GET /api/cycles/:groupId/current
 */
export const getCurrentCycle = async (
  request: FastifyRequest<{ Params: { groupId: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { groupId } = request.params;

  const cycle = await withTenantRLS(tenantId, async (db) => {
    const cycle = await db.paymentCycle.findFirst({
      where: { groupId, isCompleted: false },
      orderBy: { startDate: 'desc' },
    });

    const group = await db.group.findUnique({
      where: { id: groupId },
      select: { contributionAmount: true, members: { select: { id: true, walletBalance: true } } },
    });

    if (!cycle || !group) return null;

    const totalMembers = group.members.length;
    const expected = group.contributionAmount.mul(totalMembers);
    const percentComplete = expected.greaterThan(0)
      ? cycle.potAmount.div(expected).mul(100).toFixed(1)
      : '0.0';

    return { ...cycle, totalMembers, expected, percentComplete };
  });

  if (!cycle) throw new AppError('No active cycle found', 404, 'NO_ACTIVE_CYCLE');

  return reply.send({ status: 'success', data: { cycle } });
};

/**
 * GET /api/cycles/:groupId/history
 */
export const getCycleHistory = async (
  request: FastifyRequest<{ Params: { groupId: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { groupId } = request.params;

  const cycles = await withTenantRLS(tenantId, async (db) =>
    db.paymentCycle.findMany({
      where: { groupId },
      orderBy: { startDate: 'desc' },
    })
  );

  return reply.send({ status: 'success', data: { cycles, total: cycles.length } });
};