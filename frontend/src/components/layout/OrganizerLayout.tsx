import { Outlet } from 'react-router-dom';
import {
  LayoutGrid,
  CheckSquare,
  PlusCircle,
  Landmark,
  BarChart2,
} from 'lucide-react';
import { SidebarNav } from './SidebarNav';

const NAV_ITEMS = [
  { label: 'My Groups',       href: '/organizer/groups',    icon: LayoutGrid },
  { label: 'Payment Tracker', href: '/organizer/groups',    icon: CheckSquare },
  { label: 'Create Chama',    href: '/organizer/groups/new',icon: PlusCircle },
  { label: 'Loan Requests',   href: '/organizer/loans',     icon: Landmark },
  { label: 'Reports',         href: '/organizer/reports',   icon: BarChart2 },
];

export default function OrganizerLayout() {
  return (
    <div className="flex min-h-screen bg-gray-50">
      <SidebarNav
        items={NAV_ITEMS}
        portalName="Organizer Portal"
        portalColor="#1E3A5F"
      />
      <main className="flex-1 min-w-0 lg:pt-0 pt-14 overflow-x-hidden">
        <Outlet />
      </main>
    </div>
  );
}