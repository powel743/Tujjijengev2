// backend/src/index.ts
import 'dotenv/config';
import { env } from './lib/env';
import Fastify, { FastifyInstance } from 'fastify';
import * as Sentry from '@sentry/node';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import cookie from '@fastify/cookie';

import { errorHandler } from './lib/errors';
import { tenantMiddleware } from './middleware/tenant';

// Routes
import { authRoutes }                                         from './routes/auth.routes';
import { mpesaRoutes }                                        from './routes/mpesa.routes';
import { groupRoutes }                                        from './routes/group.routes';
import { memberRoutes }                                       from './routes/member.routes';
import { paystackRoutes, paystackWebhookRoutes }              from './routes/paystack.routes';
import { whatsappRoutes }                                     from './routes/whatsapp.routes';
import { disbursementRoutes, cycleRoutes, mpesaB2CWebhookRoutes } from './routes/disbursement.routes';
import { adminRoutes }                                        from './routes/admin.routes';
import { organizerRoutes }                                    from './routes/organizer.routes';
import { reportingRoutes }                                    from './routes/reporting.routes';
import { mpesaPaymentRoutes }                                 from './routes/payment.routes';

// Background workers & scheduler
import './workers/notification.worker';
import { startScheduler } from './jobs/scheduler';

// ─── Sentry ───────────────────────────────────────────────────────────────────

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: env.NODE_ENV,
  tracesSampleRate: 1.0,
});

// ─── App ──────────────────────────────────────────────────────────────────────

const app: FastifyInstance = Fastify({
  logger: {
    level: env.LOG_LEVEL || 'info',
    transport: env.NODE_ENV !== 'production' ? { target: 'pino-pretty' } : undefined,
  },
  trustProxy: true,
});

// ─── Plugins & Routes ─────────────────────────────────────────────────────────

const registerPlugins = async () => {
  await app.register(helmet);

  // Cookie plugin — required for HttpOnly refresh token
  await app.register(cookie, {
    secret: env.JWT_SECRET,  // Signs cookies to prevent tampering
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      // 1. Allow requests with no origin (like mobile apps or curl)
      // 2. Allow any origin that ends with localhost:5173 (covers subdomains)
      if (!origin || /localhost:5173$/.test(origin)) {
        cb(null, true);
        return;
      }
      
      // In production, also check against your env.ALLOWED_ORIGINS
      const allowedOrigins = Array.isArray(env.ALLOWED_ORIGINS) 
        ? env.ALLOWED_ORIGINS 
        : [env.ALLOWED_ORIGINS];

      if (allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }

      cb(new Error("Not allowed by CORS"), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-tenant-id']
  });
  
  await app.register(rateLimit, {
    global: true,
    max: 100,
    timeWindow: '1 minute',
    allowList: (request) => {
      // Webhook routes bypass rate limiting
      const url = request.url ?? '';
      return url.startsWith('/api/webhooks/');
    },
  });

  // Tenant resolution on every request
  app.addHook('preHandler', tenantMiddleware);

  // ── Auth ──────────────────────────────────────────────────────────────────
  await app.register(authRoutes, { prefix: '/api/auth' });

  // ── Groups ────────────────────────────────────────────────────────────────
  await app.register(groupRoutes,  { prefix: '/api/groups' });

  // ── Members ───────────────────────────────────────────────────────────────
  await app.register(memberRoutes, { prefix: '/api/members' });

  // ── Disbursements & Cycles ────────────────────────────────────────────────
  await app.register(disbursementRoutes, { prefix: '/api/disbursements' });
  await app.register(cycleRoutes,        { prefix: '/api/cycles' });

  // ── Card Payments ─────────────────────────────────────────────────────────
  await app.register(paystackRoutes, { prefix: '/api/payments/card' });
  await app.register(mpesaPaymentRoutes,  { prefix: '/api/payments/mpesa' });

  // ── SACCO Admin Portal ────────────────────────────────────────────────────
  await app.register(adminRoutes, { prefix: '/api/admin' });

  // ── Organizer Portal ──────────────────────────────────────────────────────
  await app.register(organizerRoutes, { prefix: '/api/organizer' });

  // ── Reporting & Exports ───────────────────────────────────────────────────
  await app.register(reportingRoutes, { prefix: '/api/reports' });

  // ── Webhooks (rate-limit bypassed) ────────────────────────────────────────
  await app.register(mpesaRoutes,           { prefix: '/api/webhooks/mpesa' });
  await app.register(mpesaB2CWebhookRoutes, { prefix: '/api/webhooks/mpesa/b2c' });
  await app.register(paystackWebhookRoutes, { prefix: '/api/webhooks/paystack' });
  await app.register(whatsappRoutes,        { prefix: '/api/webhooks/whatsapp' });
};

// ─── Health Check ─────────────────────────────────────────────────────────────

app.get('/health', async () => ({
  status: 'ok',
  timestamp: new Date().toISOString(),
  uptime: process.uptime(),
  environment: env.NODE_ENV,
}));

// ─── Bootstrap ────────────────────────────────────────────────────────────────

const start = async () => {
  try {
    await registerPlugins();
    app.setErrorHandler(errorHandler);
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    await startScheduler();

    console.log(`\n🚀 Tujijenge v2.0 — BACKEND COMPLETE`);
    console.log(`🛡️  Environment: ${env.NODE_ENV} | Port: ${env.PORT}`);
    console.log(`\n📡 Route Map:`);
    console.log(`   /api/auth          — register, login, refresh, logout, me`);
    console.log(`   /api/groups        — CRUD, approve, reject, summary`);
    console.log(`   /api/members       — add, remove, transfer, score, lookup`);
    console.log(`   /api/disbursements — MGR payout, withdrawal`);
    console.log(`   /api/cycles        — current, history`);
    console.log(`   /api/payments/card — initialize, verify`);
    console.log(`   /api/admin         — dashboard, chamas, members, transactions, audit, config`);
    console.log(`   /api/organizer     — groups, tracker, manual payment, loans, member detail`);
    console.log(`   /api/reports       — transactions, members, loans, cycles (CSV + PDF)`);
    console.log(`   /api/webhooks      — mpesa (C2B + B2C), paystack, whatsapp`);
    console.log(`\n📬 Workers: notification (online) | scheduler (online)`);
    console.log(`📅 Cron: reminders 08:00 | penalties 23:00 | defaults 09:00 | report Mon 06:00 (EAT)\n`);

  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

['SIGINT', 'SIGTERM'].forEach((signal) => {
  process.on(signal, async () => {
    app.log.info(`${signal} — shutting down gracefully`);
    await app.close();
    process.exit(0);
  });
});

start();