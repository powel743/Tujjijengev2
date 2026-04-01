import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Users, Calendar, ChevronRight, TrendingUp, Wallet } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { formatMoney } from '@/lib/money';
import { formatDueDate, isOverdue } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Member, CurrentCycle, Group } from '@/types';

const TYPE_LABELS: Record<string, { label: string; color: string }> = {
  MGR:     { label: 'Merry-Go-Round', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  WELFARE: { label: 'Welfare',         color: 'bg-purple-50 text-purple-700 border-purple-200' },
  CUSTOM:  { label: 'Custom',          color: 'bg-gray-100 text-gray-600 border-gray-200' },
};

function ChamaCard({ membership }: { membership: { groupId: string; group: Group; member?: Member } }) {
  const navigate = useNavigate();
  const { groupId, group } = membership;

  const { data: cycle } = useQuery<CurrentCycle>({
    queryKey: ['cycle', groupId],
    queryFn: () => apiGet(`/cycles/${groupId}/current`),
    staleTime: 30_000,
  });

  const { data: groupDetail } = useQuery<Group>({
    queryKey: ['group', groupId],
    queryFn: () => apiGet(`/groups/${groupId}`),
    staleTime: 60_000,
  });

  const pct = cycle && cycle.totalMembers > 0
    ? Math.round((cycle.paidCount / cycle.totalMembers) * 100)
    : 0;

  const typeCfg = TYPE_LABELS[group?.type] ?? TYPE_LABELS.CUSTOM;
  const myStatus = cycle?.myStatus;
  const overdue = cycle ? isOverdue(cycle.dueDate) : false;

  return (
    <div
      className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 card-hover cursor-pointer"
      onClick={() => navigate(`/member/pay?groupId=${groupId}`)}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-gray-900 text-sm truncate">{group?.name ?? 'Chama'}</h3>
          <span className={cn('inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border', typeCfg.color)}>
            {typeCfg.label}
          </span>
        </div>
        {myStatus && (
          <span className={cn(
            'ml-2 flex-shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full border',
            myStatus === 'PAID' ? 'chip-paid' :
            overdue ? 'chip-unpaid' : 'chip-pending',
          )}>
            {myStatus}
          </span>
        )}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="flex items-center gap-1.5 text-xs text-gray-500">
          <Users className="h-3.5 w-3.5" />
          <span>{groupDetail?.memberCount ?? '–'} members</span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-gray-500">
          <Calendar className="h-3.5 w-3.5" />
          <span>{cycle ? formatDueDate(cycle.dueDate) : '–'}</span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-gray-500">
          <Wallet className="h-3.5 w-3.5" />
          <span>{cycle ? formatMoney(cycle.potAmount) : '–'} pot</span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-gray-500">
          <TrendingUp className="h-3.5 w-3.5" />
          <span>Cycle #{cycle?.cycleNumber ?? '–'}</span>
        </div>
      </div>

      {/* Progress bar */}
      {cycle && (
        <>
          <div className="flex justify-between text-[10px] text-gray-400 mb-1">
            <span>{cycle.paidCount}/{cycle.totalMembers} members paid</span>
            <span>{pct}%</span>
          </div>
          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${pct}%`, background: 'var(--secondary)' }}
            />
          </div>
        </>
      )}

      {/* Contribution amount */}
      {groupDetail?.contributionAmount && (
        <div className="mt-3 pt-3 border-t border-gray-50 flex items-center justify-between">
          <span className="text-xs text-gray-400">Contribution per cycle</span>
          <span className="text-sm font-amount font-semibold text-gray-700">
            {formatMoney(groupDetail.contributionAmount)}
          </span>
        </div>
      )}

      {/* Pay CTA */}
      {myStatus === 'UNPAID' && (
        <button
          className="mt-3 w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold text-white transition-all hover:opacity-90"
          style={{ background: 'var(--primary)' }}
          onClick={(e) => { e.stopPropagation(); navigate(`/member/pay?groupId=${groupId}`); }}
        >
          Pay now <ChevronRight className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

export default function ChamasPage() {
  const user = useAuthStore((s) => s.user);

  const { data: me, isLoading } = useQuery<any>({
    queryKey: ['me'],
    queryFn: () => apiGet('/auth/me'),
    staleTime: 60_000,
  });

  const memberships: Array<{ groupId: string; group: Group }> = me?.memberships ?? [];

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">My Chamas</h1>
        <p className="page-subtitle">
          {memberships.length > 0
            ? `You are in ${memberships.length} chama${memberships.length > 1 ? 's' : ''}`
            : 'Your chama memberships'}
        </p>
      </div>

      {isLoading && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-white rounded-xl border border-gray-100 p-5">
              <div className="skeleton h-5 w-32 rounded mb-3" />
              <div className="skeleton h-3 w-20 rounded mb-4" />
              <div className="skeleton h-1.5 rounded" />
            </div>
          ))}
        </div>
      )}

      {!isLoading && memberships.length === 0 && (
        <div className="bg-white rounded-xl border border-dashed border-gray-200 p-12 text-center">
          <Users className="h-10 w-10 text-gray-300 mx-auto mb-3" />
          <p className="font-semibold text-gray-600">No chamas yet</p>
          <p className="text-sm text-gray-400 mt-1">
            Contact your organizer to be added to a chama.
          </p>
        </div>
      )}

      {!isLoading && memberships.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {memberships.map((m) => (
            <ChamaCard key={m.groupId} membership={m} />
          ))}
        </div>
      )}
    </div>
  );
}