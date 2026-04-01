// backend/src/services/mpesa.service.ts
import axios from 'axios';
import { env } from '../lib/env';
import { AppError } from '../lib/errors';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * M-Pesa Service — Per-Tenant Credentials
 *
 * Each SACCO has its own Daraja Paybill with its own:
 *   - Consumer Key / Secret  (OAuth2 token per SACCO)
 *   - Passkey                (STK Push password hash per SACCO)
 *   - Initiator Name/Password (B2C disbursement per SACCO)
 *
 * Credential resolution order:
 *   1. Tenant DB record (production — each SACCO has its own)
 *   2. .env fallback    (development/sandbox — single shared test account)
 *
 * Token caching is per-tenant: Map<tenantId, { token, expiry }>
 * so each SACCO's OAuth token is independently refreshed.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * Per-tenant M-Pesa credentials.
 * Resolved by resolveMpesaCredentials() before calling any M-Pesa method.
 */
export interface TenantMpesaCredentials {
  consumerKey:        string;
  consumerSecret:     string;
  shortcode:          string;
  passkey:            string;
  initiatorName:      string;
  initiatorPassword:  string;
  b2cShortcode:       string;
}

export interface StkPushParams {
  credentials:      TenantMpesaCredentials;
  phone:            string;   // e.g. "254712345678"
  amount:           number;   // KES whole number
  accountReference: string;   // Member number
  transactionDesc:  string;
}

export interface B2CParams {
  credentials: TenantMpesaCredentials;
  phone:       string;
  amount:      number;
  reference:   string;  // Internal reference e.g. "MGR-PAYOUT-uuid"
  occasion:    string;  // Human label e.g. "MGR Payout Round 3"
}

export interface B2CResult {
  conversationId:           string;
  originatorConversationId: string;
  responseDescription:      string;
}

const MPESA_BASE_URL =
  env.MPESA_ENV === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';

// ─── Per-Tenant Token Cache ───────────────────────────────────────────────────

// Map<tenantId, { token, expiry }>
// Each SACCO independently authenticates with its own Consumer Key/Secret.
const tokenCache = new Map<string, { token: string; expiry: number }>();

// ─── Credential Resolver ──────────────────────────────────────────────────────

/**
 * Resolves M-Pesa credentials for a specific SACCO.
 *
 * Call this at the start of any STK Push or B2C operation:
 *
 *   const tenant = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });
 *   const creds  = resolveMpesaCredentials(tenant);
 *   await initiateStkPush(tenantId, { credentials: creds, ...params });
 *
 * In production: every field comes from the Tenant DB record.
 * In development: null fields fall back to .env sandbox values.
 * This means dev still works with a single sandbox account while
 * production routes each SACCO through its own Paybill.
 */
export function resolveMpesaCredentials(tenant: {
  mpesaConsumerKey?:        string | null;
  mpesaConsumerSecret?:     string | null;
  mpesaPaybill?:            string | null;
  mpesaPasskey?:            string | null;
  mpesaInitiatorName?:      string | null;
  mpesaInitiatorPassword?:  string | null;
  mpesaB2CShortcode?:       string | null;
}): TenantMpesaCredentials {
  const resolved = {
    consumerKey:       tenant.mpesaConsumerKey       ?? env.MPESA_CONSUMER_KEY,
    consumerSecret:    tenant.mpesaConsumerSecret    ?? env.MPESA_CONSUMER_SECRET,
    shortcode:         tenant.mpesaPaybill           ?? env.MPESA_SHORTCODE,
    passkey:           tenant.mpesaPasskey           ?? env.MPESA_PASSKEY,
    initiatorName:     tenant.mpesaInitiatorName     ?? env.MPESA_INITIATOR_NAME,
    initiatorPassword: tenant.mpesaInitiatorPassword ?? env.MPESA_INITIATOR_PASSWORD,
    b2cShortcode:      tenant.mpesaB2CShortcode      ?? tenant.mpesaPaybill ?? env.MPESA_SHORTCODE,
  };

  // Guard: fail fast if any field is still empty after fallback
  const missing = Object.entries(resolved)
    .filter(([, v]) => !v)
    .map(([k]) => k);

  if (missing.length > 0) {
    throw new AppError(
      `M-Pesa not fully configured for this SACCO. ` +
      `Missing: ${missing.join(', ')}. ` +
      `Set these in the SACCO Admin portal or add .env fallback values for development.`,
      503,
      'MPESA_CREDENTIALS_MISSING'
    );
  }

  return resolved as TenantMpesaCredentials;
}

// ─── OAuth2 Token ─────────────────────────────────────────────────────────────

async function getAccessToken(tenantId: string, creds: TenantMpesaCredentials): Promise<string> {
  const now    = Date.now();
  const cached = tokenCache.get(tenantId);

  if (cached && now < cached.expiry) {
    return cached.token;
  }

  const auth = Buffer.from(`${creds.consumerKey}:${creds.consumerSecret}`).toString('base64');

  try {
    const response = await axios.get<{ access_token: string; expires_in: string }>(
      `${MPESA_BASE_URL}/oauth/v1/generate?grant_type=client_credentials`,
      { headers: { Authorization: `Basic ${auth}` } }
    );

    const token  = response.data.access_token;
    // Cache the token, refreshing 5 minutes before Safaricom expires it
    const expiry = now + (parseInt(response.data.expires_in) - 300) * 1000;

    tokenCache.set(tenantId, { token, expiry });
    return token;
  } catch {
    throw new AppError(
      'Failed to authenticate with M-Pesa Daraja API. Check Consumer Key/Secret.',
      502,
      'MPESA_AUTH_ERROR'
    );
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getTimestamp(): string {
  return new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
}

function getStkPassword(shortcode: string, passkey: string, timestamp: string): string {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
}

/**
 * Encrypts initiator password with Safaricom's RSA public certificate.
 * Required for the B2C SecurityCredential field.
 * In sandbox: falls back to base64 if cert file is missing.
 */
function generateSecurityCredential(initiatorPassword: string): string {
  const certPath =
    env.MPESA_ENV === 'production'
      ? path.join(__dirname, '../../certs/mpesa_production.cer')
      : path.join(__dirname, '../../certs/mpesa_sandbox.cer');

  if (!fs.existsSync(certPath)) {
    console.warn('[MpesaService] Certificate file not found — using base64 fallback for sandbox');
    return Buffer.from(initiatorPassword).toString('base64');
  }

  const cert      = fs.readFileSync(certPath, 'utf8');
  const encrypted = crypto.publicEncrypt(
    { key: cert, padding: crypto.constants.RSA_PKCS1_PADDING },
    Buffer.from(initiatorPassword)
  );
  return encrypted.toString('base64');
}

// ─── STK Push ─────────────────────────────────────────────────────────────────

/**
 * Initiates an STK Push — sends a M-Pesa PIN prompt to the member's phone.
 * Uses the SACCO's own Paybill credentials.
 */
export async function initiateStkPush(
  tenantId: string,
  params: StkPushParams
): Promise<{ checkoutRequestId: string; responseCode: string }> {
  const { credentials: creds } = params;
  const token     = await getAccessToken(tenantId, creds);
  const timestamp = getTimestamp();
  const password  = getStkPassword(creds.shortcode, creds.passkey, timestamp);

  try {
    const response = await axios.post(
      `${MPESA_BASE_URL}/mpesa/stkpush/v1/processrequest`,
      {
        BusinessShortCode: creds.shortcode,
        Password:          password,
        Timestamp:         timestamp,
        TransactionType:   'CustomerPayBillOnline',
        Amount:            Math.floor(params.amount),
        PartyA:            params.phone,
        PartyB:            creds.shortcode,
        PhoneNumber:       params.phone,
        CallBackURL:       `${env.API_URL}/api/webhooks/mpesa/stk/callback`,
        AccountReference:  params.accountReference,
        TransactionDesc:   params.transactionDesc,
      },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    return {
      checkoutRequestId: response.data.CheckoutRequestID,
      responseCode:      response.data.ResponseCode,
    };
  } catch (error: any) {
    throw new AppError(
      error.response?.data?.errorMessage ?? 'M-Pesa STK Push failed',
      error.response?.status ?? 502,
      'MPESA_STK_ERROR'
    );
  }
}

// ─── B2C Disbursement ─────────────────────────────────────────────────────────

/**
 * Sends money from the SACCO's Paybill to a member's M-Pesa wallet.
 * Used for: MGR payouts, loan disbursements, withdrawal approvals.
 * Result is async — Safaricom calls /webhooks/mpesa/b2c/result when done.
 */
export async function sendB2CDisbursement(
  tenantId: string,
  params: B2CParams
): Promise<B2CResult> {
  const { credentials: creds } = params;
  const token              = await getAccessToken(tenantId, creds);
  const securityCredential = generateSecurityCredential(creds.initiatorPassword);

  try {
    const response = await axios.post(
      `${MPESA_BASE_URL}/mpesa/b2c/v1/paymentrequest`,
      {
        InitiatorName:      creds.initiatorName,
        SecurityCredential: securityCredential,
        CommandID:          'BusinessPayment',
        Amount:             Math.floor(params.amount),
        PartyA:             creds.b2cShortcode,  // SACCO Paybill (sender)
        PartyB:             params.phone,         // Member M-Pesa (recipient)
        Remarks:            params.occasion,
        QueueTimeOutURL:    `${env.API_URL}/api/webhooks/mpesa/b2c/timeout`,
        ResultURL:          `${env.API_URL}/api/webhooks/mpesa/b2c/result`,
        Occasion:           params.reference,
      },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    const data = response.data;

    if (data.ResponseCode !== '0') {
      throw new AppError(
        `B2C rejected: ${data.ResponseDescription}`,
        502,
        'MPESA_B2C_REJECTED'
      );
    }

    return {
      conversationId:           data.ConversationID,
      originatorConversationId: data.OriginatorConversationID,
      responseDescription:      data.ResponseDescription,
    };
  } catch (error: any) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error.response?.data?.errorMessage ?? 'M-Pesa B2C disbursement failed',
      error.response?.status ?? 502,
      'MPESA_B2C_ERROR'
    );
  }
}

// ─── B2C Result Parser ────────────────────────────────────────────────────────

/**
 * Parses the async B2C result callback from Safaricom.
 * Used in disbursement.controller.ts → handleB2CResult().
 */
export function parseB2CResult(body: any): {
  success:        boolean;
  transactionId?: string;
  reference?:     string;
  amount?:        number;
  phone?:         string;
  errorCode?:     string;
} {
  const result = body?.Result;
  if (!result) return { success: false, errorCode: 'INVALID_PAYLOAD' };

  if (result.ResultCode !== 0) {
    return { success: false, errorCode: String(result.ResultCode) };
  }

  const params: Record<string, any> = {};
  result.ResultParameters?.ResultParameter?.forEach((p: any) => {
    params[p.Key] = p.Value;
  });

  return {
    success:       true,
    transactionId: result.TransactionID,
    reference:     result.OriginatorConversationID,
    amount:        params['TransactionAmount'],
    phone:         params['ReceiverPartyPublicName']?.split(' - ')[0],
  };
}