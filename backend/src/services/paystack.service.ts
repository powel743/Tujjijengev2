// backend/src/services/paystack.service.ts
import axios from 'axios';
import crypto from 'crypto';
import { env } from '../lib/env';
import { AppError } from '../lib/errors';

/**
 * HIGH 6: Paystack Card Payment Service
 * Handles payment initialization, verification, and webhook signature validation.
 * Min transaction: KES 1,000 (per spec — card payments only above this threshold).
 */

const PAYSTACK_API = 'https://api.paystack.co';
const CARD_MIN_AMOUNT = 1000;

// ─── Types ────────────────────────────────────────────────────────────────────

interface InitializeParams {
  email: string;
  amount: number;          // KES — we convert to kobo internally
  reference: string;       // Unique per transaction — use uuid
  memberId: string;
  groupId: string;
  tenantId: string;
  phone: string;
}

interface InitializeResult {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
  feeKes: number;         // What the member pays on top (2.9% + KES 10)
  totalKes: number;
}

interface VerifyResult {
  paid: boolean;
  amount: number;         // KES
  reference: string;
  memberId: string;
  groupId: string;
  tenantId: string;
  phone: string;
  cardLast4: string;
  cardBrand: string;
  gatewayFee: number;
}

export interface PaystackWebhookEvent {
  event: string;
  data: {
    reference: string;
    amount: number;        // In kobo
    status: string;
    customer: { email: string; phone?: string };
    metadata: {
      memberId: string;
      groupId: string;
      tenantId: string;
      phone: string;
    };
    authorization: {
      last4: string;
      card_type: string;
      bank: string;
      country_code: string;
    };
    fees: number;          // In kobo
  };
}

// ─── Service ──────────────────────────────────────────────────────────────────

class PaystackService {
  private static instance: PaystackService;

  private constructor() {}

  public static getInstance(): PaystackService {
    if (!PaystackService.instance) {
      PaystackService.instance = new PaystackService();
    }
    return PaystackService.instance;
  }

  private get headers() {
    return {
      Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
      'Content-Type': 'application/json',
    };
  }

  // ── Fee Calculator ──────────────────────────────────────────────────────────

  /**
   * Calculates what the member actually pays including Paystack fees.
   * Fee: 2.9% + KES 10 (capped at KES 2,000 for local cards).
   * Member always pays fees — this matches the spec "Customer Pays" model.
   */
  public calculateFee(amountKes: number): { fee: number; total: number } {
    const fee = Math.round(amountKes * 0.029 + 10);
    const cappedFee = Math.min(fee, 2000);
    return { fee: cappedFee, total: amountKes + cappedFee };
  }

  // ── Initialize Payment ──────────────────────────────────────────────────────

  public async initializePayment(params: InitializeParams): Promise<InitializeResult> {
    if (params.amount < CARD_MIN_AMOUNT) {
      throw new AppError(
        `Minimum card payment is KES ${CARD_MIN_AMOUNT}`,
        400,
        'CARD_MIN_AMOUNT'
      );
    }

    const { fee, total } = this.calculateFee(params.amount);

    try {
      const response = await axios.post(
        `${PAYSTACK_API}/transaction/initialize`,
        {
          email: params.email,
          amount: total * 100,   // Convert KES → kobo
          reference: params.reference,
          callback_url: `${env.FRONTEND_URL}/payment/callback`,
          metadata: {
            memberId: params.memberId,
            groupId: params.groupId,
            tenantId: params.tenantId,
            phone: params.phone,
            cancel_action: `${env.FRONTEND_URL}/payment/cancelled`,
          },
          channels: ['card'],
          currency: 'KES',
        },
        { headers: this.headers }
      );

      const { authorization_url, access_code, reference } = response.data.data;

      return {
        authorizationUrl: authorization_url,
        accessCode: access_code,
        reference,
        feeKes: fee,
        totalKes: total,
      };
    } catch (error: any) {
      throw new AppError(
        error.response?.data?.message ?? 'Paystack initialization failed',
        error.response?.status ?? 502,
        'PAYSTACK_INIT_ERROR'
      );
    }
  }

  // ── Verify Payment ──────────────────────────────────────────────────────────

  /**
   * Verifies a payment by reference.
   * Used for the frontend callback redirect — confirms payment before crediting.
   */
  public async verifyPayment(reference: string): Promise<VerifyResult> {
    try {
      const response = await axios.get(
        `${PAYSTACK_API}/transaction/verify/${reference}`,
        { headers: this.headers }
      );

      const data = response.data.data;

      if (data.status !== 'success') {
        throw new AppError(
          `Payment not successful: ${data.status}`,
          400,
          'PAYSTACK_PAYMENT_FAILED'
        );
      }

      const metadata = data.metadata;

      return {
        paid: true,
        amount: data.amount / 100 - (data.fees / 100),  // Net KES after fees
        reference: data.reference,
        memberId: metadata.memberId,
        groupId: metadata.groupId,
        tenantId: metadata.tenantId,
        phone: metadata.phone,
        cardLast4: data.authorization.last4,
        cardBrand: data.authorization.card_type,
        gatewayFee: data.fees / 100,
      };
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        error.response?.data?.message ?? 'Paystack verification failed',
        error.response?.status ?? 502,
        'PAYSTACK_VERIFY_ERROR'
      );
    }
  }

  // ── Webhook Signature Verification ─────────────────────────────────────────

  /**
   * Verifies the HMAC-SHA512 signature Paystack sends with every webhook.
   * NEVER process a webhook without validating this first.
   */
  public verifyWebhookSignature(rawBody: string, signature: string): boolean {
    const expectedHash = crypto
      .createHmac('sha512', env.PAYSTACK_SECRET_KEY)
      .update(rawBody)
      .digest('hex');
    return expectedHash === signature;
  }
}

export const paystackService = PaystackService.getInstance();