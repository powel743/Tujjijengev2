import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LogOut, Menu, X, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import { logout as logoutApi } from '@/lib/auth.api';
import toast from 'react-hot-toast';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface SidebarNavProps {
  items: NavItem[];
  portalName: string;
  portalColor?: string;
}

export function SidebarNav({ items, portalName, portalColor }: SidebarNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, tenant, clearAuth } = useAuthStore();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await logoutApi();
    } catch {
      // Ignore — clear local state regardless
    }
    clearAuth();
    toast.success('Signed out successfully');
    navigate('/login', { replace: true });
  };

  const initials = user
    ? `${user.firstName[0]}${user.lastName[0]}`.toUpperCase()
    : '??';

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Logo / SACCO name */}
      <div className="flex items-center gap-3 px-5 py-4 border-b border-white/10">
        {tenant?.logoUrl ? (
          <img src={tenant.logoUrl} alt={tenant.name} className="h-8 w-8 rounded-lg object-contain" />
        ) : (
          <div
            className="h-8 w-8 rounded-lg flex items-center justify-center text-white font-display font-bold text-sm"
            style={{ background: 'rgba(255,255,255,0.2)' }}
          >
            {tenant?.name?.[0] ?? 'T'}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-white font-semibold text-sm truncate leading-tight">
            {tenant?.name ?? 'Tujijenge'}
          </p>
          <p className="text-white/50 text-xs">{portalName}</p>
        </div>
      </div>

      {/* Nav items */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {items.map((item) => (
          <NavLink
            key={item.href}
            to={item.href}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 group',
                isActive
                  ? 'bg-white/20 text-white'
                  : 'text-white/70 hover:bg-white/10 hover:text-white',
              )
            }
          >
            <item.icon className="h-4 w-4 flex-shrink-0" />
            <span className="flex-1">{item.label}</span>
            {item.badge !== undefined && item.badge > 0 && (
              <span className="ml-auto inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-full bg-white/20 text-white text-[10px] font-bold">
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* User section */}
      <div className="px-3 py-3 border-t border-white/10 space-y-1">
        <div className="flex items-center gap-3 px-3 py-2 rounded-lg">
          <div
            className="h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
            style={{ background: 'rgba(255,255,255,0.25)' }}
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-white text-xs font-medium truncate">
              {user?.firstName} {user?.lastName}
            </p>
            <p className="text-white/50 text-[10px] truncate">{user?.phone}</p>
          </div>
        </div>

        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-3 px-3 py-2 rounded-lg text-sm text-white/70 hover:text-white hover:bg-white/10 transition-all"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className="hidden lg:flex lg:flex-col lg:w-56 xl:w-60 flex-shrink-0 h-screen sticky top-0"
        style={{ background: portalColor ?? 'var(--primary)' }}
      >
        <SidebarContent />
      </aside>

      {/* Mobile: hamburger button */}
      <div
        className="lg:hidden fixed top-0 left-0 right-0 z-30 flex items-center justify-between px-4 py-3 shadow-sm"
        style={{ background: portalColor ?? 'var(--primary)' }}
      >
        <div className="flex items-center gap-2">
          <div
            className="h-7 w-7 rounded-lg flex items-center justify-center text-white font-display font-bold text-sm"
            style={{ background: 'rgba(255,255,255,0.2)' }}
          >
            {tenant?.name?.[0] ?? 'T'}
          </div>
          <span className="text-white font-semibold text-sm">{tenant?.name ?? 'Tujijenge'}</span>
        </div>
        <button
          onClick={() => setMobileOpen(true)}
          className="text-white/80 hover:text-white"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 z-40 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <div
            className="lg:hidden fixed inset-y-0 left-0 z-50 w-64 flex flex-col shadow-xl"
            style={{ background: portalColor ?? 'var(--primary)' }}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <span className="text-white font-display font-bold">{portalName}</span>
              <button onClick={() => setMobileOpen(false)} className="text-white/70 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              <SidebarContent />
            </div>
          </div>
        </>
      )}
    </>
  );
}