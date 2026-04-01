// backend/src/controllers/paystack.controller.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { paystackService, PaystackWebhookEvent } from '../services/paystack.service';
import { TransactionService } from '../services/transaction.service';
import { withTenantRLS } from '../lib/prisma-rls';
import { AppError } from '../lib/errors';

/**
 * HIGH 6: Paystack Controller
 * POST /api/payments/card/initialize  — member initiates card payment
 * POST /api/webhooks/paystack         — Paystack confirms payment
 * GET  /api/payments/card/verify/:ref — frontend callback verification
 */

const initializeSchema = z.object({
  memberId: z.string().uuid(),
  groupId:  z.string().uuid(),
  amount:   z.number().positive(),
  email:    z.string().email(),
});

// ─── Initialize ───────────────────────────────────────────────────────────────

export const initializeCardPayment = async (
  request: FastifyRequest,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const data = initializeSchema.parse(request.body);

  // Resolve member phone for notification
  const member = await withTenantRLS(tenantId, async (db) =>
    db.member.findUniqueOrThrow({
      where: { id: data.memberId },
      include: { user: { select: { phone: true } } },
    })
  );

  const reference = `TUJ-${uuidv4().replace(/-/g, '').slice(0, 12).toUpperCase()}`;

  const result = await paystackService.initializePayment({
    email: data.email,
    amount: data.amount,
    reference,
    memberId: data.memberId,
    groupId: data.groupId,
    tenantId,
    phone: member.user.phone,
  });

  return reply.send({
    status: 'success',
    data: {
      authorizationUrl: result.authorizationUrl,
      reference: result.reference,
      feeKes: result.feeKes,
      totalKes: result.totalKes,
      message: `You will be charged KES ${result.totalKes} (includes KES ${result.feeKes} card fee).`,
    },
  });
};

// ─── Frontend Callback Verify ─────────────────────────────────────────────────

export const verifyCardPayment = async (
  request: FastifyRequest<{ Params: { reference: string } }>,
  reply: FastifyReply
) => {
  const tenantId = request.tenantId!;
  const { reference } = request.params;

  const result = await paystackService.verifyPayment(reference);

  if (!result.paid) {
    throw new AppError('Payment was not successful', 400, 'PAYMENT_NOT_SUCCESSFUL');
  }

  // Check not already processed (idempotency)
  const depositResult = await TransactionService.recordDeposit({
    tenantId,
    memberId: result.memberId,
    amount: result.amount,
    gatewayReference: reference,
    paymentMethod: 'CARD',
    rawResponse: result,
  });

  return reply.send({
    status: 'success',
    message: 'Payment confirmed and credited.',
    data: {
      transactionId: depositResult.transactionId,
      newBalance: depositResult.newBalance,
      cardLast4: result.cardLast4,
      cardBrand: result.cardBrand,
    },
  });
};

// ─── Webhook ──────────────────────────────────────────────────────────────────

export const paystackWebhook = async (
  request: FastifyRequest,
  reply: FastifyReply
) => {
  // 1. Validate signature — reject anything unsigned
  const signature = request.headers['x-paystack-signature'] as string;
  const rawBody = JSON.stringify(request.body);

  if (!paystackService.verifyWebhookSignature(rawBody, signature)) {
    request.log.warn('Paystack webhook: invalid signature rejected');
    return reply.status(400).send({ error: 'Invalid signature' });
  }

  const event = request.body as PaystackWebhookEvent;

  // 2. Only process successful charges
  if (event.event !== 'charge.success') {
    return reply.send({ status: 'ignored' });
  }

  const { reference, amount, metadata, fees } = event.data;
  const netAmount = amount / 100 - fees / 100;  // Convert kobo → KES, deduct fees

  try {
    await TransactionService.recordDeposit({
      tenantId: metadata.tenantId,
      memberId: metadata.memberId,
      amount: netAmount,
      gatewayReference: reference,
      paymentMethod: 'CARD',
      rawResponse: event.data,
    });

    request.log.info(`Paystack payment processed: ${reference}`);
  } catch (error: any) {
    // DUPLICATE_TRANSACTION is safe — means callback already handled via verify endpoint
    if (error.code === 'DUPLICATE_TRANSACTION') {
      return reply.send({ status: 'already_processed' });
    }
    throw error;
  }

  return reply.send({ status: 'success' });
};