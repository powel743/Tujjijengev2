// backend/src/controllers/auth.controller.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import {
  generateTokenPair,
  rotateRefreshToken,
  revokeAllUserTokens,
  verifyToken,
} from '../lib/auth';

/**
 * STANDARD 14 (updated): Auth Controller
 * Added: /refresh, /logout, /logout-all
 *
 * Refresh token is sent as HttpOnly cookie — not accessible by JavaScript.
 * Access token is returned in JSON body — stored in memory by the frontend
 * (never localStorage/sessionStorage).
 */

// ─── Schemas ──────────────────────────────────────────────────────────────────

const registerSchema = z.object({
  firstName: z.string().min(2),
  lastName:  z.string().min(2),
  phone:     z.string().min(9).max(15),
  email:     z.string().email().optional(),
  password:  z.string().min(8, 'Password must be at least 8 characters'),
  role:      z.enum(['SACCO_ADMIN', 'ORGANIZER', 'MEMBER']).default('MEMBER'),
});

const loginSchema = z.object({
  phone:    z.string().min(9),
  password: z.string().min(1),
});

// Cookie config for refresh token
const REFRESH_COOKIE_NAME = 'tuj_refresh';
const cookieOptions = {
  httpOnly: true,                                  // Not readable by JS
  secure:   process.env.NODE_ENV === 'production', // HTTPS only in prod
  sameSite: 'strict' as const,
  path:     '/api/auth',                           // Cookie only sent to auth routes
  maxAge:   30 * 24 * 60 * 60,                    // 30 days in seconds
};

// ─── Register ─────────────────────────────────────────────────────────────────

export const register = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const data = registerSchema.parse(request.body);

  // Check phone uniqueness within tenant
  const existing = await prisma.user.findUnique({
    where: { tenantId_phone: { tenantId, phone: data.phone } },
  });
  if (existing) {
    throw new AppError('Phone number already registered for this SACCO', 409, 'PHONE_TAKEN');
  }

  const passwordHash = await bcrypt.hash(data.password, 12);

  const user = await prisma.user.create({
    data: {
      tenantId,
      firstName: data.firstName,
      lastName:  data.lastName,
      phone:     data.phone,
      email:     data.email,
      passwordHash,
      role:      data.role,
    },
    select: { id: true, firstName: true, lastName: true, phone: true, role: true, createdAt: true },
  });

  // Issue token pair immediately on registration
  const tokens = await generateTokenPair({
    userId: user.id, tenantId, role: user.role, phone: user.phone,
  });

  reply
    .setCookie(REFRESH_COOKIE_NAME, tokens.refreshToken, cookieOptions)
    .status(201)
    .send({
      status: 'success',
      data: {
        user,
        accessToken: tokens.accessToken,
        expiresIn:   tokens.expiresIn,
      },
    });
};

// ─── Login ────────────────────────────────────────────────────────────────────

export const login = async (request: FastifyRequest, reply: FastifyReply) => {
  const tenantId = request.tenantId!;
  const { phone, password } = loginSchema.parse(request.body);

  const user = await prisma.user.findUnique({
    where: { tenantId_phone: { tenantId, phone } },
  });

  if (!user || !user.passwordHash) {
    throw new AppError('Invalid phone number or password', 401, 'INVALID_CREDENTIALS');
  }
  if (!user.isActive) {
    throw new AppError('Account is deactivated. Contact your SACCO admin.', 403, 'ACCOUNT_INACTIVE');
  }

  const isValid = await bcrypt.compare(password, user.passwordHash);
  if (!isValid) {
    throw new AppError('Invalid phone number or password', 401, 'INVALID_CREDENTIALS');
  }

  const tokens = await generateTokenPair({
    userId: user.id, tenantId, role: user.role, phone: user.phone,
  });

  reply
    .setCookie(REFRESH_COOKIE_NAME, tokens.refreshToken, cookieOptions)
    .send({
      status: 'success',
      data: {
        user: {
          id: user.id, firstName: user.firstName, lastName: user.lastName,
          phone: user.phone, role: user.role,
        },
        accessToken: tokens.accessToken,
        expiresIn:   tokens.expiresIn,
      },
    });
};

// ─── Refresh ──────────────────────────────────────────────────────────────────

export const refresh = async (request: FastifyRequest, reply: FastifyReply) => {
  const rawToken = (request.cookies as any)?.[REFRESH_COOKIE_NAME];

  if (!rawToken) {
    throw new AppError('No refresh token provided', 401, 'REFRESH_MISSING');
  }

  const { payload, newRefreshToken } = await rotateRefreshToken(rawToken);
  const accessToken = (await generateTokenPair(payload)).accessToken;

  // Overwrite the cookie with the new refresh token
  reply
    .setCookie(REFRESH_COOKIE_NAME, newRefreshToken, cookieOptions)
    .send({
      status: 'success',
      data: { accessToken, expiresIn: 15 * 60 },
    });
};

// ─── Logout (current device) ──────────────────────────────────────────────────

export const logout = async (request: FastifyRequest, reply: FastifyReply) => {
  const rawToken = (request.cookies as any)?.[REFRESH_COOKIE_NAME];

  if (rawToken) {
    // Revoke this specific token (best effort — ignore errors)
    try {
      await rotateRefreshToken(rawToken);
    } catch { /* already revoked or invalid — that's fine */ }
  }

  reply
    .clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' })
    .send({ status: 'success', message: 'Logged out.' });
};

// ─── Logout All Devices ───────────────────────────────────────────────────────

export const logoutAll = async (request: FastifyRequest, reply: FastifyReply) => {
  const authHeader = request.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    throw new AppError('Access token required', 401, 'AUTH_MISSING');
  }

  const token   = authHeader.slice(7);
  const payload = verifyToken(token);

  await revokeAllUserTokens(payload.userId);

  reply
    .clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' })
    .send({ status: 'success', message: 'Logged out from all devices.' });
};

// ─── Get Current User ─────────────────────────────────────────────────────────

export const me = async (request: FastifyRequest, reply: FastifyReply) => {
  const userId = request.user!.userId;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true, firstName: true, lastName: true,
      phone: true, email: true, role: true, createdAt: true,
      memberships: {
        include: { group: { select: { id: true, name: true, type: true } } },
      },
    },
  });

  if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');

  return reply.send({ status: 'success', data: { user } });
};