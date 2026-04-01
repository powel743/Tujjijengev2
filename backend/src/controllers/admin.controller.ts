// backend/src/controllers/admin.controller.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { withTenantRLS } from '../lib/prisma-rls';

/**
 * STANDARD 11: SACCO Admin Portal Controller
 *
 * Endpoints:
 *   GET  /api/admin/dashboard         — KPI snapshot
 *   GET  /api/admin/chamas            — Chama directory with filters
 *   GET  /api/admin/members           — All members across all chamas
 *   GET  /api/admin/transactions      — Transaction ledger with filters
 *   PATCH /api/admin/config           — Update white-label config (colors, logo)
 *   GET  /api/admin/audit-logs        — Full audit trail
 *   GET  /api/admin/pending-approvals — Chamas awaiting approval
 */

// ─── Schemas ──────────────────────────────────────────────────────────────────

const configSchema = z.object({
  // ── Branding ───────────────────────────────────────────────────────────────
  primaryColor:           z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Must be a valid hex color').optional(),
  secondaryColor:         z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Must be a valid hex color').optional(),
  logoUrl:                z.string().url('Must be a valid URL').optional(),

  // ── M-Pesa per-SACCO Daraja credentials ───────────────────────────────────
  // Moved from .env into DB — each SACCO has its own independent Paybill.
  // Super Admin portal populates these when onboarding a new SACCO.
  mpesaPaybill:           z.string().min(4).optional(),
  mpesaPasskey:           z.string().min(10).optional(),
  mpesaConsumerKey:       z.string().min(10).optional(),
  mpesaConsumerSecret:    z.string().min(10).optional(),
  mpesaInitiatorName:     z.string().min(2).optional(),
  mpesaInitiatorPassword: z.string().min(6).optional(),
  mpesaB2CShortcode:      z.string().min(4).optional(),

  // ── Paystack ──────────────────────────────────────────────────────────────
  paystackPublicKey:      z.string().startsWith('pk_').optional(),
  paystackSecretKey:      z.string().startsWith('sk_').optional(),
});

const transactionFilterSchema = z.object({
  startDate:     z.string().datetime().optional(),
  endDate:       z.string().datetime().optional(),
  groupId:       z.string().uuid().optional(),
  type:          z.enum(['CONTRIBUTION', 'LOAN_PAYMENT', 'MGR_PAYOUT', 'WITHDRAWAL', 'LOAN']).optional(),
  paymentMethod: z.enum(['MPESA', 'CARD', 'MANUAL']).optional(),
  page:          z.coerce.number().min(1).default(1),
  limit:         z.coerce.number().min(1).max(100).default(20),
});

// ─── Dashboard KPI Snapshot ───────────────────────────────────────────────────

export const getDashboard = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const now = new Date();
  const thirtyDaysAgo = new Date(now); thirtyDaysAgo.setDate(now.getDate() - 30);
  const prevThirtyStart = new Date(thirtyDaysAgo); prevThirtyStart.setDate(thirtyDaysAgo.getDate() - 30);

  const stats = await withTenantRLS(tenantId, async (db) => {
    const [
      totalMembers,
      activeChamas,
      pendingChamas,
      currentVolume,
      prevVolume,
      mpesaVolume,
      cardVolume,
      manualVolume,
      activeLoans,
      defaultedLoans,
      topGroups,
      recentTransactions,
    ] = await Promise.all([
      // Member count
      db.member.count({ where: { group: { tenantId } } }),

      // Active vs pending chamas
      db.group.count({ where: { tenantId, isActive: true } }),
      db.group.count({ where: { tenantId, isActive: false } }),

      // Current 30-day volume
      db.transaction.aggregate({
        where: { tenantId, status: 'COMPLETED', type: 'CONTRIBUTION', createdAt: { gte: thirtyDaysAgo } },
        _sum: { amount: true },
      }),

      // Previous 30-day volume (for trend %)
      db.transaction.aggregate({
        where: { tenantId, status: 'COMPLETED', type: 'CONTRIBUTION', createdAt: { gte: prevThirtyStart, lt: thirtyDaysAgo } },
        _sum: { amount: true },
      }),

      // Payment method breakdown
      db.transaction.aggregate({
        where: { tenantId, status: 'COMPLETED', paymentMethod: 'MPESA', createdAt: { gte: thirtyDaysAgo } },
        _sum: { amount: true }, _count: true,
      }),
      db.transaction.aggregate({
        where: { tenantId, status: 'COMPLETED', paymentMethod: 'CARD', createdAt: { gte: thirtyDaysAgo } },
        _sum: { amount: true }, _count: true,
      }),
      db.transaction.aggregate({
        where: { tenantId, status: 'COMPLETED', paymentMethod: 'MANUAL', createdAt: { gte: thirtyDaysAgo } },
        _sum: { amount: true }, _count: true,
      }),

      // Loan health
      db.loan.count({ where: { member: { group: { tenantId } }, isFullyPaid: false, isDefaulted: false } }),
      db.loan.count({ where: { member: { group: { tenantId } }, isDefaulted: true } }),

      // Top 5 groups by contribution volume (30 days)
      db.transaction.groupBy({
        by: ['groupId'],
        where: { tenantId, status: 'COMPLETED', type: 'CONTRIBUTION', createdAt: { gte: thirtyDaysAgo } },
        _sum: { amount: true },
        orderBy: { _sum: { amount: 'desc' } },
        take: 5,
      }),

      // Recent 10 transactions
      db.transaction.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { group: { select: { name: true } } },
      }),
    ]);

    // Calculate volume trend
    const current = currentVolume._sum.amount?.toNumber() ?? 0;
    const previous = prevVolume._sum.amount?.toNumber() ?? 0;
    const volumeTrend = previous > 0
      ? (((current - previous) / previous) * 100).toFixed(1)
      : '0.0';

    return {
      kpis: {
        totalMembers,
        activeChamas,
        pendingChamas,
        collectionVolume30d: current,
        volumeTrend: `${volumeTrend}%`,
        volumeTrendDirection: current >= previous ? 'up' : 'down',
        activeLoans,
        defaultedLoans,
      },
      paymentBreakdown: {
        mpesa:  { amount: mpesaVolume._sum.amount?.toNumber() ?? 0,  count: mpesaVolume._count },
        card:   { amount: cardVolume._sum.amount?.toNumber() ?? 0,   count: cardVolume._count },
        manual: { amount: manualVolume._sum.amount?.toNumber() ?? 0, count: manualVolume._count },
      },
      topGroups,
      recentTransactions,
    };
  });

  return reply.send({ status: 'success', data: stats });
};

// ─── Chama Directory ──────────────────────────────────────────────────────────

export const getChamaDirectory = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const query = request.query as { status?: string; type?: string; search?: string };

  const chamas = await withTenantRLS(tenantId, async (db) =>
    db.group.findMany({
      where: {
        tenantId,
        ...(query.status === 'active'  ? { isActive: true }  : {}),
        ...(query.status === 'pending' ? { isActive: false } : {}),
        ...(query.type ? { type: query.type as any } : {}),
        ...(query.search ? { name: { contains: query.search, mode: 'insensitive' as any } } : {}),
      },
      include: {
        _count: { select: { members: true, transactions: true } },
        cycles: { where: { isCompleted: false }, take: 1, orderBy: { startDate: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
    })
  );

  return reply.send({ status: 'success', data: { chamas, total: chamas.length } });
};

// ─── All Members (Cross-Chama) ────────────────────────────────────────────────

export const getAllMembers = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const query = request.query as { search?: string; groupId?: string; page?: string; limit?: string };
  const page  = parseInt(query.page  ?? '1');
  const limit = parseInt(query.limit ?? '20');

  const [members, total] = await withTenantRLS(tenantId, async (db) =>
    Promise.all([
      db.member.findMany({
        where: {
          group: { tenantId },
          ...(query.groupId ? { groupId: query.groupId } : {}),
          ...(query.search ? {
            user: {
              OR: [
                { firstName: { contains: query.search, mode: 'insensitive' as any } },
                { lastName:  { contains: query.search, mode: 'insensitive' as any } },
                { phone:     { contains: query.search } },
              ],
            },
          } : {}),
        },
        include: {
          user:  { select: { firstName: true, lastName: true, phone: true, email: true } },
          group: { select: { name: true, type: true } },
        },
        orderBy: { joinedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.member.count({ where: { group: { tenantId } } }),
    ])
  );

  return reply.send({
    status: 'success',
    data: { members, total, page, totalPages: Math.ceil(total / limit) },
  });
};

// ─── Transaction Ledger ───────────────────────────────────────────────────────

export const getTransactionLedger = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const filters = transactionFilterSchema.parse(request.query);
  const { page, limit, startDate, endDate, groupId, type, paymentMethod } = filters;

  const where: any = {
    tenantId,
    ...(startDate     ? { createdAt: { gte: new Date(startDate) } } : {}),
    ...(endDate       ? { createdAt: { lte: new Date(endDate) } }   : {}),
    ...(groupId       ? { groupId }                                  : {}),
    ...(type          ? { type }                                      : {}),
    ...(paymentMethod ? { paymentMethod }                            : {}),
  };

  const [transactions, total, totals] = await withTenantRLS(tenantId, async (db) =>
    Promise.all([
      db.transaction.findMany({
        where,
        include: {
          group: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.transaction.count({ where }),
      db.transaction.aggregate({ where: { ...where, status: 'COMPLETED' }, _sum: { amount: true, fee: true } }),
    ])
  );

  return reply.send({
    status: 'success',
    data: {
      transactions,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      summary: {
        totalAmount: totals._sum.amount?.toNumber() ?? 0,
        totalFees:   totals._sum.fee?.toNumber() ?? 0,
      },
    },
  });
};

// ─── White-Label Config ───────────────────────────────────────────────────────

export const updateTenantConfig = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const actorId  = request.user!.userId;
  const data = configSchema.parse(request.body);

  const tenant = await withTenantRLS(tenantId, async (db) => {
    const updated = await db.tenant.update({
      where: { id: tenantId },
      data,
    });

    await db.auditLog.create({
      data: {
        tenantId,
        actorId,
        action: 'UPDATE_TENANT_CONFIG',
        details: data,
      },
    });

    return updated;
  });

  return reply.send({ status: 'success', message: 'SACCO configuration updated.', data: { tenant } });
};

// ─── Audit Logs ───────────────────────────────────────────────────────────────

export const getAuditLogs = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const query = request.query as { action?: string; actorId?: string; page?: string; limit?: string };
  const page  = parseInt(query.page  ?? '1');
  const limit = parseInt(query.limit ?? '50');

  const [logs, total] = await withTenantRLS(tenantId, async (db) =>
    Promise.all([
      db.auditLog.findMany({
        where: {
          tenantId,
          ...(query.action  ? { action: { contains: query.action } } : {}),
          ...(query.actorId ? { actorId: query.actorId }             : {}),
        },
        include: {
          actor: { select: { firstName: true, lastName: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.auditLog.count({ where: { tenantId } }),
    ])
  );

  return reply.send({
    status: 'success',
    data: { logs, total, page, totalPages: Math.ceil(total / limit) },
  });
};

// ─── Pending Approvals ────────────────────────────────────────────────────────

export const getPendingApprovals = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;

  const pending = await withTenantRLS(tenantId, async (db) =>
    db.group.findMany({
      where: { tenantId, isActive: false },
      include: {
        _count: { select: { members: true } },
      },
      orderBy: { createdAt: 'asc' }, // Oldest first
    })
  );

  return reply.send({
    status: 'success',
    data: { pending, total: pending.length },
  });
};
// ─── Get White-Label Config ───────────────────────────────────────────────────

export const getTenantConfig = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;

  const tenant = await withTenantRLS(tenantId, async (db) =>
    db.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        name: true,
        slug: true,
        primaryColor: true,
        secondaryColor: true,
        logoUrl: true,
        // We typically don't send M-Pesa secrets to the frontend for security
        mpesaPaybill: true,
        createdAt: true,
      },
    })
  );

  if (!tenant) {
    return reply.status(404).send({ 
      status: 'error', 
      message: 'Tenant configuration not found.' 
    });
  }

  return reply.send({ status: 'success', data: { tenant } });
};