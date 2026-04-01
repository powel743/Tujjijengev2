import { Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Wallet,
  Users2,
  Landmark,
  Star,
  Clock,
  User,
} from 'lucide-react';
import { SidebarNav } from './SidebarNav';

const NAV_ITEMS = [
  { label: 'Dashboard',     href: '/member/dashboard',    icon: LayoutDashboard },
  { label: 'Make Payment',  href: '/member/pay',          icon: Wallet },
  { label: 'My Chamas',     href: '/member/chamas',       icon: Users2 },
  { label: 'Loans',         href: '/member/loans',        icon: Landmark },
  { label: 'Score Card',    href: '/member/score',        icon: Star },
  { label: 'Transactions',  href: '/member/transactions', icon: Clock },
  { label: 'Profile',       href: '/member/profile',      icon: User },
];

export default function MemberLayout() {
  return (
    <div className="flex min-h-screen bg-gray-50">
      <SidebarNav items={NAV_ITEMS} portalName="Member Portal" />
      {/* Main content — offset for mobile top bar */}
      <main className="flex-1 min-w-0 lg:pt-0 pt-14 overflow-x-hidden">
        <Outlet />
      </main>
    </div>
  );
}