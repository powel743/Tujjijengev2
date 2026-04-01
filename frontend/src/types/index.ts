// ─── User & Auth ────────────────────────────────────────────────────────────

export type UserRole = 'MEMBER' | 'ORGANIZER' | 'SACCO_ADMIN' | 'SUPER_ADMIN';

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;                // 254XXXXXXXXX format
  email?: string | null;
  role: UserRole;
  tenantId: string;
  createdAt: string;
  notificationsEnabled?: boolean;
}

export interface AuthTokens {
  accessToken: string;
  // refreshToken is HttpOnly cookie — never in JS
}

export interface LoginRequest {
  phone: string;
  password: string;
}

export interface RegisterRequest {
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
  password: string;
}

// ─── Tenant / SACCO ─────────────────────────────────────────────────────────

export interface TenantConfig {
  id: string;
  name: string;
  slug: string;
  primaryColor: string;
  secondaryColor: string;
  logoUrl?: string | null;
  whatsappNumber?: string | null;
  // M-Pesa fields (sensitive — shown as *** in UI for non-super-admin)
  mpesaPaybill?: string | null;
  mpesaConsumerKey?: string | null;
  mpesaConsumerSecret?: string | null;    // masked
  mpesaPasskey?: string | null;           // masked
  mpesaInitiatorName?: string | null;
  mpesaInitiatorPassword?: string | null; // masked
  mpesaB2CShortcode?: string | null;
  // Paystack
  paystackPublicKey?: string | null;
  paystackSecretKey?: string | null;      // masked
}

// ─── Reputation ─────────────────────────────────────────────────────────────

export type ReputationBadge = 'BRONZE' | 'SILVER' | 'GOLD' | 'PLATINUM';

export interface ReputationScore {
  score: number;              // 0–1000
  badge: ReputationBadge;
  /**
   * NOTE: The API returns this field as "dimensions" not "breakdown".
   * Field name corrected here from earlier version to match
   * GET /api/members/:id/score response shape.
   */
  dimensions: {
    onTimePayments: number;
    loanHistory: number;
    cashPayments: number;
    membershipDuration: number;
    participation: number;
  };
  loanMultiplier: number;     // 1.5 | 2.0 | 2.5 | 4.0
  maxLoanAmount: string;      // KES string — use decimal.js
  recentEvents?: ReputationLogEntry[];
  whatsappCardText?: string;
}

export interface ReputationLogEntry {
  id: string;
  date: string;
  reason: string;
  delta: number;              // positive or negative
  scoreAfter: number;
}

// ─── Chama (Group) ──────────────────────────────────────────────────────────

export type GroupType = 'MGR' | 'WELFARE' | 'CUSTOM';
export type GroupStatus = 'ACTIVE' | 'PENDING' | 'SUSPENDED';

export interface Group {
  id: string;
  name: string;
  type: GroupType;
  status: GroupStatus;
  description?: string;
  contributionAmount: string;   // KES string
  cycleDuration: number;        // days
  memberCount: number;
  createdAt: string;
  organizerId: string;
  organizer?: { firstName: string; lastName: string; phone: string };
}

export interface GroupSummary {
  id: string;
  name: string;
  type: GroupType;
  potAmount: string;
  expectedPot: string;
  paidCount: number;
  totalMembers: number;
  percentagePaid: number;
  cycleCloseDate: string;
}

// ─── Member ─────────────────────────────────────────────────────────────────

export interface Member {
  id: string;
  groupId: string;
  userId: string;
  memberNumber: string;         // ACC-001 — M-Pesa BillRefNumber
  joinedAt: string;
  walletBalance: string;        // KES string — parse with decimal.js
  reputationScore: number;
  user: {
    firstName: string;
    lastName: string;
    phone: string;
    email?: string | null;
  };
  group: {
    name: string;
    type: GroupType;
  };
  loans?: Loan[];
}

// ─── Cycle ──────────────────────────────────────────────────────────────────

export type CyclePaymentStatus = 'PAID' | 'UNPAID' | 'PARTIAL';

export interface CurrentCycle {
  id: string;
  groupId: string;
  cycleNumber: number;
  startDate: string;
  dueDate: string;
  potAmount: string;            // KES accumulated so far
  expectedAmount: string;       // KES if all paid
  paidCount: number;
  totalMembers: number;
  myStatus: CyclePaymentStatus;
  myAmountPaid: string;
}

export interface CycleTrackerRow {
  memberId: string;
  memberNumber: string;
  userId: string;
  name: string;
  phone: string;
  status: CyclePaymentStatus;
  amountPaid: string;
  paymentMethod?: 'MPESA' | 'CARD' | 'CASH' | null;
  mpesaReference?: string | null;
  paidAt?: string | null;
}

// ─── Tracker (Organizer) ─────────────────────────────────────────────────────

export interface TrackerCycle {
  id: string;
  number: number;
  startDate: string;
  dueDate: string;
  potAmount: string;
  expectedAmount: string;
}

export interface TrackerMember {
  id: string;
  memberNumber: string;
  user: { firstName: string; phone: string };
  status: 'PAID' | 'UNPAID';
  amount: string | null;
  paymentMethod: 'MPESA' | 'CARD' | 'CASH' | null;
  mpesaReference: string | null;
  paidAt: string | null;
}

export interface TrackerResponse {
  cycle: TrackerCycle;
  members: TrackerMember[];
  summary: { paid: number; unpaid: number; completionPercent: number };
}

// ─── Transactions ────────────────────────────────────────────────────────────

export type TransactionType = 'CONTRIBUTION' | 'LOAN' | 'PAYOUT' | 'WITHDRAWAL' | 'PENALTY';
export type PaymentMethod = 'MPESA' | 'CARD' | 'CASH';
export type TransactionStatus = 'SUCCESS' | 'PENDING' | 'FAILED' | 'REVERSED';

export interface Transaction {
  id: string;
  date: string;
  type: TransactionType;
  amount: string;               // KES string
  fee?: string | null;
  paymentMethod: PaymentMethod;
  reference?: string | null;    // M-Pesa ref or TUJ-XXXXX
  status: TransactionStatus;
  groupName?: string | null;
  memberId: string;
  memberName?: string | null;
}

// ─── Loans ──────────────────────────────────────────────────────────────────

export type LoanStatus = 'PENDING' | 'ACTIVE' | 'PAID' | 'DEFAULTED' | 'REJECTED';

export interface Loan {
  id: string;
  groupId: string;
  memberId: string;
  principal: string;            // KES string
  interest: string;             // KES string
  totalDue: string;
  amountRepaid: string;
  outstandingBalance: string;
  dueDate: string;
  status: LoanStatus;
  description?: string | null;
  requestedAt: string;
  approvedAt?: string | null;
  // Populated for organizer view
  member?: {
    memberNumber: string;
    walletBalance: string;
    reputationScore: number;
    user: { firstName: string; lastName: string; phone: string };
  };
  groupName?: string;
}

// ─── Payments ────────────────────────────────────────────────────────────────

export interface StkPushRequest {
  amount: string;
  phone: string;                // 254XXXXXXXXX
  groupId: string;
}

export interface StkPushResponse {
  checkoutRequestId: string;
  message: string;
}

export interface CardInitializeRequest {
  amount: string;
  groupId: string;
  email: string;
}

export interface CardInitializeResponse {
  authorizationUrl: string;
  reference: string;
  feeKes: string;
  totalKes: string;
}

// ─── API Wrapper ─────────────────────────────────────────────────────────────

export interface ApiSuccess<T> {
  status: 'success';
  data: T;
  message?: string;
}

export interface ApiError {
  status: 'error';
  code: string;
  message: string;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

// ─── Admin Dashboard ─────────────────────────────────────────────────────────

export interface AdminDashboard {
  totalMembers: number;
  activeChamas: number;
  monthlyVolume: string;        // KES string
  loanDefaultRate: number;      // percentage 0–100
  volumeTrend: { date: string; amount: string }[];
  paymentMethodBreakdown: { method: PaymentMethod; percentage: number; count: number }[];
  topGroups: { id: string; name: string; memberCount: number; volume: string }[];
  recentTransactions: Transaction[];
  activeLoanCount: number;
  defaultedLoanCount: number;
  volumeTrendPercent?: number;  // % change vs previous 30 days
}

// ─── Pending Approvals ───────────────────────────────────────────────────────

export interface PendingChama {
  id: string;
  name: string;
  type: GroupType;
  description?: string;
  contributionAmount: string;
  cycleDuration: number;
  createdAt: string;
  organizer: {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
  };
}

// ─── Audit Log ───────────────────────────────────────────────────────────────

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  details: Record<string, unknown>;
}

// ─── Pagination ──────────────────────────────────────────────────────────────

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// ─── Super Admin ─────────────────────────────────────────────────────────────

export interface TenantRow {
  id: string;
  name: string;
  slug: string;
  primaryColor: string;
  logoUrl?: string | null;
  memberCount: number;
  monthlyVolume: string;        // KES string
  mpesaConfigured: boolean;     // true if all 7 Daraja fields present
  paystackConfigured: boolean;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
  lastActive?: string | null;
}

export interface PlatformStats {
  totalSaccos: number;
  totalMembers: number;
  platformMrr: string;          // KES string
  totalVolumeThisMonth: string; // KES string
  saccoGrowth: { month: string; count: number }[];
  memberGrowth: { month: string; count: number }[];
  volumeGrowth: { month: string; amount: string }[];
  saccosByVolume: { id: string; name: string; slug: string; volume: string; memberCount: number }[];
  platformDefaultRate: number;  // percentage
  mpesaConfiguredCount: number;
  mpesaMissingCount: number;
}

export interface SystemHealth {
  queues: {
    name: string;
    pending: number;
    active: number;
    failed: number;
  }[];
  failedWebhooks: {
    id: string;
    source: 'MPESA' | 'PAYSTACK';
    endpoint: string;
    errorMessage: string;
    failedAt: string;
    tenantName: string;
  }[];
  dbStatus: 'ok' | 'degraded' | 'down';
  redisStatus: 'ok' | 'degraded' | 'down';
  schedulerJobs: {
    name: string;
    schedule: string;
    lastRun?: string | null;
    nextRun?: string | null;
    lastStatus: 'ok' | 'failed' | 'pending';
  }[];
}

export interface CreateSaccoPayload {
  // Step 1 — Identity
  name: string;
  slug: string;
  primaryColor: string;
  secondaryColor: string;
  logoUrl?: string;
  // Step 2 — M-Pesa
  mpesaPaybill: string;
  mpesaConsumerKey: string;
  mpesaConsumerSecret: string;
  mpesaPasskey: string;
  mpesaInitiatorName: string;
  mpesaInitiatorPassword: string;
  mpesaB2CShortcode: string;
  // Step 3 — Paystack + Admin user
  paystackPublicKey: string;
  paystackSecretKey: string;
  adminFirstName: string;
  adminLastName: string;
  adminEmail: string;
  adminPhone: string;
  adminPassword: string;
}

// ─── Organizer Member Detail ─────────────────────────────────────────────────

export interface OrganizerMemberDetail {
  id: string;
  memberNumber: string;
  walletBalance: string;
  reputationScore: number;
  reputationBadge: ReputationBadge;
  joinedAt: string;
  user: {
    firstName: string;
    lastName: string;
    phone: string;
    email?: string | null;
  };
  group: {
    id: string;
    name: string;
    type: GroupType;
    contributionAmount: string;
  };
  paymentHistory: {
    month: string;       // e.g. "2024-01"
    status: 'PAID' | 'UNPAID' | 'PARTIAL';
    amount: string;
    paidAt?: string | null;
    paymentMethod?: PaymentMethod | null;
  }[];
  loans: Loan[];
  reputationLog: ReputationLogEntry[];
  paymentRate: number;    // percentage 0–100
}

// ─── Auth store helpers ──────────────────────────────────────────────────────

export interface AuthState {
  user: User | null;
  accessToken: string | null;
  tenant: TenantConfig | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}