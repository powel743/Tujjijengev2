// backend/src/lib/env.ts
import { z } from 'zod';

/**
 * HIGH-TRUST INFRASTRUCTURE: Environment Validation
 * Single source of truth for ALL environment variables.
 * The application CANNOT start if any required key is missing or malformed.
 */

const envSchema = z.object({

  // ── System ────────────────────────────────────────────────────────────────
  NODE_ENV:  z.enum(['development', 'production', 'test']).default('development'),
  PORT:      z.string().transform(Number).default('3000'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  // Public-facing URLs (used to build M-Pesa callback & Paystack redirect URLs)
  API_URL:      z.string().url('API_URL must be a valid URL'),       // e.g. https://api.tujijenge.app
  FRONTEND_URL: z.string().url('FRONTEND_URL must be a valid URL'),  // e.g. https://app.tujijenge.app

  // ── Database ──────────────────────────────────────────────────────────────
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid PostgreSQL connection string'),

  // ── Redis ─────────────────────────────────────────────────────────────────
  REDIS_HOST: z.string().min(1, 'REDIS_HOST is required'),
  REDIS_PORT: z.string().transform(Number).default('6379'),

  // ── Security ──────────────────────────────────────────────────────────────
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  ALLOWED_ORIGINS: z.string().transform((str) => str.split(',')),

  // ── Sentry (Error Tracking) ───────────────────────────────────────────────
  // Optional in development; required in production via the refinement below
  SENTRY_DSN: z.string().url('SENTRY_DSN must be a valid URL').optional(),

  // ── M-Pesa Daraja API ─────────────────────────────────────────────────────
  MPESA_ENV:             z.enum(['sandbox', 'production']).default('sandbox'),
  MPESA_CONSUMER_KEY:    z.string().min(1, 'MPESA_CONSUMER_KEY is required'),
  MPESA_CONSUMER_SECRET: z.string().min(1, 'MPESA_CONSUMER_SECRET is required'),
  MPESA_SHORTCODE:       z.string().min(1, 'MPESA_SHORTCODE (Paybill/Till) is required'),
  MPESA_PASSKEY:         z.string().min(1, 'MPESA_PASSKEY is required'),

  // B2C (disbursements — MGR payouts, loan releases)
  MPESA_INITIATOR_NAME:     z.string().optional(),
  MPESA_INITIATOR_PASSWORD: z.string().optional(),

  // ── Paystack (Card Payments) ──────────────────────────────────────────────
  PAYSTACK_SECRET_KEY: z.string().startsWith('sk_', 'Must be a valid Paystack secret key'),
  PAYSTACK_PUBLIC_KEY: z.string().startsWith('pk_', 'Must be a valid Paystack public key'),

  // ── Africa's Talking (SMS fallback) ──────────────────────────────────────
  AT_USERNAME: z.string().default('sandbox'),
  AT_API_KEY:  z.string().min(1, 'AT_API_KEY is required'),

  AT_SENDER_ID: z.string(),

  // ── Meta WhatsApp Cloud API ───────────────────────────────────────────────
  META_WA_ACCESS_TOKEN: z.string().min(1, 'META_WA_ACCESS_TOKEN is required'),
  META_WA_PHONE_ID:     z.string().min(1, 'META_WA_PHONE_ID is required'),
  META_WA_VERIFY_TOKEN: z.string().min(1, 'META_WA_VERIFY_TOKEN is required for webhook security'),

  // ── SMTP Email ────────────────────────────────────────────────────────────
  SMTP_HOST: z.string().min(1, 'SMTP_HOST is required'),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().min(1, 'SMTP_USER is required'),
  SMTP_PASS: z.string().min(1, 'SMTP_PASS is required'),
  SMTP_FROM: z.string().email('SMTP_FROM must be a valid email address'),

})
// ── Cross-field rules ───────────────────────────────────────────────────────
.refine(
  (data) => data.NODE_ENV !== 'production' || !!data.SENTRY_DSN,
  { message: 'SENTRY_DSN is required in production', path: ['SENTRY_DSN'] }
)
.refine(
  (data) => data.NODE_ENV !== 'production' || !!data.MPESA_INITIATOR_NAME,
  { message: 'MPESA_INITIATOR_NAME is required in production (needed for B2C disbursements)', path: ['MPESA_INITIATOR_NAME'] }
);

// ── Validate ─────────────────────────────────────────────────────────────────

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error('\n❌ CRITICAL: Invalid environment variables — server cannot start\n');
  console.error(_env.error.format());
  console.error('\nCheck your .env file against .env.example\n');
  process.exit(1);
}

export const env = _env.data;

// Derived helpers (avoids string building scattered across services)
export const MPESA_BASE_URL =
  env.MPESA_ENV === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';

export const MPESA_CALLBACK_URL = `${env.API_URL}/api/webhooks/mpesa`;