### mStep 4: Dependency Definition
Next, we need the package.json for the backend. This defines our "Safety" stack (TypeScript, Zod) and "Speed" stack (Fastify).

## Engineering Note:
engines: We strictly pin node >= 22.0.0 to enforce the environment.
## scripts: We include standard audit/lint scripts.
type: "commonjs": While ESM is the future, Node.js backend tooling (especially ORMs and older monitoring tools) is often more stable with CommonJS in production. However, since we are using tsx for dev and tsc for build, we can support modern syntax. Given the choice, for a new 2026 project, we often go module, but to ensure maximum compatibility with the ecosystem described (Fastify/BullMQ), we will stick to the standard established in your provided docs (implied by dist/index.js output). Correction: The provided tech stack uses import syntax, so we will set "type": "module" if we want native ESM, or just compile down. Let's assume standard TypeScript compilation to CommonJS for stability unless specified otherwise. Update: The user docs show import Fastify from 'fastify', implying we are writing ES modules. I will configure the build to support this.
### Backend Dependencies & Scripts
We are creating the package.json for the backend.
Why this configuration?
Strict Engines: We enforce node >= 22.0.0 to ensure all developers use the high-performance LTS version we agreed upon.
Scripts for "High-Speed" Dev: We utilize tsx for instantaneous development execution (no waiting for compilation) and vitest for blazing-fast unit testing.
Production-Ready Deps: We include fastify for speed, bullmq for reliability, and @sentry/node for observability from day one

### Backend TypeScript Configuration
We are creating the tsconfig.json for the backend.

Why this is the "Safety" Layer: This file is the contract that enforces our "Bank-Grade" code quality. By enabling strict mode and specific flags like noImplicitAny, we ensure that the compiler catches financial calculation errors (like null + 500 = NaN) before the code ever runs. This matches the specification in your Technical Stack document.

### APPLICATION ENTRY POINT
 (src/index.ts) is the "brain" of the backend. It:
1.Initializes the Fastify server (The "Speed" Layer).
2.Configures Security Plugins (Helmet, CORS, Rate Limiting).
3.Establishes the Health Check (Crucial for Docker/Kubernetes).
4.Handles Graceful Shutdowns (To prevent data corruption during updates).

## The "High-Trust" Schema
Now we define the Schema-First architecture. This is the most critical file in the project. It dictates exactly how data is structured and relates to the tenant_id for isolation.

# Key Architectural Decisions Enforced Here:
Tenant Model: Every single high-level record links back to this.
Decimal for Money: We NEVER use Float for money. We use Decimal(15, 2) to prevent floating-point math errors (e.g., losing 0.01 KES).
Reputation System: Dedicated table for the 0-1,000 credit score logic.

File: schema.prisma Location: /tujijenge-v2/backend/prisma/schema.prisma

### The "Safety" Foundation.
## Prisma.ts
The next critical file is the Prisma Client Instance. In a "High-Speed" environment (Node.js with hot-reloading), a common mistake is creating a new connection to the database every time a file is saved. This quickly exhausts the database connection limit and crashes the app.
We will create a "Singleton" instance to prevent this. This file will be the single source of truth for all database interactions.

## Environment Security (Next) - src/lib/env.ts using Zod to validate API keys on startup.
Gemini said
This is the final step of Phase 1: The "Safety" Foundation.
We are creating src/lib/env.ts.
The "Bank-Grade" Logic: In a standard app, if you forget an API key, the app might start fine but crash 3 weeks later when a user tries to pay. In a "High-Trust" financial system, uncertainty is a vulnerability.
We use Zod to validate the environment variables the moment the application boots. If a key is missing or malformed (e.g., a weak JWT secret), the app refuses to start, preventing silent failures in production

# Phase 2: The "Trust" Wall (Authentication & Multi-Tenancy)
## The Global Error Handler
We use Zod to differentiate between "Expected Errors" (like a member having insufficient funds) and "Unexpected Errors" (like a database connection failure). All unexpected errors will be automatically sent to Sentry for proactive monitoring.
## Create the Tenant Middleware
This file extracts the tenant's identity and attaches it to the request object. If the tenant doesn't exist, it blocks the request immediately with a 404 Not Found error, preventing unauthorized probes.

## Financial Integrity & Data Processing
Atomicity First: All financial movements (deposits, wallet updates, pot increments) are wrapped in prisma.$transaction. If any single update fails, the entire operation rolls back to prevent "orphaned" digital money.

Concurrency Safety: We strictly use Prisma's atomic increment (e.g., walletBalance: { increment: amount }) rather than reading the balance and adding to it. This prevents the "Lost Update" problem if two payments hit the exact same millisecond.

Graceful Webhook Recovery: In the M-Pesa confirm controller, we return ResultCode: 0 to Safaricom even if our internal engine throws an error. This prevents Safaricom from entering a 24-hour retry loop, allowing us to handle the failure manually via logs without DDoS-ing our own server.

Idempotency Readiness: M-Pesa TransID must be treated as a unique gateway reference to ensure we never credit a member twice for the same callback.

2. Security & Multi-Tenancy (The "Trust Wall")
Strict Context: Even with Row-Level Security (RLS) active at the PostgreSQL level, we explicitly inject the tenantId into database creations (like the Transaction model) to maintain highly optimized indexes for cross-tenant reporting.

Zero-Inference Environment: The app uses Zod to validate process.env. If critical keys (Database URL, JWT Secret, API Keys) are missing or mistyped, the server is designed to crash on startup rather than fail silently in production.

Defensive Migrations: Raw SQL migrations (like our RLS implementation) use IF EXISTS to prevent the database from crashing when resetting or applying subsequent Prisma migrations.

3. Asynchronous Operations (The "Speed Layer")
Separation of Concerns: The main API thread must return an acknowledgment to Safaricom in under 2 seconds. All network-heavy tasks (SMS, WhatsApp, Email) are aggressively offloaded to BullMQ (Redis).

Exponential Backoff: If an external provider (Meta, Nodemailer) goes down, the worker does not drop the message. It retries 3 times, waiting longer between each attempt (2s, 4s, 8s) to ensure the user gets their receipt.

Failure Propagation: Inside the worker, we wrap third-party API calls in try...catch, log the exact error, and then re-throw the error. If we don't re-throw, BullMQ assumes the job succeeded and will skip the retry mechanism.

Connection Pooling: Transporter objects (Nodemailer, Africa's Talking) are instantiated outside the worker function. This prevents memory leaks and connection exhaustion.

4. External Integrations
Meta WhatsApp Cloud API: Meta is incredibly strict on data formatting. The to parameter must not include a leading + or 00 (e.g., must be exactly 2547XXXXXXXX).

The 24-Hour Rule: The current worker sends "free-form" WhatsApp text. Meta only allows this if the user has messaged the SACCO within the last 24 hours. For asynchronous receipts sent days later, the payload will need to be updated to use pre-approved Meta Templates.

Reputation Engine ("The Carrot"): Hardcoded into the transaction success flow; every successful contribution automatically grants +5 reputationScore to encourage consistent saving behavior.