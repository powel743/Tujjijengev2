// backend/src/lib/auth.ts
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { env } from './env';
import { prisma } from './prisma';
import { AppError } from './errors';

/**
 * STANDARD 14: Auth Service — Access + Refresh Token Flow
 *
 * Access Token:  JWT, 15 minutes, stateless
 * Refresh Token: Opaque 64-byte random token, 30 days, stored in Redis/DB
 *
 * Why 15 min access tokens:
 *   - If a JWT is intercepted, it expires quickly
 *   - Refresh token is HttpOnly cookie — not readable by JS (XSS safe)
 *   - Compromised refresh tokens can be revoked server-side (rotation)
 *
 * Token Rotation:
 *   - Every /auth/refresh call issues a NEW refresh token
 *   - Old refresh token is immediately invalidated
 *   - Reuse of an old refresh token triggers a full session revocation
 *     (detects token theft)
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export interface TokenPayload {
  userId:   string;
  tenantId: string;
  role:     string;
  phone:    string;
}

export interface TokenPair {
  accessToken:  string;
  refreshToken: string;
  expiresIn:    number;  // Access token TTL in seconds
}

// ─── Access Token ─────────────────────────────────────────────────────────────

const ACCESS_TOKEN_TTL = 15 * 60;  // 15 minutes in seconds

export const generateAccessToken = (payload: TokenPayload): string => {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: ACCESS_TOKEN_TTL });
};

export const verifyToken = (token: string): TokenPayload => {
  try {
    return jwt.verify(token, env.JWT_SECRET) as TokenPayload;
  } catch (error: any) {
    if (error.name === 'TokenExpiredError') {
      throw new AppError('Access token expired', 401, 'AUTH_EXPIRED');
    }
    throw new AppError('Invalid access token', 401, 'AUTH_INVALID');
  }
};

// ─── Refresh Token ────────────────────────────────────────────────────────────

const REFRESH_TOKEN_TTL_DAYS = 30;

/**
 * Generates a cryptographically random 64-byte refresh token.
 * Stored hashed in the database — raw token returned to client only once.
 */
export const generateRefreshToken = (): string => {
  return crypto.randomBytes(64).toString('hex');
};

const hashToken = (token: string): string => {
  return crypto.createHash('sha256').update(token).digest('hex');
};

/**
 * Persists a refresh token family in the database.
 * Uses a "family" concept — all tokens from one login share a familyId.
 * Reuse detection: if an old family token is reused, the entire family is revoked.
 */
export const saveRefreshToken = async (params: {
  userId:   string;
  tenantId: string;
  token:    string;
  familyId: string;
}): Promise<void> => {
  const { userId, tenantId, token, familyId } = params;

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + REFRESH_TOKEN_TTL_DAYS);

  await prisma.refreshToken.create({
    data: {
      userId,
      tenantId,
      tokenHash: hashToken(token),
      familyId,
      expiresAt,
      isRevoked: false,
    },
  });
};

/**
 * Validates and rotates a refresh token.
 * Returns the user payload if valid.
 * Revokes the entire family if token reuse is detected (theft signal).
 */
export const rotateRefreshToken = async (
  rawToken: string
): Promise<{ payload: TokenPayload; newRefreshToken: string; familyId: string }> => {
  const tokenHash = hashToken(rawToken);

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: { select: { id: true, tenantId: true, role: true, phone: true, isActive: true } } },
  });

  // Token not found
  if (!stored) {
    throw new AppError('Invalid refresh token', 401, 'REFRESH_INVALID');
  }

  // Token already revoked — possible reuse attack
  if (stored.isRevoked) {
    // Revoke entire family (all active sessions from this login)
    await prisma.refreshToken.updateMany({
      where: { familyId: stored.familyId, isRevoked: false },
      data:  { isRevoked: true },
    });
    throw new AppError('Refresh token reuse detected. All sessions revoked.', 401, 'REFRESH_REUSE');
  }

  // Token expired
  if (new Date() > stored.expiresAt) {
    await prisma.refreshToken.update({
      where: { tokenHash },
      data:  { isRevoked: true },
    });
    throw new AppError('Refresh token expired. Please log in again.', 401, 'REFRESH_EXPIRED');
  }

  // User deactivated
  if (!stored.user.isActive) {
    throw new AppError('Account is deactivated', 403, 'ACCOUNT_INACTIVE');
  }

  // Revoke the old token (rotation — each token is single-use)
  await prisma.refreshToken.update({
    where: { tokenHash },
    data:  { isRevoked: true },
  });

  // Issue a new refresh token in the same family
  const newRefreshToken = generateRefreshToken();
  await saveRefreshToken({
    userId:   stored.userId,
    tenantId: stored.tenantId,
    token:    newRefreshToken,
    familyId: stored.familyId,
  });

  const payload: TokenPayload = {
    userId:   stored.userId,
    tenantId: stored.tenantId,
    role:     stored.user.role,
    phone:    stored.user.phone,
  };

  return { payload, newRefreshToken, familyId: stored.familyId };
};

/**
 * Revokes all refresh tokens for a user (logout from all devices).
 */
export const revokeAllUserTokens = async (userId: string): Promise<void> => {
  await prisma.refreshToken.updateMany({
    where: { userId, isRevoked: false },
    data:  { isRevoked: true },
  });
};

/**
 * Generates a full token pair (access + refresh).
 * Used at login and after successful rotation.
 */
export const generateTokenPair = async (
  payload: TokenPayload,
  existingFamilyId?: string
): Promise<TokenPair> => {
  const accessToken  = generateAccessToken(payload);
  const refreshToken = generateRefreshToken();
  const familyId     = existingFamilyId ?? crypto.randomUUID();

  await saveRefreshToken({
    userId:   payload.userId,
    tenantId: payload.tenantId,
    token:    refreshToken,
    familyId,
  });

  return { accessToken, refreshToken, expiresIn: ACCESS_TOKEN_TTL };
};