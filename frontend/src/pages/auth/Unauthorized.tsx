import { useNavigate } from 'react-router-dom';
import { ShieldX, ArrowLeft } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';

const ROLE_REDIRECTS: Record<string, string> = {
  MEMBER: '/member/dashboard',
  ORGANIZER: '/organizer/groups',
  SACCO_ADMIN: '/admin/dashboard',
  SUPER_ADMIN: '/super-admin/dashboard',
};

export default function UnauthorizedPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const home = user ? ROLE_REDIRECTS[user.role] : '/login';

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="text-center max-w-sm">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-red-50 border border-red-100 mb-5">
          <ShieldX className="h-8 w-8 text-red-500" />
        </div>
        <h1 className="font-display text-2xl font-bold text-gray-900 mb-2">
          Access denied
        </h1>
        <p className="text-gray-500 text-sm leading-relaxed mb-6">
          You don't have permission to view this page.
          {user && (
            <>
              {' '}Your role is <strong className="text-gray-700">{user.role}</strong>.
            </>
          )}
        </p>
        <button
          onClick={() => navigate(home)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90"
          style={{ background: 'var(--primary)' }}
        >
          <ArrowLeft className="h-4 w-4" />
          Go to my dashboard
        </button>
      </div>
    </div>
  );
}