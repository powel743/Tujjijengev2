import { Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Plus,
  Activity,
} from 'lucide-react';
import { SidebarNav } from './SidebarNav';

const NAV_ITEMS = [
  { label: 'Dashboard',       href: '/super-admin/dashboard',  icon: LayoutDashboard },
  { label: 'SACCO Directory', href: '/super-admin/saccos',     icon: Building2 },
  { label: 'Create SACCO',    href: '/super-admin/saccos/new', icon: Plus },
  { label: 'System Health',   href: '/super-admin/health',     icon: Activity },
];

export default function SuperAdminLayout() {
  return (
    <div className="flex min-h-screen bg-gray-50">
      <SidebarNav
        items={NAV_ITEMS}
        portalName="Super Admin"
        portalColor="#1C1917"
      />
      <main className="flex-1 min-w-0 lg:pt-0 pt-14 overflow-x-hidden">
        <Outlet />
      </main>
    </div>
  );
}