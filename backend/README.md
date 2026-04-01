# Tujijenge v2.0 — Backend API

> Multi-tenant SaaS platform for Kenyan SACCOs to manage chamas (savings groups).
> Built with Node.js, Fastify, PostgreSQL, Redis, M-Pesa, Paystack, and WhatsApp.

---

## Table of Contents

- [Project Structure](#project-structure)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Database](#database)
- [Architecture](#architecture)
- [API Reference](#api-reference)
- [Authentication](#authentication)
- [Payment Flows](#payment-flows)
- [WhatsApp Bot](#whatsapp-bot)
- [Scheduled Jobs](#scheduled-jobs)
- [File Map](#file-map)

---

## Project Structure

```
backend/
├── prisma/
│   ├── schema.prisma              # All DB models
│   └── migrations/
│       ├── enable_rls/            # PostgreSQL Row-Level Security
│       └── add_refresh_tokens/    # Refresh token table
├── certs/
│   ├── mpesa_sandbox.cer          # Safaricom sandbox public key (B2C)
│   └── mpesa_production.cer       # Safaricom production public key (B2C)
└── src/
    ├── index.ts                   # Server entry point — registers all routes & workers
    ├── controllers/               # Route handlers (thin — delegate to services)
    │   ├── admin.controller.ts    # SACCO admin dashboard, config, audit logs
    │   ├── auth.controller.ts     # Login, register, refresh, logout
    │   ├── disbursement.controller.ts  # MGR payouts, withdrawals, B2C webhooks
    │   ├── group.controller.ts    # Chama CRUD, approve, reject, summary
    │   ├── member.controller.ts   # Add, remove, transfer, score, lookup
    │   ├── mpesa.controller.ts    # M-Pesa C2B + STK callbacks
    │   ├── organizer.controller.ts # Payment tracker, manual payments, loans
    │   ├── paystack.controller.ts # Card payment initialize + webhook
    │   ├── reporting.controller.ts # CSV and HTML report exports
    │   └── whatsapp.controller.ts # Bot verification + incoming message handler
    ├── services/                  # Business logic (fat — all core logic lives here)
    │   ├── loan.service.ts        # Full loan lifecycle (request → approve → repay → default)
    │   ├── mpesa.service.ts       # Daraja API: STK Push + B2C disbursement
    │   ├── paystack.service.ts    # Paystack: initialize, verify, webhook signature
    │   ├── reporting.service.ts   # CSV/HTML report generation
    │   ├── reputation.service.ts  # FICO-style 0–1,000 scoring engine
    │   └── transaction.service.ts # Atomic deposit/disbursement with RLS
    ├── routes/                    # Route registration (method + path + guards)
    │   ├── admin.routes.ts
    │   ├── auth.routes.ts
    │   ├── disbursement.routes.ts
    │   ├── group.routes.ts
    │   ├── member.routes.ts
    │   ├── mpesa.routes.ts
    │   ├── organizer.routes.ts
    │   ├── paystack.routes.ts
    │   ├── reporting.routes.ts
    │   └── whatsapp.routes.ts
    ├── middleware/
    │   ├── auth.ts                # JWT Bearer token guard
    │   ├── role.ts                # RBAC role authorization factory
    │   └── tenant.ts              # Subdomain → tenantId resolution
    ├── lib/
    │   ├── auth.ts                # JWT sign/verify + refresh token rotation
    │   ├── env.ts                 # Zod-validated environment schema
    │   ├── errors.ts              # AppError class + global error handler
    │   ├── logger.ts              # Pino structured logger
    │   ├── prisma.ts              # Prisma singleton client
    │   ├── prisma-rls.ts          # withTenantRLS() — RLS enforcement wrapper
    │   ├── queue.ts               # BullMQ producer + job helpers
    │   └── redis.ts               # Redis connection singleton
    ├── workers/
    │   └── notification.worker.ts # BullMQ consumer: WhatsApp → SMS fallback
    └── jobs/
        └── scheduler.ts           # Cron jobs: reminders, penalties, defaults, reports
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 + TypeScript |
| HTTP Framework | Fastify 4 |
| Database | PostgreSQL 16 + Prisma ORM |
| Queue | Redis + BullMQ |
| Money-in | M-Pesa Daraja API (STK Push + C2B Paybill) |
| Money-out | M-Pesa Daraja API (B2C) |
| Card Payments | Paystack |
| Notifications | Meta WhatsApp Cloud API + Africa's Talking (SMS fallback) |
| Auth | JWT (15 min) + HttpOnly refresh tokens (30 days) |
| Validation | Zod |
| Error Tracking | Sentry |
| Logging | Pino |

---

## Getting Started

### Prerequisites

- Node.js 20+
- PostgreSQL 16
- Redis 7+
- M-Pesa Daraja account (sandbox: [developer.safaricom.co.ke](https://developer.safaricom.co.ke))
- Paystack account
- Meta WhatsApp Business API access

### Install

```bash
cd backend
npm install
```

### Setup environment

```bash
cp .env.example .env
# Fill in all required values — see Environment Variables section
```

### Setup database

```bash
# Run all migrations (creates tables + enables RLS)
npx prisma migrate deploy

# Generate Prisma client
npx prisma generate
```

### Run development server

```bash
npm run dev
# Server starts on http://localhost:3000
# Logs: pino-pretty formatted
# Hot reload: ts-node-dev
```

### Run production

```bash
npm run build
npm start
```

---

## Environment Variables

All variables are validated at startup via Zod. The server will not start if any required variable is missing.

```env
# ── Server ────────────────────────────────────────────────
NODE_ENV=development
PORT=3000
LOG_LEVEL=info
ALLOWED_ORIGINS=http://localhost:5173,https://yourdomain.app

# ── Database ──────────────────────────────────────────────
DATABASE_URL=postgresql://user:password@localhost:5432/tujijenge

# ── Redis ─────────────────────────────────────────────────
REDIS_HOST=127.0.0.1
REDIS_PORT=6379

# ── JWT ───────────────────────────────────────────────────
JWT_SECRET=your-secret-min-32-chars

# ── URLs (used in webhook callbacks) ─────────────────────
API_URL=https://api.tujijenge.app
FRONTEND_URL=https://app.tujijenge.app

# ── M-Pesa Daraja ─────────────────────────────────────────
MPESA_ENV=sandbox                          # sandbox | production
MPESA_CONSUMER_KEY=your-consumer-key
MPESA_CONSUMER_SECRET=your-consumer-secret
MPESA_SHORTCODE=174379
MPESA_PASSKEY=your-passkey
MPESA_INITIATOR_NAME=testapi               # Required for B2C disbursements
MPESA_INITIATOR_PASSWORD=Safaricom999!#!  # Required for B2C disbursements

# ── Paystack ──────────────────────────────────────────────
PAYSTACK_SECRET_KEY=sk_test_...
PAYSTACK_PUBLIC_KEY=pk_test_...

# ── WhatsApp (Meta Cloud API) ─────────────────────────────
META_WA_ACCESS_TOKEN=your-access-token
META_WA_PHONE_ID=your-phone-number-id
META_WA_VERIFY_TOKEN=your-webhook-verify-token

# ── Africa's Talking (SMS fallback) ───────────────────────
AT_API_KEY=your-africastalking-key
AT_USERNAME=sandbox

# ── Email (SMTP) ──────────────────────────────────────────
SMTP_HOST=sandbox.smtp.mailtrap.io
SMTP_PORT=587
SMTP_USER=your-smtp-user
SMTP_PASS=your-smtp-password
EMAIL_FROM=noreply@tujijenge.app

# ── Monitoring ────────────────────────────────────────────
SENTRY_DSN=https://...@sentry.io/...      # Required in production
```

---

## Database

### Models

| Model | Description |
|---|---|
| `Tenant` | One row per SACCO. Holds white-label config, Paybill, branding. |
| `User` | A person. Belongs to one tenant. Can have multiple memberships. |
| `Group` | A chama. Type: MGR \| WELFARE \| CUSTOM. Must be approved before going live. |
| `Member` | Join table between User and Group. Holds wallet balance + reputation score. |
| `Transaction` | Every money movement: CONTRIBUTION, LOAN_PAYMENT, MGR_PAYOUT, WITHDRAWAL, LOAN. |
| `PaymentCycle` | One cycle per period. Tracks pot amount. Closes on MGR payout. |
| `Loan` | Loan lifecycle: principal, interest, repaid amount, due date, default flag. |
| `ReputationLog` | Audit trail of every score change (+5, -20, etc.) with reason. |
| `AuditLog` | Immutable record of every admin/organizer action. KDPA compliance. |
| `RefreshToken` | Stored hashed. Supports family-based theft detection and rotation. |

### Row-Level Security (RLS)

Every tenant table has a PostgreSQL RLS policy:

```sql
USING (tenant_id::uuid = current_setting('app.current_tenant_id')::uuid)
```

This is activated via `withTenantRLS()` in `lib/prisma-rls.ts`:

```typescript
// Every service uses this — never raw prisma for tenant data
const result = await withTenantRLS(tenantId, async (db) => {
  return db.group.findMany({ where: { isActive: true } });
});
```

Even if a bug in application code forgets to filter by `tenantId`, the database enforces it. Cross-tenant data leakage is impossible.

### Running migrations

```bash
# Development
npx prisma migrate dev --name your_migration_name

# Production
npx prisma migrate deploy
```

---

## Architecture

### Multi-Tenancy

Every SACCO operates on its own subdomain:

```
stima-sacco.tujijenge.app   →   slug = "stima-sacco"   →   Tenant.id = uuid
```

The `tenantMiddleware` runs on every request, extracts the slug from the `Host` header, looks up the Tenant, and attaches `tenantId` to the request. All downstream queries are scoped to that tenant.

### Security Layers

```
Request
  │
  ├─ 1. tenantMiddleware   → resolves tenantId from subdomain
  ├─ 2. authGuard          → validates JWT, cross-checks tenantId
  ├─ 3. authorize()        → RBAC role check
  └─ 4. PostgreSQL RLS     → database enforces tenant isolation
```

### Role Hierarchy

```
SUPER_ADMIN     Tujijenge staff — full platform access
    └── SACCO_ADMIN   SACCO staff — all chamas in their SACCO
            └── ORGANIZER     Chama leader — their own chamas
                    └── MEMBER        End user — their own data
```

`SUPER_ADMIN` bypasses all role checks automatically in `middleware/role.ts`.

---

## API Reference

### Base URL

```
https://{sacco-slug}.tujijenge.app/api
```

### Response Envelope

All endpoints return:

```json
// Success
{ "status": "success", "data": { ... }, "message": "Optional" }

// Error
{ "status": "error", "code": "ERROR_CODE", "message": "Human readable" }
```

### Authentication

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/auth/register` | None | Register user. Returns token pair. |
| POST | `/auth/login` | None | Login with phone + password. |
| POST | `/auth/refresh` | Cookie | Silently refresh access token. |
| POST | `/auth/logout` | Bearer | Revoke current session. |
| POST | `/auth/logout-all` | Bearer | Revoke all sessions. |
| GET | `/auth/me` | Bearer | Current user + memberships. |

### Groups

| Method | Endpoint | Role | Description |
|---|---|---|---|
| POST | `/groups` | ORGANIZER+ | Create chama (pending approval) |
| GET | `/groups` | Any | List all chamas |
| GET | `/groups/:id` | Any | Chama detail + members + active cycle |
| GET | `/groups/:id/summary` | Any | KPIs: pot progress, payment breakdown |
| PATCH | `/groups/approve` | SACCO_ADMIN+ | Approve pending chama |
| PATCH | `/groups/reject` | SACCO_ADMIN+ | Reject pending chama |

### Members

| Method | Endpoint | Role | Description |
|---|---|---|---|
| GET | `/members/lookup?phone=254...` | SACCO_ADMIN+ | Cross-chama lookup (KDPA audit-logged) |
| POST | `/members` | ORGANIZER+ | Add user to chama |
| DELETE | `/members` | ORGANIZER+ | Remove member. Calculates net payout. |
| POST | `/members/transfer` | ORGANIZER+ | Transfer between chamas |
| GET | `/members/:id` | Any | Member profile |
| GET | `/members/:id/score` | Any | Full FICO score breakdown |

### Disbursements & Cycles

| Method | Endpoint | Role | Description |
|---|---|---|---|
| POST | `/disbursements/mgr` | ORGANIZER+ | Pay MGR pot. Closes cycle, opens next. |
| POST | `/disbursements/withdrawal` | ORGANIZER+ | Approve withdrawal. Sends B2C. |
| GET | `/cycles/:groupId/current` | Any | Active cycle with % complete |
| GET | `/cycles/:groupId/history` | Any | All past cycles |

### Card Payments

| Method | Endpoint | Role | Description |
|---|---|---|---|
| POST | `/payments/card/initialize` | Any | Get Paystack authorizationUrl |
| GET | `/payments/card/verify/:ref` | Any | Verify after redirect. Credits wallet. |

### SACCO Admin

| Method | Endpoint | Role | Description |
|---|---|---|---|
| GET | `/admin/dashboard` | SACCO_ADMIN+ | KPIs, volume trend, top groups |
| GET | `/admin/chamas` | SACCO_ADMIN+ | Directory. Filter: ?status=, ?type=, ?search= |
| GET | `/admin/members` | SACCO_ADMIN+ | All members. Filter: ?search=, ?groupId=, ?page= |
| GET | `/admin/transactions` | SACCO_ADMIN+ | Ledger. Filter: ?startDate=, ?endDate=, ?type= |
| GET | `/admin/audit-logs` | SACCO_ADMIN+ | Immutable audit trail |
| GET | `/admin/pending-approvals` | SACCO_ADMIN+ | Chamas awaiting review |
| PATCH | `/admin/config` | SACCO_ADMIN+ | Update branding, Paybill, Paystack key |

### Organizer

| Method | Endpoint | Role | Description |
|---|---|---|---|
| GET | `/organizer/groups` | ORGANIZER+ | My chamas with live cycle data |
| GET | `/organizer/groups/:id/tracker` | ORGANIZER+ | Who paid vs who hasn't this cycle |
| POST | `/organizer/payments/manual` | ORGANIZER+ | Record cash payment |
| GET | `/organizer/loans` | ORGANIZER+ | Pending loan requests with eligibility |
| POST | `/organizer/loans/:id/approve` | ORGANIZER+ | Approve → immediate M-Pesa B2C |
| POST | `/organizer/loans/:id/reject` | ORGANIZER+ | Reject → member notified on WhatsApp |
| GET | `/organizer/members/:id` | ORGANIZER+ | Full profile + 12-month history |

### Reports

| Method | Endpoint | Role | Description |
|---|---|---|---|
| GET | `/reports/transactions/csv` | ORGANIZER+ | Transaction CSV (date-range filterable) |
| GET | `/reports/transactions/pdf` | ORGANIZER+ | Print-ready HTML report |
| GET | `/reports/members/:groupId/csv` | ORGANIZER+ | Per-member contribution breakdown |
| GET | `/reports/loans/csv` | ORGANIZER+ | Loan register (all statuses) |
| GET | `/reports/cycles/:groupId/csv` | ORGANIZER+ | Cycle history with pot amounts |

### Webhooks (External Only — Never Call From Frontend)

| Method | Endpoint | Caller | Description |
|---|---|---|---|
| POST | `/webhooks/mpesa/c2b/validate` | Safaricom | Accept/reject incoming Paybill payment |
| POST | `/webhooks/mpesa/c2b/confirm` | Safaricom | Credit member wallet |
| POST | `/webhooks/mpesa/stk/callback` | Safaricom | STK Push result |
| POST | `/webhooks/mpesa/b2c/result` | Safaricom | Async B2C disbursement result |
| POST | `/webhooks/mpesa/b2c/timeout` | Safaricom | B2C timeout alert |
| POST | `/webhooks/paystack` | Paystack | Card payment confirmation |
| GET | `/webhooks/whatsapp` | Meta | Webhook verification handshake |
| POST | `/webhooks/whatsapp` | Meta | Incoming WhatsApp messages |

---

## Authentication

### Token Strategy

| Token | TTL | Storage | Transport |
|---|---|---|---|
| Access Token (JWT) | 15 minutes | Memory (Zustand/Redux) | `Authorization: Bearer {token}` |
| Refresh Token | 30 days | HttpOnly cookie | Automatic (browser) |

**Never store the access token in localStorage.** Use in-memory state only.

### Token Rotation

Every call to `POST /auth/refresh`:
1. Validates the refresh token from the HttpOnly cookie
2. Revokes the old token immediately (single-use)
3. Issues a new refresh token in the same family
4. Returns a new access token in the response body

**Theft detection:** If an already-revoked token is presented, the entire login family is revoked — all sessions on all devices are logged out. This signals that a refresh token was stolen and replayed.

### Frontend Axios Setup

```typescript
// Set this up once — handles silent token refresh automatically
axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (
      error.response?.status === 401 &&
      error.response?.data?.code === 'AUTH_EXPIRED' &&
      !original._retry
    ) {
      original._retry = true;
      const { data } = await axios.post('/api/auth/refresh'); // uses cookie
      const newToken = data.data.accessToken;
      authStore.setToken(newToken);
      original.headers.Authorization = `Bearer ${newToken}`;
      return axios(original); // retry original request
    }
    return Promise.reject(error);
  }
);

// Required for refresh cookie to be sent
axios.defaults.withCredentials = true;
```

---

## Payment Flows

### M-Pesa STK Push (App-initiated)

```
Frontend → POST /payments/mpesa/stk
         → Daraja API sends PIN prompt to member's phone
         → Member enters M-Pesa PIN
         → Safaricom → POST /webhooks/mpesa/stk/callback
         → TransactionService.recordDeposit() [atomic]
         → WhatsApp confirmation to member
```

### M-Pesa Paybill (Member pays from M-Pesa menu)

```
Member dials *334# → Lipa na M-Pesa → PayBill
         → Enters SACCO Paybill + memberNumber as account
         → Safaricom → POST /webhooks/mpesa/c2b/validate [accept/reject]
         → Safaricom → POST /webhooks/mpesa/c2b/confirm
         → TransactionService.recordDeposit() [atomic]
         → WhatsApp confirmation to member
         (No frontend involvement)
```

### Paystack Card Payment

```
Frontend → POST /payments/card/initialize
         → Returns { authorizationUrl, feeKes, totalKes }
         → Frontend redirects member to authorizationUrl
         → Member pays on Paystack hosted page
         → Paystack redirects to FRONTEND_URL/payment/callback?reference=TUJ-XXX
         → Frontend → GET /payments/card/verify/:reference
         → Backend verifies with Paystack → credits wallet → returns new balance
```

### M-Pesa B2C Disbursement (SACCO pays member)

```
Organizer approves MGR payout / loan / withdrawal
         → MpesaService.sendB2CDisbursement()
         → Returns conversationId
         → Safaricom processes async
         → Safaricom → POST /webhooks/mpesa/b2c/result
         → TransactionService.recordDisbursement() [atomic]
         → WhatsApp alert to member
```

### Idempotency

All payment endpoints are idempotent. Every gateway reference is stored on the `Transaction` record. If Safaricom or Paystack retries a webhook with the same reference, the system detects the duplicate and returns `409 DUPLICATE_TRANSACTION` without double-crediting.

---

## Reputation Scoring

Scores range from 0 to 1,000. Calculated across 5 dimensions:

| Dimension | Weight | Measured By |
|---|---|---|
| On-time digital payments | 40% | MPESA/Card vs expected cycles |
| Loan history | 30% | Defaults (-200), clean repayment (+10/+15) |
| Manual/cash payments | 10% | Organizer-recorded payments |
| Membership duration | 10% | 1 point per week active |
| Meeting participation | 10% | Attendance logs |

### Badge Tiers & Loan Limits

| Badge | Score | Loan Multiplier |
|---|---|---|
| 🥉 BRONZE | 0 – 249 | 1.5× wallet balance |
| 🥈 SILVER | 250 – 499 | 2.0× wallet balance |
| 🥇 GOLD | 500 – 749 | 2.5× wallet balance |
| 💎 PLATINUM | 750 – 1,000 | 4.0× wallet balance |

### Score Events

| Event | Delta |
|---|---|
| On-time digital payment | +5 |
| On-time cash payment | +2 |
| Late payment | −20 |
| Missed cycle | −50 |
| Loan installment paid on time | +10 |
| Loan fully repaid | +15 |
| Loan default | −200 |
| 90-day streak bonus | +100 |

---

## WhatsApp Bot

Incoming messages are handled by `controllers/whatsapp.controller.ts`.

| Command | Response |
|---|---|
| `BALANCE` | Wallet balance, loan balance, next payment due date |
| `SCORE` | Full FICO score card with badge, breakdown, and tips |
| `HELP` | All available commands |
| `STOP` | Opt out of non-critical notifications |
| `START` | Opt back in |
| Free text | Detected for loan/withdrawal keywords → forwarded to organizer |

**Loan detection example:**
> "I need a loan of KES 20,000 for school fees"

The bot extracts the amount with regex and sends a structured loan request notification to the group organizer.

**Fallback chain:** WhatsApp → SMS (Africa's Talking) → BullMQ retry (5 attempts, exponential backoff)

---

## Scheduled Jobs

All jobs run via BullMQ. Registered on server boot in `jobs/scheduler.ts`.

| Job | Schedule (EAT) | What It Does |
|---|---|---|
| `payment-reminders` | Daily 08:00 | WhatsApp reminders at 3 days and 1 day before cycle due date |
| `late-penalties` | Daily 23:00 | Applies −20 reputation to members who missed the deadline |
| `loan-default-check` | Daily 09:00 | Marks loans past `dueDate` as defaulted. Applies −200 reputation. |
| `weekly-report` | Monday 06:00 | Emails SACCO admins with 7-day volume, new members, active chamas |

Jobs are idempotent — safe to re-run if they crash mid-execution.

---

## File Map

### Quick reference — where to find things

| Task | File |
|---|---|
| Add a new API endpoint | `routes/` → `controllers/` → `services/` |
| Change money logic | `services/transaction.service.ts` |
| Change reputation scoring | `services/reputation.service.ts` |
| Change loan rules | `services/loan.service.ts` |
| Change notification content | `workers/notification.worker.ts` |
| Change cron schedules | `jobs/scheduler.ts` |
| Add environment variable | `lib/env.ts` (Zod schema) + `.env` |
| Add a new role | `middleware/role.ts` + `prisma/schema.prisma` UserRole enum |
| Add a DB model | `prisma/schema.prisma` → `npx prisma migrate dev` |
| Change M-Pesa integration | `services/mpesa.service.ts` |
| Change Paystack integration | `services/paystack.service.ts` |
| Change WhatsApp bot commands | `controllers/whatsapp.controller.ts` |
| Change report format | `services/reporting.service.ts` |

---

## Key Conventions

**Money:** All amounts are stored as `Decimal(15,2)` in PostgreSQL and returned as strings by Prisma. Never use native JS floats for money arithmetic. Use `Decimal` from `@prisma/client/runtime/library` in services, and `decimal.js` on the frontend.

**RLS:** Never use raw `prisma` in services. Always use `withTenantRLS(tenantId, async (db) => { ... })`. Raw `prisma` is only for middleware (tenant resolution before tenantId is known) and super-admin cross-tenant queries.

**Error handling:** Throw `AppError` anywhere. The global handler in `lib/errors.ts` catches it and returns the correct HTTP status + error code.

**Post-commit side effects:** Reputation updates and notification queue jobs are always fire-and-forget after the DB transaction commits. They are wrapped in `.catch()` so a notification failure never fails a payment response.

**Idempotency:** Every payment endpoint checks `gatewayReference` uniqueness before writing. Duplicate webhooks from Safaricom/Paystack are safely ignored with `409 DUPLICATE_TRANSACTION`.