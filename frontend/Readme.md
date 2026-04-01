# Tujijenge v2.0 — Frontend

White-label B2B SaaS platform for Kenyan SACCOs to manage chamas (savings groups).

## Stack

| Layer | Technology |
|---|---|
| Framework | React 18 + Vite |
| Routing | React Router v6 |
| Data fetching | TanStack Query v5 |
| State | Zustand (token in memory — never localStorage) |
| HTTP | axios with token refresh interceptor |
| UI | shadcn/ui + Tailwind CSS |
| Money | decimal.js (never native JS floats) |
| Dates | date-fns with en-KE locale |
| Charts | Recharts |
| Toasts | react-hot-toast |

## Architecture

### Multi-tenancy
Each SACCO runs on its own subdomain: `{slug}.tujijenge.app`. The frontend derives the API base URL from the current hostname. All backend data is tenant-isolated via PostgreSQL RLS.

### Authentication
- **Access token**: 15 min lifetime · stored in Zustand memory only (XSS-safe)
- **Refresh token**: 30 day lifetime · HttpOnly cookie (JS-inaccessible)
- On 401 `AUTH_EXPIRED`: axios interceptor silently refreshes and retries
- On 401 `REFRESH_REUSE`: token theft detected · all sessions revoked · redirect to login

### Portals (4 roles)
| Role | Portal | Path |
|---|---|---|
| MEMBER | Member Portal | `/member/*` |
| ORGANIZER | Organizer Portal | `/organizer/*` |
| SACCO_ADMIN | SACCO Admin Portal | `/admin/*` |
| SUPER_ADMIN | Super Admin Portal | `/super-admin/*` (admin.tujijenge.app) |

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env.local
# Edit VITE_SACCO_SLUG and VITE_API_BASE_URL

# 3. Start development server
npm run dev
```

The dev server proxies `/api` requests to `localhost:3000` (configured in `vite.config.ts`).

## Key Files

```
src/
├── lib/
│   ├── api.ts          ← Axios instance + refresh interceptor (read this first)
│   ├── money.ts        ← decimal.js utilities (formatMoney, parseMoney, etc.)
│   └── dates.ts        ← date-fns with en-KE locale
├── store/
│   └── authStore.ts    ← Zustand auth store (token in memory)
├── components/
│   ├── auth/
│   │   ├── RoleGuard.tsx       ← Route protection per role
│   │   └── AuthInitializer.tsx ← Silent refresh on page load
│   └── layout/
│       ├── MemberLayout.tsx
│       ├── OrganizerLayout.tsx
│       ├── AdminLayout.tsx
│       └── SuperAdminLayout.tsx
├── pages/
│   ├── auth/Login.tsx
│   ├── auth/Register.tsx
│   └── member/Dashboard.tsx    ← Most complete page — reference this
└── types/index.ts      ← All TypeScript types derived from backend schema
```

## Money Handling (CRITICAL)

**Never use native JS floats for money.** All amounts from the API are Prisma Decimal serialized as strings (e.g., `"15000.50"`).

```typescript
import { parseMoney, formatMoney, addMoney } from '@/lib/money';

// Always parse first
const balance = parseMoney(member.walletBalance); // → Decimal
const fee = parseMoney("50.00");                   // → Decimal
const total = addMoney(balance, fee);              // → Decimal

// Format for display
formatMoney(total);        // → "KES 15,050.00"
formatMoneyCompact(total); // → "KES 15K"
```

## Polling (No WebSockets)

```typescript
// Poll every 5s during STK Push waiting
const { data } = useQuery({
  queryKey: ['member', id],
  queryFn: () => apiGet(`/members/${id}`),
  refetchInterval: isPendingPayment ? 5_000 : 30_000,
});
```

## Build

```bash
npm run build          # Production build to dist/
npm run type-check     # TypeScript check without emit
```

## M-Pesa Credentials Error

If the API returns `MPESA_CREDENTIALS_MISSING` (503), it means the SACCO admin hasn't configured their Daraja credentials yet. Show the user a clear message and direct the admin to `/admin/config`.

---

*Tujijenge v2.0 · Per-tenant M-Pesa · RLS-enforced multi-tenancy · Rotating auth tokens*