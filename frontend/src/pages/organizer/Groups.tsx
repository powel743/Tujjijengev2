import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Plus, Building2, Users, Calendar, TrendingUp,
  Clock, ChevronRight, AlertCircle,
} from 'lucide-react';
import { apiGet } from '@/lib/api';
import { formatMoney, parseMoney } from '@/lib/money';
import { formatDate, isOverdue, daysUntil } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { GroupType, GroupStatus } from '@/types';

interface OrganizerGroup {
  id: string;
  name: string;
  type: GroupType;
  status: GroupStatus;
  description?: string;
  contributionAmount: string;
  cycleDuration: number;
  memberCount: number;
  createdAt: string;
  cycle?: {
    dueDate: string;
    potAmount: string;
    expectedAmount: string;
    paidCount: number;
    totalMembers: number;
  };
}

const TYPE_CFG: Record<GroupType, { label: string; cls: string; bg: string }> = {
  MGR:     { label: 'Merry-Go-Round', cls: 'text-purple-700 bg-purple-50 border-purple-200', bg: '#7C3AED' },
  WELFARE: { label: 'Welfare',        cls: 'text-blue-700   bg-blue-50   border-blue-200',   bg: '#2563EB' },
  CUSTOM:  { label: 'Custom',         cls: 'text-gray-700   bg-gray-50   border-gray-200',   bg: '#6B7280' },
};

function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

function CycleProgress({ paid, total, pct }: { paid: number; total: number; pct: number }) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="text-gray-500">{paid}/{total} paid</span>
        <span className="font-semibold text-gray-700">{pct.toFixed(0)}%</span>
      </div>
      <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${pct}%`, background: pct === 100 ? '#10B981' : 'var(--primary)' }}
        />
      </div>
    </div>
  );
}

function GroupCard({ group, onClick }: { group: OrganizerGroup; onClick: () => void }) {
  const tc = TYPE_CFG[group.type];
  const isPending = group.status === 'PENDING';
  const cycle = group.cycle;
  const pct = cycle && parseMoney(cycle.expectedAmount).gt(0)
    ? parseMoney(cycle.potAmount).div(parseMoney(cycle.expectedAmount)).mul(100).toNumber()
    : 0;
  const due = cycle ? daysUntil(cycle.dueDate) : null;
  const overdue = cycle ? isOverdue(cycle.dueDate) : false;

  return (
    <div
      onClick={!isPending ? onClick : undefined}
      className={cn(
        'bg-white rounded-xl border shadow-sm overflow-hidden transition-all',
        isPending
          ? 'border-amber-200 cursor-default'
          : 'border-gray-100 card-hover cursor-pointer',
      )}
    >
      {/* Type colour strip */}
      <div className="h-1 w-full" style={{ background: tc.bg }} />

      {/* Pending banner */}
      {isPending && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 border-b border-amber-100">
          <AlertCircle className="h-3.5 w-3.5 text-amber-500 flex-shrink-0" />
          <p className="text-xs font-medium text-amber-700">Awaiting SACCO Admin approval</p>
        </div>
      )}

      <div className="p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ background: `${tc.bg}18` }}>
              <Building2 className="h-5 w-5" style={{ color: tc.bg }} />
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-gray-900 truncate">{group.name}</h3>
              <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full border', tc.cls)}>
                {tc.label}
              </span>
            </div>
          </div>
          {!isPending && <ChevronRight className="h-4 w-4 text-gray-300 flex-shrink-0 mt-1" />}
        </div>

        {/* Stats row */}
        <div className="flex items-center gap-4 text-xs text-gray-500 mb-3">
          <span className="flex items-center gap-1.5">
            <Users className="h-3 w-3" />{group.memberCount} members
          </span>
          <span className="flex items-center gap-1.5">
            <Calendar className="h-3 w-3" />{group.cycleDuration}d cycle
          </span>
          <span className="flex items-center gap-1.5">
            <TrendingUp className="h-3 w-3" />{formatMoney(group.contributionAmount)}
          </span>
        </div>

        {/* Cycle info */}
        {cycle && !isPending ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-500">Pot collected</span>
              <span className="font-amount font-semibold text-gray-800">
                {formatMoney(cycle.potAmount)}
                <span className="text-gray-400 font-normal"> / {formatMoney(cycle.expectedAmount)}</span>
              </span>
            </div>
            <CycleProgress paid={cycle.paidCount} total={cycle.totalMembers} pct={pct} />
            <div className={cn('flex items-center gap-1.5 text-xs', overdue ? 'text-red-600' : 'text-gray-400')}>
              <Clock className="h-3 w-3" />
              {overdue
                ? 'Overdue'
                : due !== null && due <= 3
                ? `Due in ${due} day${due !== 1 ? 's' : ''}`
                : `Due ${formatDate(cycle.dueDate)}`}
            </div>
          </div>
        ) : !isPending ? (
          <p className="text-xs text-gray-400 italic">No active cycle</p>
        ) : (
          <p className="text-xs text-gray-400">Created {formatDate(group.createdAt)}</p>
        )}
      </div>
    </div>
  );
}

export default function OrganizerGroupsPage() {
  const navigate = useNavigate();

  const { data: groups = [], isLoading } = useQuery<OrganizerGroup[]>({
    queryKey: ['organizer-groups'],
    queryFn: () => apiGet('/organizer/groups'),
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const active  = groups.filter((g) => g.status === 'ACTIVE');
  const pending = groups.filter((g) => g.status === 'PENDING');

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header flex items-center justify-between">
        <div>
          <h1 className="page-title">My Groups</h1>
          <p className="page-subtitle">
            {isLoading ? 'Loading…' : `${active.length} active · ${pending.length} pending`}
          </p>
        </div>
        <button
          onClick={() => navigate('/organizer/groups/new')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90 shadow-sm"
          style={{ background: 'var(--primary)' }}
        >
          <Plus className="h-4 w-4" />
          Create Chama
        </button>
      </div>

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1,2,3].map(i => <Sk key={i} className="h-56" />)}
        </div>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mb-4">
            <Building2 className="h-8 w-8 text-gray-300" />
          </div>
          <h3 className="font-semibold text-gray-700 mb-1">No chamas yet</h3>
          <p className="text-sm text-gray-400 mb-4">Create your first chama to get started</p>
          <button
            onClick={() => navigate('/organizer/groups/new')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90"
            style={{ background: 'var(--primary)' }}
          >
            <Plus className="h-4 w-4" />Create Chama
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {active.length > 0 && (
            <div>
              {pending.length > 0 && (
                <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Active</h2>
              )}
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {active.map(g => (
                  <GroupCard key={g.id} group={g}
                    onClick={() => navigate(`/organizer/groups/${g.id}/tracker`)} />
                ))}
              </div>
            </div>
          )}
          {pending.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
                Pending approval ({pending.length})
              </h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {pending.map(g => (
                  <GroupCard key={g.id} group={g} onClick={() => {}} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}