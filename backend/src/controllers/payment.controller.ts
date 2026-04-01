// backend/src/controllers/payment.controller.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { withTenantRLS } from '../lib/prisma-rls';
import { initiateStkPush, resolveMpesaCredentials } from '../services/mpesa.service';
//import { AppError } from '../lib/errors';

/**
 * M-Pesa STK Push — initiates a PIN prompt on the member's phone.
 *
 * Route: POST /api/payments/mpesa/stk
 * Auth:  Bearer token required
 *
 * Flow:
 *  1. Load Tenant record → resolve M-Pesa credentials (DB → .env fallback)
 *  2. Call Safaricom Daraja STK Push API
 *  3. Member's phone rings with M-Pesa PIN prompt
 *  4. Member enters PIN → Safaricom calls /api/webhooks/mpesa/stk/callback
 *  5. Callback handler credits the wallet (see mpesa.controller.ts)
 *
 * Frontend: After calling this endpoint, poll GET /api/members/:id every
 * 5 seconds until walletBalance changes — that confirms payment went through.
 */

const stkSchema = z.object({
  amount:   z.number().positive('Amount must be positive'),
  phone:    z.string().min(10, 'Phone must be in format 254XXXXXXXXX'),
  memberId: z.string().uuid('memberId must be a valid UUID').optional(),
  groupId:  z.string().uuid('groupId must be a valid UUID').optional(),
});

export const initiateMpesaStk = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const userId   = request.user!.userId;

  const { amount, phone, memberId, groupId } = stkSchema.parse(request.body);

  // 1. Load tenant and optionally resolve member details
  const { tenant, member } = await withTenantRLS(tenantId, async (db) => {
    const tenant = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });

    let member = null;
    if (memberId) {
      member = await db.member.findUnique({
        where: { id: memberId },
        include: { group: { select: { name: true } } },
      });
    } else {
      // Fallback: find the calling user's first active membership
      member = await db.member.findFirst({
        where: { userId, ...(groupId ? { groupId } : {}) },
        include: { group: { select: { name: true } } },
        orderBy: { joinedAt: 'desc' },
      });
    }

    return { tenant, member };
  });

  // 2. Resolve this SACCO's M-Pesa credentials (DB -> .env fallback for dev)
// Pass the 'tenant' OBJECT we fetched above, not the ID string!
const credentials = resolveMpesaCredentials(tenant);

  // 3. Build a meaningful account reference for the STK prompt
  const accountReference = member?.memberNumber ?? tenant.slug;
  const transactionDesc  = member?.group?.name
    ? `Payment to ${member.group.name}`
    : `Payment to ${tenant.name}`;

  // 4. Initiate the STK Push
  const result = await initiateStkPush(tenantId, {
    credentials,
    phone,
    amount,
    accountReference,
    transactionDesc,
  });

  return reply.status(200).send({
    status: 'success',
    message: 'M-Pesa prompt sent. Ask member to check their phone and enter PIN.',
    data: {
      checkoutRequestId: result.checkoutRequestId,
      responseCode:      result.responseCode,
      phone,
      amount,
      accountReference,
    },
  });
};

export const initiatePayment = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;

  // 1. You MUST fetch the actual tenant record from the DB first
  const tenantRecord = await withTenantRLS(tenantId, async (db) => {
    return await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });
  });

  // 2. Now pass the OBJECT to the resolver (Remove 'await'—it's a sync function)
  const credentials = resolveMpesaCredentials(tenantRecord);

  if (!credentials) {
    return reply.status(400).send({
      status: 'error',
      message: 'M-Pesa credentials not configured',
    });
  }
  
  // …rest of logic using 'credentials' instead of 'tenant'…
};
  