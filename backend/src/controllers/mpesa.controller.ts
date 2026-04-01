// backend/src/controllers/mpesa.controller.ts
import { FastifyReply, FastifyRequest } from 'fastify';
import { prisma } from '../lib/prisma';
import { TransactionService } from '../services/transaction.service';
import { AppError } from '../lib/errors';

/**
 * PHASE 3: Financial Core - M-Pesa Callback Controller
 * Integrates Safaricom Webhooks with the Transaction Engine.
 */

export const validate = async (request: FastifyRequest, reply: FastifyReply) => {
  const body = request.body as any;
  const accountNumber = body.BillRefNumber;

  const member = await prisma.member.findUnique({
    where: { memberNumber: accountNumber },
    select: { id: true }
  });

  if (!member) {
    return reply.status(200).send({
      ResultCode: "C2B00012",
      ResultDesc: "Rejected: Invalid Account Number"
    });
  }

  return reply.status(200).send({
    ResultCode: 0,
    ResultDesc: "Accepted"
  });
};

export const confirm = async (request: FastifyRequest, reply: FastifyReply) => {
  const body = request.body as any;

  try {
    // 1. Identify the Member and Tenant
    const member = await prisma.member.findUnique({
      where: { memberNumber: body.BillRefNumber },
      select: { id: true, userId: true, group: { select: { tenantId: true } } }
    });

    if (!member) {
      request.log.error(`Orphan Payment: ${body.TransID} for Account ${body.BillRefNumber}`);
      return reply.status(200).send({ ResultCode: 0, ResultDesc: "Acknowledge" });
    }

    // 2. Trigger the Atomic Transaction Engine
    await TransactionService.recordDeposit({
      tenantId: member.group.tenantId,
      memberId: member.id,
      amount: body.TransAmount,
      gatewayReference: body.TransID,
      paymentMethod: 'MPESA',
      rawResponse: body
    });

    return reply.status(200).send({
      ResultCode: 0,
      ResultDesc: "Success"
    });

  } catch (error) {
    request.log.error(error, 'M-Pesa Confirmation Failure');
    // We still return 0 to Safaricom to stop retries, but we log the error for internal audit
    return reply.status(200).send({ ResultCode: 0, ResultDesc: "Acknowledge with Error" });
  }
};