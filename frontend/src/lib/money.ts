/**
 * Money utilities for Tujijenge
 *
 * CRITICAL: All monetary amounts from the API are Prisma Decimal — serialized as strings.
 * NEVER use native JS floats for money arithmetic.
 * ALWAYS use decimal.js for calculations.
 * ALWAYS format with en-KE locale.
 */

import Decimal from 'decimal.js';

// Configure Decimal.js for financial precision
Decimal.set({
  precision: 20,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -9,
  toExpPos: 20,
});

// ─── Parsing ──────────────────────────────────────────────────────────────────

/**
 * Parse a money value from any source (string, number, Decimal).
 * Always use this before any arithmetic.
 */
export function parseMoney(value: string | number | Decimal | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  try {
    return new Decimal(value);
  } catch {
    console.error('[Money] Failed to parse:', value);
    return new Decimal(0);
  }
}

// ─── Formatting ───────────────────────────────────────────────────────────────

const KE_FORMAT = new Intl.NumberFormat('en-KE', {
  style: 'currency',
  currency: 'KES',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const KE_FORMAT_NO_SYMBOL = new Intl.NumberFormat('en-KE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Format a money value as KES with currency symbol.
 * e.g. "KES 15,000.00"
 */
export function formatMoney(
  value: string | number | Decimal | null | undefined,
): string {
  const d = parseMoney(value);
  return KE_FORMAT.format(d.toNumber());
}

/**
 * Format a money value as a plain number (no currency symbol).
 * e.g. "15,000.00"
 */
export function formatAmount(
  value: string | number | Decimal | null | undefined,
): string {
  const d = parseMoney(value);
  return KE_FORMAT_NO_SYMBOL.format(d.toNumber());
}

/**
 * Format for compact display (e.g., KPI cards).
 * e.g., 1500000 → "KES 1.5M" | 50000 → "KES 50K"
 */
export function formatMoneyCompact(
  value: string | number | Decimal | null | undefined,
): string {
  const d = parseMoney(value);
  const n = d.toNumber();

  if (Math.abs(n) >= 1_000_000) {
    return `KES ${(n / 1_000_000).toFixed(1)}M`;
  }
  if (Math.abs(n) >= 1_000) {
    return `KES ${(n / 1_000).toFixed(1)}K`;
  }
  return formatMoney(d);
}

// ─── Arithmetic ───────────────────────────────────────────────────────────────

export function addMoney(a: string | Decimal, b: string | Decimal): Decimal {
  return parseMoney(a).plus(parseMoney(b));
}

export function subtractMoney(a: string | Decimal, b: string | Decimal): Decimal {
  return parseMoney(a).minus(parseMoney(b));
}

export function multiplyMoney(a: string | Decimal, b: string | number): Decimal {
  return parseMoney(a).times(b);
}

export function divideMoney(a: string | Decimal, b: string | number): Decimal {
  if (Number(b) === 0) return new Decimal(0);
  return parseMoney(a).dividedBy(b);
}

export function percentOf(amount: string | Decimal, percent: number): Decimal {
  return parseMoney(amount).times(percent).dividedBy(100);
}

// ─── Comparison ───────────────────────────────────────────────────────────────

export function isGreaterThan(a: string | Decimal, b: string | Decimal): boolean {
  return parseMoney(a).greaterThan(parseMoney(b));
}

export function isZero(value: string | Decimal | null | undefined): boolean {
  return parseMoney(value).isZero();
}

// ─── Loan Calculations ────────────────────────────────────────────────────────

const BADGE_MULTIPLIERS: Record<string, number> = {
  BRONZE: 1.5,
  SILVER: 2.0,
  GOLD: 2.5,
  PLATINUM: 4.0,
};

export function getMaxLoanAmount(
  walletBalance: string | Decimal,
  badge: string,
): Decimal {
  const multiplier = BADGE_MULTIPLIERS[badge] ?? 1.5;
  return parseMoney(walletBalance).times(multiplier);
}

// ─── Validation ───────────────────────────────────────────────────────────────

export function isValidAmount(value: string): boolean {
  try {
    const d = new Decimal(value);
    return d.isFinite() && d.isPositive();
  } catch {
    return false;
  }
}

// ─── String serialization ─────────────────────────────────────────────────────

/** Serialize back to API-safe string (2 decimal places) */
export function toApiString(value: Decimal): string {
  return value.toFixed(2);
}