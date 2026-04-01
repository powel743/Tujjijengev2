import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import type { UserRole } from '@/types';
import { Loader2 } from 'lucide-react';

interface RoleGuardProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
  redirectTo?: string;
}

/**
 * Wraps portal sections with role-based access control.
 *
 * - Not authenticated → /login
 * - Wrong role → /unauthorized
 * - SUPER_ADMIN always passes (can access any portal)
 * - Loading state shows spinner (waiting for refresh attempt on page load)
 */
export function RoleGuard({ allowedRoles, children, redirectTo }: RoleGuardProps) {
  const { user, isAuthenticated, isLoading } = useAuthStore();
  const location = useLocation();

  // Still attempting the initial silent refresh — show nothing yet
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin" style={{ color: 'var(--primary)' }} />
          <p className="text-sm text-gray-500 font-sans">Loading Tujijenge...</p>
        </div>
      </div>
    );
  }

  // Not logged in — preserve intended URL for post-login redirect
  if (!isAuthenticated || !user) {
    return (
      <Navigate
        to="/login"
        state={{ from: location.pathname }}
        replace
      />
    );
  }

  // SUPER_ADMIN bypasses all role checks
  if (user.role === 'SUPER_ADMIN') {
    return <>{children}</>;
  }

  // Check if user's role is in the allowed list
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={redirectTo ?? '/unauthorized'} replace />;
  }

  return <>{children}</>;
}

// ─── Convenience wrappers for each portal ────────────────────────────────────

export function MemberGuard({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard allowedRoles={['MEMBER', 'ORGANIZER', 'SACCO_ADMIN', 'SUPER_ADMIN']}>
      {children}
    </RoleGuard>
  );
}

export function OrganizerGuard({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard allowedRoles={['ORGANIZER', 'SACCO_ADMIN', 'SUPER_ADMIN']}>
      {children}
    </RoleGuard>
  );
}

export function AdminGuard({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard allowedRoles={['SACCO_ADMIN', 'SUPER_ADMIN']}>
      {children}
    </RoleGuard>
  );
}

export function SuperAdminGuard({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard allowedRoles={['SUPER_ADMIN']}>
      {children}
    </RoleGuard>
  );
}