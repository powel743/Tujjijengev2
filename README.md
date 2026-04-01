# Tujijenge v2

> **Multi-tenant SaaS platform for Kenyan SACCOs and Chama groups**  
> Built for the African cooperative finance market — M-Pesa native, role-based, production-ready.

---

## Overview

Tujijenge (Swahili: *"Let us build ourselves"*) is a full-stack SaaS platform that digitalises the operations of SACCOs and informal savings groups (Chamas) in Kenya. It handles member management, loan lifecycle, contribution tracking, and mobile payments — all within a secure, isolated multi-tenant architecture.

The platform is designed from the ground up for the Kenyan market: M-Pesa STK Push for collections, per-tenant credential isolation, and a role model that mirrors how real SACCOs are structured.

---

## Features

### Core Platform
- **Multi-tenancy** — each SACCO operates in a fully isolated environment via PostgreSQL Row-Level Security (RLS), not just application-level filtering
- **M-Pesa Daraja API integration** — STK Push for member contributions and loan repayments, with per-tenant Consumer Key/Secret management
- **Loan lifecycle management** — application, approval workflow, disbursement tracking, repayment scheduling
- **Reputation & credit scoring** — member score computed from contribution consistency and repayment history
- **Automated job scheduling** — background workers for reminders, overdue detection, and notifications
- **Audit logging** — full action trail at the SACCO admin level

### Role-Based Portals (4 distinct UIs)
| Role | Capabilities |
|------|-------------|
| **Member** | Dashboard, contribute via M-Pesa, view loans, track score, manage profile |
| **Organizer** | Manage Chama groups, track payments, approve/reject loans, generate reports |
| **SACCO Admin** | Full member directory, transaction ledger, pending approvals, system config, audit log |
| **Super Admin** | Multi-SACCO directory, create new SACCOs, system health monitoring |

---

## Tech Stack

### Backend
| Layer | Technology |
|-------|-----------|
| Runtime | Node.js + TypeScript |
| Framework | Fastify |
| ORM | Prisma |
| Database | PostgreSQL (with RLS) |
| Cache / Queue | Redis (BullMQ) |
| Auth | JWT (access + refresh tokens) |
| Payments | M-Pesa Daraja API, Paystack |
| Containerisation | Docker + Docker Compose |

### Frontend
| Layer | Technology |
|-------|-----------|
| Framework | React 18 + TypeScript |
| Build tool | Vite |
| State management | Zustand |
| Server state | TanStack Query (React Query) |
| UI components | shadcn/ui |
| Styling | Tailwind CSS |

---

## Architecture Highlights

### Multi-Tenancy via Row-Level Security
Every database query is scoped to the authenticated tenant using PostgreSQL RLS policies. Tenant context is injected at the Prisma client level, meaning even a misconfigured query cannot leak cross-tenant data.

```
Request → Auth Middleware (JWT) → Tenant Middleware (set RLS context) → Controller → Prisma (RLS-scoped)
```

### Per-Tenant M-Pesa Credentials
Each SACCO configures its own Daraja API credentials (Consumer Key, Consumer Secret, Shortcode, Passkey). These are stored encrypted per tenant — no shared payment identity across organisations.

### Refresh Token Rotation
Authentication uses short-lived access tokens (15 min) with rotating refresh tokens persisted in the database, enabling session revocation and multi-device support.

---

## Project Structure

```
tujijenge-v2/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          # Full data model
│   │   ├── migrations/            # Migration history
│   │   └── seed.ts                # Dev seed data
│   └── src/
│       ├── controllers/           # Route handlers
│       ├── services/              # Business logic (loans, M-Pesa, reporting)
│       ├── middleware/            # Auth, tenant, role, error handling
│       ├── routes/                # Fastify route registration
│       ├── workers/               # Background job workers
│       ├── jobs/                  # Scheduler definitions
│       └── lib/                   # Prisma client, Redis, auth utils, logger
├── frontend/
│   └── src/
│       ├── pages/
│       │   ├── member/            # Member portal
│       │   ├── organizer/         # Organizer portal
│       │   ├── admin/             # SACCO Admin portal
│       │   └── super-admin/       # Super Admin portal
│       ├── components/
│       │   ├── auth/              # Auth guards, role routing
│       │   └── layout/            # Per-role layout shells
│       ├── store/                 # Zustand auth store
│       └── lib/                   # API client, utilities
└── docker-compose.yml             # Full stack local setup
```

---

## Getting Started

### Prerequisites
- Node.js 18+
- PostgreSQL 15+
- Redis 7+
- M-Pesa Daraja API credentials (Sandbox available at [developer.safaricom.co.ke](https://developer.safaricom.co.ke))

### Backend Setup
```bash
cd backend
npm install

# Configure environment
cp .env.example .env
# Fill in: DATABASE_URL, REDIS_URL, JWT_SECRET, etc.

# Run migrations
npx prisma migrate deploy

# Seed development data (optional)
npx prisma db seed

# Start dev server
npm run dev
```

### Frontend Setup
```bash
cd frontend
npm install

# Configure environment
cp .env.example .env
# Set VITE_API_URL to your backend URL

npm run dev
```

### Docker (Full Stack)
```bash
docker-compose up
```

---

## Environment Variables

### Backend (`.env`)
```env
DATABASE_URL=postgresql://user:password@localhost:5432/tujijenge
REDIS_URL=redis://localhost:6379
JWT_SECRET=your-secret-here
JWT_REFRESH_SECRET=your-refresh-secret-here
PORT=3000
NODE_ENV=development
```

### Frontend (`.env`)
```env
VITE_API_URL=http://localhost:3000
```

---

## Roadmap

- [ ] WhatsApp notification integration (Africa's Talking)
- [ ] Mobile app (React Native)
- [ ] Statement PDF generation
- [ ] USSD interface for feature phones
- [ ] KYC document upload flow

---

## Author

**Powell** — Full-Stack Developer  
BSc Industrial Chemistry, University of Nairobi  
Building fintech infrastructure for African cooperative markets.

[GitHub](https://github.com/powel743) · [LinkedIn](# Tujijenge v2

> **Multi-tenant SaaS platform for Kenyan SACCOs and Chama groups**  
> Built for the African cooperative finance market — M-Pesa native, role-based, production-ready.

---

## Overview

Tujijenge (Swahili: *"Let us build ourselves"*) is a full-stack SaaS platform that digitalises the operations of SACCOs and informal savings groups (Chamas) in Kenya. It handles member management, loan lifecycle, contribution tracking, and mobile payments — all within a secure, isolated multi-tenant architecture.

The platform is designed from the ground up for the Kenyan market: M-Pesa STK Push for collections, per-tenant credential isolation, and a role model that mirrors how real SACCOs are structured.

---

## Features

### Core Platform
- **Multi-tenancy** — each SACCO operates in a fully isolated environment via PostgreSQL Row-Level Security (RLS), not just application-level filtering
- **M-Pesa Daraja API integration** — STK Push for member contributions and loan repayments, with per-tenant Consumer Key/Secret management
- **Loan lifecycle management** — application, approval workflow, disbursement tracking, repayment scheduling
- **Reputation & credit scoring** — member score computed from contribution consistency and repayment history
- **Automated job scheduling** — background workers for reminders, overdue detection, and notifications
- **Audit logging** — full action trail at the SACCO admin level

### Role-Based Portals (4 distinct UIs)
| Role | Capabilities |
|------|-------------|
| **Member** | Dashboard, contribute via M-Pesa, view loans, track score, manage profile |
| **Organizer** | Manage Chama groups, track payments, approve/reject loans, generate reports |
| **SACCO Admin** | Full member directory, transaction ledger, pending approvals, system config, audit log |
| **Super Admin** | Multi-SACCO directory, create new SACCOs, system health monitoring |

---

## Tech Stack

### Backend
| Layer | Technology |
|-------|-----------|
| Runtime | Node.js + TypeScript |
| Framework | Fastify |
| ORM | Prisma |
| Database | PostgreSQL (with RLS) |
| Cache / Queue | Redis (BullMQ) |
| Auth | JWT (access + refresh tokens) |
| Payments | M-Pesa Daraja API, Paystack |
| Containerisation | Docker + Docker Compose |

### Frontend
| Layer | Technology |
|-------|-----------|
| Framework | React 18 + TypeScript |
| Build tool | Vite |
| State management | Zustand |
| Server state | TanStack Query (React Query) |
| UI components | shadcn/ui |
| Styling | Tailwind CSS |

---

## Architecture Highlights

### Multi-Tenancy via Row-Level Security
Every database query is scoped to the authenticated tenant using PostgreSQL RLS policies. Tenant context is injected at the Prisma client level, meaning even a misconfigured query cannot leak cross-tenant data.

```
Request → Auth Middleware (JWT) → Tenant Middleware (set RLS context) → Controller → Prisma (RLS-scoped)
```

### Per-Tenant M-Pesa Credentials
Each SACCO configures its own Daraja API credentials (Consumer Key, Consumer Secret, Shortcode, Passkey). These are stored encrypted per tenant — no shared payment identity across organisations.

### Refresh Token Rotation
Authentication uses short-lived access tokens (15 min) with rotating refresh tokens persisted in the database, enabling session revocation and multi-device support.

---

## Project Structure

```
tujijenge-v2/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          # Full data model
│   │   ├── migrations/            # Migration history
│   │   └── seed.ts                # Dev seed data
│   └── src/
│       ├── controllers/           # Route handlers
│       ├── services/              # Business logic (loans, M-Pesa, reporting)
│       ├── middleware/            # Auth, tenant, role, error handling
│       ├── routes/                # Fastify route registration
│       ├── workers/               # Background job workers
│       ├── jobs/                  # Scheduler definitions
│       └── lib/                   # Prisma client, Redis, auth utils, logger
├── frontend/
│   └── src/
│       ├── pages/
│       │   ├── member/            # Member portal
│       │   ├── organizer/         # Organizer portal
│       │   ├── admin/             # SACCO Admin portal
│       │   └── super-admin/       # Super Admin portal
│       ├── components/
│       │   ├── auth/              # Auth guards, role routing
│       │   └── layout/            # Per-role layout shells
│       ├── store/                 # Zustand auth store
│       └── lib/                   # API client, utilities
└── docker-compose.yml             # Full stack local setup
```

---

## Getting Started

### Prerequisites
- Node.js 18+
- PostgreSQL 15+
- Redis 7+
- M-Pesa Daraja API credentials (Sandbox available at [developer.safaricom.co.ke](https://developer.safaricom.co.ke))

### Backend Setup
```bash
cd backend
npm install

# Configure environment
cp .env.example .env
# Fill in: DATABASE_URL, REDIS_URL, JWT_SECRET, etc.

# Run migrations
npx prisma migrate deploy

# Seed development data (optional)
npx prisma db seed

# Start dev server
npm run dev
```

### Frontend Setup
```bash
cd frontend
npm install

# Configure environment
cp .env.example .env
# Set VITE_API_URL to your backend URL

npm run dev
```

### Docker (Full Stack)
```bash
docker-compose up
```

---

## Environment Variables

### Backend (`.env`)
```env
DATABASE_URL=postgresql://user:password@localhost:5432/tujijenge
REDIS_URL=redis://localhost:6379
JWT_SECRET=your-secret-here
JWT_REFRESH_SECRET=your-refresh-secret-here
PORT=3000
NODE_ENV=development
```

### Frontend (`.env`)
```env
VITE_API_URL=http://localhost:3000
```

---

## Roadmap

- [ ] WhatsApp notification integration (Africa's Talking)
- [ ] Mobile app (React Native)
- [ ] Statement PDF generation
- [ ] USSD interface for feature phones
- [ ] KYC document upload flow

---

## Author

**Powell** — Full-Stack Developer  
BSc Industrial Chemistry, University of Nairobi  
Building fintech infrastructure for African cooperative markets.

[GitHub](https://github.com/powel743) · [LinkedIn](www.linkedin.com/in/powel-odira-9332462a5) · [Upwork](https://www.upwork.com/freelancers/~01bf97e1902aee96da)

---

---

## License


