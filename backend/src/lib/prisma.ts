// backend/src/lib/prisma.ts
import { PrismaClient } from '@prisma/client';

/**
 * HIGH-TRUST INFRASTRUCTURE: Database Singleton
 * * This file guarantees that we only ever have ONE active connection pool
 * to the database, regardless of how many times the code reloads.
 * * It also configures logging based on the environment:
 * - Development: Logs queries (for debugging speed)
 * - Production: Logs only errors (for security and performance)
 */

// Add prisma to the NodeJS global type to prevent TypeScript errors
const globalForPrisma = global as unknown as { prisma: PrismaClient };

export const prisma = globalForPrisma.prisma || new PrismaClient({
  log: process.env.NODE_ENV === 'development' 
    ? ['query', 'error', 'warn'] 
    : ['error'],
});

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

/**
 * RLS (Row-Level Security) NOTE:
 * This is the RAW client (Super Admin access).
 * * For tenant-isolated queries, we will later implement an 
 * RLS-aware extension that wraps this client and sets:
 * SET app.current_tenant_id = '...'
 */