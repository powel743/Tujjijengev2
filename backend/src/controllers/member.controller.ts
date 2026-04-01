// backend/src/controllers/member.controller.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { withTenantRLS } from '../lib/prisma-rls';
import { AppError } from '../lib/errors';
// import { TransactionService } from '../services/transaction.service';
import { calculateMemberScore, formatScoreCard } from '../services/reputation.service';
import { enqueueNotification } from '../lib/queue';

/**
 * CRITICAL 5: Member Controller
 * Handles: add, remove (with payout calc), transfer, cross-chama lookup, reputation card
 */

// ─── Schemas ──────────────────────────────────────────────────────────────────

const addMemberSchema = z.object({
  groupId: z.string().uuid(),
  userId: z.string().uuid(),
  memberNumber: z.string().min(3, 'Member number must be at least 3 characters'),
});

const removeMemberSchema = z.object({
  groupId: z.string().uuid(),
  memberId: z.string().uuid(),
  reason: z.string().optional(),
});

const transferMemberSchema = z.object({
  memberId: z.string().uuid(),
  fromGroupId: z.string().uuid(),
  toGroupId: z.string().uuid(),
  newMemberNumber: z.string().min(3),
});

// ─── Controllers ──────────────────────────────────────────────────────────────

/**
 * POST /api/members
 * Organizer adds a user to a chama.
 * User must already exist in the tenant (registered via auth).
 */
export const addMember = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const actorId = request.user!.userId;
  const data = addMemberSchema.parse(request.body);

  // Validate: memberNumber must be unique across tenant (M-Pesa BillRefNumber)
  const existing = await withTenantRLS(tenantId, async (db) =>
    db.member.findUnique({ where: { memberNumber: data.memberNumber } })
  );
  if (existing) {
    throw new AppError('Member number already in use', 409, 'MEMBER_NUMBER_TAKEN');
  }

  // Validate: group must be active
  const group = await withTenantRLS(tenantId, async (db) =>
    db.group.findUnique({ where: { id: data.groupId } })
  );
  if (!group) throw new AppError('Chama not found', 404, 'GROUP_NOT_FOUND');
  if (!group.isActive) throw new AppError('Chama is pending approval', 400, 'GROUP_NOT_ACTIVE');

  const member = await withTenantRLS(tenantId, async (db) => {
    const member = await db.member.create({
      data: {
        groupId: data.groupId,
        userId: data.userId,
        memberNumber: data.memberNumber,
        walletBalance: 0,
        reputationScore: 0,
      },
      include: {
        user: { select: { firstName: true, lastName: true, phone: true } },
      },
    });

    await db.auditLog.create({
      data: {
        tenantId,
        actorId,
        action: 'ADD_MEMBER',
        details: { memberId: member.id, groupId: data.groupId, memberNumber: data.memberNumber },
      },
    });

    return member;
  });

  // Welcome notification
  await enqueueNotification({
    channel: 'WHATSAPP',
    to: member.user.phone,
    message:
      `━━━━━━━━━━━━━━━━━\n` +
      `👋 WELCOME TO ${group.name.toUpperCase()}\n\n` +
      `Hi ${member.user.firstName}!\n` +
      `You've been added to ${group.name}.\n` +
      `Your M-Pesa account number: ${data.memberNumber}\n\n` +
      `Contribution: KES ${group.contributionAmount} every ${group.cycleDurationDays} days.\n\n` +
      `Reply BALANCE to check your standing.\n` +
      `━━━━━━━━━━━━━━━━━`,
    tenantId,
    memberId: member.id,
    priority: 1,
  });

  return reply.status(201).send({
    status: 'success',
    message: `${member.user.firstName} added to ${group.name}.`,
    data: { member },
  });
};

/**
 * DELETE /api/members/:memberId
 * Organizer removes a member.
 * Calculates net payout (balance - outstanding loans - late fees).
 * If positive balance, initiates B2C payout before removal.
 */
export const removeMember = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const actorId = request.user!.userId;
  const data = removeMemberSchema.parse(request.body);

  const removal = await withTenantRLS(tenantId, async (db) => {
    const member = await db.member.findUnique({
      where: { id: data.memberId },
      include: {
        user: { select: { firstName: true, lastName: true, phone: true } },
        loans: { where: { isFullyPaid: false, isDefaulted: false } },
      },
    });

    if (!member) throw new AppError('Member not found', 404, 'MEMBER_NOT_FOUND');
    if (member.groupId !== data.groupId) {
      throw new AppError('Member does not belong to this chama', 400, 'MEMBER_GROUP_MISMATCH');
    }

    // Calculate net payout
    const totalLoanOwed = member.loans.reduce(
      (sum, loan) => sum.plus(loan.amountPrincipal.add(loan.amountInterest).sub(loan.amountRepaid)),
      require('@prisma/client/runtime/library').Decimal(0)
    );
    const netPayout = member.walletBalance.sub(totalLoanOwed);

    await db.auditLog.create({
      data: {
        tenantId,
        actorId,
        action: 'REMOVE_MEMBER',
        details: {
          memberId: data.memberId,
          memberName: `${member.user.firstName} ${member.user.lastName}`,
          walletBalance: member.walletBalance.toNumber(),
          totalLoanOwed: totalLoanOwed.toNumber(),
          netPayout: netPayout.toNumber(),
          reason: data.reason,
        },
      },
    });

    // Soft-remove: anonymise membership, retain transaction history for audit
    await db.member.update({
      where: { id: data.memberId },
      data: { walletBalance: 0 },
    });

    return { member, netPayout, totalLoanOwed };
  });

  const { member, netPayout, totalLoanOwed } = removal;

  // If net payout is positive, initiate B2C (done outside RLS block)
  let payoutMessage = '';
  if (netPayout.greaterThan(0)) {
    const { mpesaService } = await import('../services/mpesa.service');
    await mpesaService.sendB2CDisbursement({
      phone: member.user.phone,
      amount: netPayout.toNumber(),
      reference: `EXIT-${data.memberId}`,
      occasion: 'Chama Exit Payout',
    });
    payoutMessage = `KES ${netPayout.toFixed(2)} has been sent to your M-Pesa.`;
  } else if (netPayout.lessThan(0)) {
    payoutMessage = `Note: KES ${totalLoanOwed.toFixed(2)} outstanding loan remains on record.`;
  }

  await enqueueNotification({
    channel: 'WHATSAPP',
    to: member.user.phone,
    message:
      `Tujijenge Update\n\n` +
      `Hi ${member.user.firstName}, you have been removed from your chama.\n\n` +
      `Wallet balance: KES ${member.walletBalance.toFixed(2)}\n` +
      `Loans owed: KES ${totalLoanOwed.toFixed(2)}\n` +
      `Net payout: KES ${netPayout.toFixed(2)}\n\n` +
      `${payoutMessage}\n\n` +
      `Your reputation score is retained.`,
    tenantId,
    priority: 1,
  });

  return reply.send({
    status: 'success',
    message: `Member removed. ${payoutMessage}`,
    data: {
      walletBalance: member.walletBalance,
      totalLoanOwed,
      netPayout,
    },
  });
};

/**
 * POST /api/members/transfer
 * Transfers a member between two chamas within the same SACCO.
 * Both organizers must approve — this endpoint is the execution step
 * after both approvals are recorded (approval flow handled separately).
 */
export const transferMember = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const actorId = request.user!.userId;
  const data = transferMemberSchema.parse(request.body);

  await withTenantRLS(tenantId, async (db) => {
    const member = await db.member.findUnique({
      where: { id: data.memberId },
      include: { user: { select: { firstName: true } } },
    });
    if (!member) throw new AppError('Member not found', 404, 'MEMBER_NOT_FOUND');
    if (member.groupId !== data.fromGroupId) {
      throw new AppError('Member is not in the source chama', 400, 'TRANSFER_SOURCE_MISMATCH');
    }

    // Validate no outstanding loans
    const activeLoans = await db.loan.count({
      where: { memberId: data.memberId, isFullyPaid: false, isDefaulted: false },
    });
    if (activeLoans > 0) {
      throw new AppError('Member has outstanding loans. Repay before transferring.', 400, 'TRANSFER_BLOCKED_LOAN');
    }

    // Validate new memberNumber is unique
    const numTaken = await db.member.findUnique({ where: { memberNumber: data.newMemberNumber } });
    if (numTaken) throw new AppError('New member number is already in use', 409, 'MEMBER_NUMBER_TAKEN');

    // Execute transfer
    await db.member.update({
      where: { id: data.memberId },
      data: {
        groupId: data.toGroupId,
        memberNumber: data.newMemberNumber,
        walletBalance: 0, // Balance handled per organizers' agreement
      },
    });

    await db.auditLog.create({
      data: {
        tenantId,
        actorId,
        action: 'TRANSFER_MEMBER',
        details: {
          memberId: data.memberId,
          fromGroupId: data.fromGroupId,
          toGroupId: data.toGroupId,
          newMemberNumber: data.newMemberNumber,
        },
      },
    });
  });

  return reply.send({ status: 'success', message: 'Member transferred successfully.' });
};

/**
 * GET /api/members/:memberId
 * Get member profile — payment history, loans, reputation.
 */
export const getMember = async (
  request: FastifyRequest<{ Params: { memberId: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { memberId } = request.params;

  const member = await withTenantRLS(tenantId, async (db) =>
    db.member.findUnique({
      where: { id: memberId },
      include: {
        user: { select: { firstName: true, lastName: true, phone: true, email: true } },
        group: { select: { name: true, type: true, contributionAmount: true } },
        loans: { orderBy: { dueDate: 'desc' }, take: 5 },
        reputationLogs: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    })
  );

  if (!member) throw new AppError('Member not found', 404, 'MEMBER_NOT_FOUND');

  return reply.send({ status: 'success', data: { member } });
};

/**
 * GET /api/members/:memberId/score
 * Returns full FICO-style reputation breakdown + WhatsApp-formatted score card.
 */
export const getMemberScore = async (
  request: FastifyRequest<{ Params: { memberId: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { memberId } = request.params;

  const member = await withTenantRLS(tenantId, async (db) =>
    db.member.findUnique({
      where: { id: memberId },
      include: { user: { select: { firstName: true } } },
    })
  );
  if (!member) throw new AppError('Member not found', 404, 'MEMBER_NOT_FOUND');

  const breakdown = await calculateMemberScore(memberId);
  const scoreCard = formatScoreCard(member.user.firstName, breakdown);

  return reply.send({
    status: 'success',
    data: { breakdown, scoreCard },
  });
};

/**
 * GET /api/members/lookup?phone=254712345678
 * SACCO Admin: cross-chama member lookup for support.
 * Audit-logged per KDPA compliance.
 */
export const lookupMember = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const actorId = request.user!.userId;
  const { phone } = request.query as { phone: string };

  if (!phone) throw new AppError('phone query parameter is required', 400, 'MISSING_PHONE');

  const results = await withTenantRLS(tenantId, async (db) => {
    const user = await db.user.findUnique({
      where: { tenantId_phone: { tenantId, phone } },
      include: {
        memberships: {
          include: {
            group: { select: { name: true, type: true } },
          },
        },
      },
    });

    if (!user) return null;

    // KDPA: log every admin lookup
    await db.auditLog.create({
      data: {
        tenantId,
        actorId,
        action: 'MEMBER_LOOKUP',
        details: { searchPhone: phone, foundUserId: user.id },
      },
    });

    return user;
  });

  if (!results) throw new AppError('No member found with that phone number', 404, 'MEMBER_NOT_FOUND');

  return reply.send({ status: 'success', data: { member: results } });
};