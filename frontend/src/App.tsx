import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthInitializer } from '@/components/auth/AuthInitializer';
import {
  MemberGuard,
  OrganizerGuard,
  AdminGuard,
  SuperAdminGuard,
} from '@/components/auth/RoleGuard';

// ─── Lazy imports — code-split by portal ─────────────────────────────────────

// Auth
const LoginPage = lazy(() => import('@/pages/auth/Login'));
const RegisterPage = lazy(() => import('@/pages/auth/Register'));
const UnauthorizedPage = lazy(() => import('@/pages/auth/Unauthorized'));

// Member Portal
const MemberLayout = lazy(() => import('@/components/layout/MemberLayout'));
const MemberDashboard = lazy(() => import('@/pages/member/Dashboard'));
const MemberPay = lazy(() => import('@/pages/member/Pay'));
const MemberChamas = lazy(() => import('@/pages/member/Chamas'));
const MemberLoans = lazy(() => import('@/pages/member/Loans'));
const MemberScore = lazy(() => import('@/pages/member/Score'));
const MemberTransactions = lazy(() => import('@/pages/member/Transactions'));
const MemberProfile = lazy(() => import('@/pages/member/Profile'));
const PaymentCallback = lazy(() => import('@/pages/member/PaymentCallback'));

// Organizer Portal
const OrganizerLayout = lazy(() => import('@/components/layout/OrganizerLayout'));
const OrganizerGroups = lazy(() => import('@/pages/organizer/Groups'));
const PaymentTracker = lazy(() => import('@/pages/organizer/PaymentTracker'));
const CreateChama = lazy(() => import('@/pages/organizer/CreateChama'));
const OrganizerLoans = lazy(() => import('@/pages/organizer/Loans'));
const MemberDetail = lazy(() => import('@/pages/organizer/MemberDetail'));
const OrganizerReports = lazy(() => import('@/pages/organizer/Reports'));

// SACCO Admin Portal
const AdminLayout = lazy(() => import('@/components/layout/AdminLayout'));
const AdminDashboard = lazy(() => import('@/pages/admin/Dashboard'));
const PendingApprovals = lazy(() => import('@/pages/admin/PendingApprovals'));
const ChamaDirectory = lazy(() => import('@/pages/admin/ChamaDirectory'));
const MemberLookup = lazy(() => import('@/pages/admin/MemberLookup'));
const TransactionLedger = lazy(() => import('@/pages/admin/TransactionLedger'));
const AuditLog = lazy(() => import('@/pages/admin/AuditLog'));
const AdminConfig = lazy(() => import('@/pages/admin/Config'));

// Super Admin Portal
const SuperAdminLayout = lazy(() => import('@/components/layout/SuperAdminLayout'));
const SuperAdminDashboard = lazy(() => import('@/pages/super-admin/Dashboard'));
const SaccoDirectory = lazy(() => import('@/pages/super-admin/SaccoDirectory'));
const CreateSacco = lazy(() => import('@/pages/super-admin/CreateSacco'));
const SystemHealth = lazy(() => import('@/pages/super-admin/SystemHealth'));

// ─── Loading Fallback ─────────────────────────────────────────────────────────

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
    </div>
  );
}

// ─── App ──────────────────────────────────────────────────────────────────────

export default function App() {
  return (
    <AuthInitializer>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* ── Public ──────────────────────────────────────────────────── */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          {/* ── Payment Callback (Paystack redirect) — any auth ──────── */}
          <Route
            path="/payment/callback"
            element={
              <MemberGuard>
                <PaymentCallback />
              </MemberGuard>
            }
          />

          {/* ── Member Portal ────────────────────────────────────────── */}
          <Route
            path="/member"
            element={
              <MemberGuard>
                <MemberLayout />
              </MemberGuard>
            }
          >
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<MemberDashboard />} />
            <Route path="pay" element={<MemberPay />} />
            <Route path="chamas" element={<MemberChamas />} />
            <Route path="loans" element={<MemberLoans />} />
            <Route path="score" element={<MemberScore />} />
            <Route path="transactions" element={<MemberTransactions />} />
            <Route path="profile" element={<MemberProfile />} />
          </Route>

          {/* ── Organizer Portal ─────────────────────────────────────── */}
          <Route
            path="/organizer"
            element={
              <OrganizerGuard>
                <OrganizerLayout />
              </OrganizerGuard>
            }
          >
            <Route index element={<Navigate to="groups" replace />} />
            <Route path="groups" element={<OrganizerGroups />} />
            <Route path="groups/new" element={<CreateChama />} />
            <Route path="groups/:id/tracker" element={<PaymentTracker />} />
            <Route path="loans" element={<OrganizerLoans />} />
            <Route path="members/:id" element={<MemberDetail />} />
            <Route path="reports" element={<OrganizerReports />} />
          </Route>

          {/* ── SACCO Admin Portal ───────────────────────────────────── */}
          <Route
            path="/admin"
            element={
              <AdminGuard>
                <AdminLayout />
              </AdminGuard>
            }
          >
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="approvals" element={<PendingApprovals />} />
            <Route path="chamas" element={<ChamaDirectory />} />
            <Route path="members" element={<MemberLookup />} />
            <Route path="transactions" element={<TransactionLedger />} />
            <Route path="audit" element={<AuditLog />} />
            <Route path="config" element={<AdminConfig />} />
          </Route>

          {/* ── Super Admin Portal ──────────────────────────────────── */}
          <Route
            path="/super-admin"
            element={
              <SuperAdminGuard>
                <SuperAdminLayout />
              </SuperAdminGuard>
            }
          >
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<SuperAdminDashboard />} />
            <Route path="saccos" element={<SaccoDirectory />} />
            <Route path="saccos/new" element={<CreateSacco />} />
            <Route path="health" element={<SystemHealth />} />
          </Route>

          {/* ── Root redirect ────────────────────────────────────────── */}
          <Route path="/" element={<Navigate to="/login" replace />} />

          {/* ── 404 ─────────────────────────────────────────────────── */}
          <Route
            path="*"
            element={
              <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-center">
                  <p className="text-6xl font-display font-bold text-gray-200">404</p>
                  <p className="mt-2 text-gray-500 text-sm">Page not found</p>
                </div>
              </div>
            }
          />
        </Routes>
      </Suspense>
    </AuthInitializer>
  );
}