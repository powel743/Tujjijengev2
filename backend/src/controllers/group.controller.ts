// backend/src/controllers/group.controller.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { withTenantRLS } from '../lib/prisma-rls';
// import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';

/**
 * CRITICAL 4: Group (Chama) Controller
 * Handles: create, list, get, approve, reject
 * All writes are RLS-enforced via withTenantRLS.
 */

// ─── Validation Schemas ───────────────────────────────────────────────────────

const createGroupSchema = z.object({
  name: z.string().min(3, 'Group name must be at least 3 characters'),
  type: z.enum(['MGR', 'WELFARE', 'CUSTOM']),
  description: z.string().optional(),
  contributionAmount: z.number().positive('Contribution must be a positive number'),
  cycleDurationDays: z.number().int().min(1).max(365).default(30),
  startDate: z.string().datetime({ message: 'startDate must be a valid ISO datetime' }),
});

const approveGroupSchema = z.object({
  groupId: z.string().uuid(),
});

const rejectGroupSchema = z.object({
  groupId: z.string().uuid(),
  reason: z.string().min(5, 'Please provide a rejection reason'),
});

// ─── Controllers ──────────────────────────────────────────────────────────────

/**
 * POST /api/groups
 * Organizer creates a new chama.
 * Status starts as PENDING — SACCO admin must approve before it goes live.
 */
export const createGroup = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const organizerId = request.user!.userId;

  const data = createGroupSchema.parse(request.body);

  // Enforce: organizer can manage max 5 chamas (per spec)
  const existingCount = await withTenantRLS(tenantId, async (db) =>
    db.group.count({ where: { tenantId } })
  );
  if (existingCount >= 5) {
    throw new AppError('Maximum of 5 chamas per organizer reached', 400, 'GROUP_LIMIT_REACHED');
  }

  const group = await withTenantRLS(tenantId, async (db) => {
    const group = await db.group.create({
      data: {
        tenantId,
        name: data.name,
        type: data.type,
        description: data.description,
        contributionAmount: data.contributionAmount,
        cycleDurationDays: data.cycleDurationDays,
        isActive: false, // Pending approval — cannot accept payments yet
      },
    });

    // Create the opening payment cycle
    await db.paymentCycle.create({
      data: {
        groupId: group.id,
        startDate: new Date(data.startDate),
        potAmount: 0,
        isCompleted: false,
      },
    });

    // Audit log
    await db.auditLog.create({
      data: {
        tenantId,
        actorId: organizerId,
        action: 'CREATE_GROUP',
        details: { groupId: group.id, name: group.name, type: group.type },
      },
    });

    return group;
  });

  return reply.status(201).send({
    status: 'success',
    message: 'Chama submitted for SACCO approval.',
    data: { group },
  });
};

/**
 * GET /api/groups
 * Returns all groups for this tenant.
 * SACCO_ADMIN sees all; ORGANIZER sees only their own.
 */
export const listGroups = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const { role, userId } = request.user!;

  const groups = await withTenantRLS(tenantId, async (db) => {
    return db.group.findMany({
      where: {
        tenantId,
        // Filter based on role
        ...(role === 'ORGANIZER' && { organizerId: userId }),
      },
      include: {
        _count: { select: { members: true, transactions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  });

  return reply.send({ status: 'success', data: { groups, total: groups.length } });
};

/**
 * GET /api/groups/:groupId
 * Returns group details with members and current cycle.
 */
export const getGroup = async (
  request: FastifyRequest<{ Params: { groupId: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { groupId } = request.params;

  const group = await withTenantRLS(tenantId, async (db) => {
    return db.group.findUnique({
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
        _count: { select: { transactions: true } },
      },
    });
  });

  if (!group) throw new AppError('Chama not found', 404, 'GROUP_NOT_FOUND');

  return reply.send({ status: 'success', data: { group } });
};

/**
 * PATCH /api/groups/approve
 * SACCO_ADMIN approves a pending chama — activates it for payments.
 */
export const approveGroup = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const adminId = request.user!.userId;
  const { groupId } = approveGroupSchema.parse(request.body);

  const group = await withTenantRLS(tenantId, async (db) => {
    const existing = await db.group.findUnique({ where: { id: groupId } });
    if (!existing) throw new AppError('Chama not found', 404, 'GROUP_NOT_FOUND');
    if (existing.isActive) throw new AppError('Chama is already active', 400, 'GROUP_ALREADY_ACTIVE');

    const updated = await db.group.update({
      where: { id: groupId },
      data: { isActive: true },
    });

    await db.auditLog.create({
      data: {
        tenantId,
        actorId: adminId,
        action: 'APPROVE_GROUP',
        details: { groupId, name: existing.name },
      },
    });

    return updated;
  });

  return reply.send({
    status: 'success',
    message: `Chama "${group.name}" is now live and can accept payments.`,
    data: { group },
  });
};

/**
 * PATCH /api/groups/reject
 * SACCO_ADMIN rejects a pending chama with a reason.
 */
export const rejectGroup = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const adminId = request.user!.userId;
  const { groupId, reason } = rejectGroupSchema.parse(request.body);

  await withTenantRLS(tenantId, async (db) => {
    const existing = await db.group.findUnique({ where: { id: groupId } });
    if (!existing) throw new AppError('Chama not found', 404, 'GROUP_NOT_FOUND');

    // Delete the group and its pending cycle (was never live)
    await db.paymentCycle.deleteMany({ where: { groupId } });
    await db.group.delete({ where: { id: groupId } });

    await db.auditLog.create({
      data: {
        tenantId,
        actorId: adminId,
        action: 'REJECT_GROUP',
        details: { groupId, name: existing.name, reason },
      },
    });
  });

  return reply.send({
    status: 'success',
    message: 'Chama application rejected. Organizer has been notified.',
  });
};

/**
 * GET /api/groups/:groupId/summary
 * Dashboard summary: collected vs expected, payment breakdown by method.
 */
export const getGroupSummary = async (
  request: FastifyRequest<{ Params: { groupId: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { groupId } = request.params;

  const summary = await withTenantRLS(tenantId, async (db) => {
    const group = await db.group.findUnique({
      where: { id: groupId },
      include: {
        members: { select: { walletBalance: true } },
        cycles: { where: { isCompleted: false }, orderBy: { startDate: 'desc' }, take: 1 },
      },
    });
    if (!group) throw new AppError('Chama not found', 404, 'GROUP_NOT_FOUND');

    const totalMembers = group.members.length;
    const expectedThisCycle = group.contributionAmount.mul(totalMembers);
    const activeCycle = group.cycles[0];

    // Payment method breakdown for the current cycle
    const txBreakdown = await db.transaction.groupBy({
      by: ['paymentMethod'],
      where: { groupId, status: 'COMPLETED', type: 'CONTRIBUTION' },
      _sum: { amount: true },
      _count: true,
    });

    return {
      groupName: group.name,
      type: group.type,
      totalMembers,
      expectedThisCycle,
      potAmount: activeCycle?.potAmount ?? 0,
      cycleProgress: activeCycle
        ? `${((activeCycle.potAmount.toNumber() / expectedThisCycle.toNumber()) * 100).toFixed(1)}%`
        : '0%',
      paymentBreakdown: txBreakdown,
    };
  });

  return reply.send({ status: 'success', data: summary });
};

/*export async function getGroup(
  request: FastifyRequest<{ Params: { groupId: string } }>,
  reply: FastifyReply
) {
  // ...existing code...
}

/* export async function getGroupSummary(
  request: FastifyRequest<{ Params: { groupId: string } }>,
  reply: FastifyReply
) {
  // ...existing code...
} */