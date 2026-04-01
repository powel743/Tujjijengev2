import { Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Clock,
  Building2,
  Search,
  Receipt,
  Shield,
  Settings2,
} from 'lucide-react';
import { SidebarNav } from './SidebarNav';

const NAV_ITEMS = [
  { label: 'Dashboard',        href: '/admin/dashboard',    icon: LayoutDashboard },
  { label: 'Pending Approvals',href: '/admin/approvals',    icon: Clock },
  { label: 'Chama Directory',  href: '/admin/chamas',       icon: Building2 },
  { label: 'Member Lookup',    href: '/admin/members',      icon: Search },
  { label: 'Transactions',     href: '/admin/transactions', icon: Receipt },
  { label: 'Audit Log',        href: '/admin/audit',        icon: Shield },
  { label: 'Configuration',    href: '/admin/config',       icon: Settings2 },
];

export default function AdminLayout() {
  return (
    <div className="flex min-h-screen bg-gray-50">
      <SidebarNav
        items={NAV_ITEMS}
        portalName="SACCO Admin"
        portalColor="#064E3B"
      />
      <main className="flex-1 min-w-0 lg:pt-0 pt-14 overflow-x-hidden">
        <Outlet />
      </main>
    </div>
  );
}