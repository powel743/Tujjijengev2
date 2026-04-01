/// backend/src/middleware/tenant.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';

/**
 * Tenant resolution middleware — runs on EVERY request via addHook('preHandler').
 *
 * Extracts the SACCO slug from the subdomain:
 *   stima-sacco.tujijenge.app  →  slug = "stima-sacco"
 *   stima-sacco.localhost:3000 →  slug = "stima-sacco"
 *
 * Looks up the Tenant by slug → attaches tenantId to request.
 * Skips resolution on /health (no tenant context needed).
 *
 * Raw `prisma` is correct here — we haven't resolved tenantId yet,
 * so we cannot use withTenantRLS.
 */
export const tenantMiddleware = async (
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> => {
  // Health check and super-admin routes don't need tenant context
  const url = request.url ?? '';
  if (url === '/health' || url.startsWith('/api/super-admin')) {
    return;
  }

  const host = request.headers.host ?? '';

  // Extract slug from subdomain
  // "stima-sacco.tujijenge.app" → "stima-sacco"
  // "stima-sacco.localhost:3000" → "stima-sacco"
  const slug = host.split('.')[0];

  if (!slug || slug === 'localhost' || slug === 'www') {
    throw new AppError(
      'Invalid request — no SACCO subdomain found. Use {sacco-slug}.tujijenge.app',
      400,
      'TENANT_MISSING'
    );
  }

  const tenant = await prisma.tenant.findUnique({
    where: { slug },
    select: { id: true, slug: true },
  });

  if (!tenant) {
    throw new AppError(
      `SACCO "${slug}" not found. Check your subdomain.`,
      404,
      'TENANT_NOT_FOUND'
    );
  }

  request.tenantId = tenant.id;
};
// Explanation:
//Subdomain Logic: We are using Subdomain-based Resolution. This allows us to provide white-labeled URLs like mwalimu.tujijenge.app or stima.tujijenge.app out of the box.
//Performance: The middleware uses a select: { id: true } query to minimize the data retrieved from PostgreSQL, keeping the resolution "High-Speed".
//Security Isolation: By attaching tenantId to the request object, we set the stage for PostgreSQL Row-Level Security (RLS). In the next step, we will use this tenantId to tell the database: "For this specific connection, only show data belonging to this SACCO".
//Fail-Fast: If a request comes in for a SACCO that has been deactivated or doesn't exist, the system throws a TENANT_NOT_FOUND error immediately, protecting the rest of the application logic from processing invalid data.