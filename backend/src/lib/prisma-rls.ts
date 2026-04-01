// backend/src/lib/prisma-rls.ts
import { prisma } from './prisma';
import { AppError } from './errors';

/**
 * CRITICAL 2: RLS Enforcement
 *
 * Every service that reads or writes tenant data MUST use this function
 * instead of raw `prisma`. Raw `prisma` is reserved only for:
 *   - Super-admin operations (cross-tenant)
 *   - Tenant resolution in middleware (before tenantId is known)
 *   - Migrations and seeds
 *
 * How it works:
 *   1. Opens a Prisma interactive transaction
 *   2. Executes: SET LOCAL app.current_tenant_id = '<uuid>'
 *      "LOCAL" scopes the variable to THIS transaction only —
 *      it is cleared when the transaction closes, preventing pool leakage.
 *   3. Runs the caller's logic inside that transaction
 *   4. PostgreSQL RLS policy fires automatically on every query:
 *      USING (tenant_id::uuid = current_setting('app.current_tenant_id')::uuid)
 *
 * This means even if a developer forgets to filter by tenantId in a query,
 * the DATABASE silently enforces it. Zero cross-tenant leakage is possible.
 */

type RLSCallback<T> = (tx: Omit<typeof prisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>) => Promise<T>;

/**
 * Executes a callback inside a tenant-isolated database transaction.
 *
 * @param tenantId - The SACCO's UUID (from request.tenantId)
 * @param callback - Your Prisma logic, receives the transaction client
 *
 * Usage:
 *   const result = await withTenantRLS(tenantId, async (db) => {
 *     return db.group.findMany({ where: { isActive: true } });
 *   });
 */
export const withTenantRLS = async <T>(
  tenantId: string,
  callback: RLSCallback<T>
): Promise<T> => {
  if (!tenantId) {
    throw new AppError('RLS violation: tenantId is required', 500, 'RLS_MISSING_TENANT');
  }

  return prisma.$transaction(async (tx) => {
    // Activate the RLS policy for this transaction only
    await tx.$executeRawUnsafe(
      `SET LOCAL app.current_tenant_id = '${tenantId}'`
    );

    // Run the caller's queries — all automatically filtered by tenant_id
    return callback(tx as any);
  });
};

/**
 * Lightweight read-only variant for GET endpoints.
 * Uses the same RLS enforcement but signals read intent clearly.
 */
export const withTenantRLSRead = <T>(
  tenantId: string,
  callback: RLSCallback<T>
): Promise<T> => withTenantRLS(tenantId, callback);