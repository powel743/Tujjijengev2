import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Wallet,
  TrendingUp,
  AlertCircle,
  CreditCard,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronRight,
  ArrowUpRight,
  ArrowDownLeft,
  RefreshCw,
} from 'lucide-react';
import { apiGet } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { formatMoney, formatMoneyCompact, parseMoney } from '@/lib/money';
import { formatTimeAgo, formatDueDate, isOverdue } from '@/lib/dates';
import type { Member, CurrentCycle, Transaction, ReputationScore } from '@/types';
import { cn } from '@/lib/utils';

// ─── Reputation badge config ──────────────────────────────────────────────────

const BADGE_CONFIG = {
  BRONZE:   { emoji: '🥉', color: 'text-amber-700',  bg: 'bg-amber-50',   border: 'border-amber-200' },
  SILVER:   { emoji: '🥈', color: 'text-gray-600',   bg: 'bg-gray-100',   border: 'border-gray-300' },
  GOLD:     { emoji: '🥇', color: 'text-amber-500',  bg: 'bg-amber-50',   border: 'border-amber-300' },
  PLATINUM: { emoji: '💎', color: 'text-purple-600', bg: 'bg-purple-50',  border: 'border-purple-200' },
} as const;

// ─── Skeleton block ───────────────────────────────────────────────────────────

function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

// ─── Stat card ────────────────────────────────────────────────────────────────

interface StatCardProps {
  title: string;
  value: React.ReactNode;
  subtitle?: string;
  icon: React.ReactNode;
  accent?: string;
  loading?: boolean;
}

function StatCard({ title, value, subtitle, icon, accent, loading }: StatCardProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm card-hover">
      <div className="flex items-start justify-between mb-3">
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">{title}</p>
        <div
          className="h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ background: accent ? `${accent}18` : '#f3f4f6' }}
        >
          {icon}
        </div>
      </div>
      {loading ? (
        <Skeleton className="h-7 w-32 mb-1" />
      ) : (
        <div className="text-2xl font-amount font-semibold text-gray-900 leading-tight">
          {value}
        </div>
      )}
      {subtitle && (
        <p className="mt-1 text-xs text-gray-400">{subtitle}</p>
      )}
    </div>
  );
}

// ─── Transaction row ──────────────────────────────────────────────────────────

function TxRow({ tx }: { tx: Transaction }) {
  const isIn = ['CONTRIBUTION', 'LOAN', 'PAYOUT'].includes(tx.type);
  const amount = parseMoney(tx.amount);

  const METHOD_ICONS: Record<string, string> = {
    MPESA: 'M',
    CARD: 'C',
    CASH: '$',
  };

  return (
    <div className="flex items-center gap-3 py-3 border-b border-gray-50 last:border-0">
      <div
        className={cn(
          'h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0',
          isIn ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600',
        )}
      >
        {METHOD_ICONS[tx.paymentMethod] ?? '?'}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-800 capitalize">
          {tx.type.toLowerCase().replace('_', ' ')}
        </p>
        <p className="text-xs text-gray-400 truncate">
          {tx.reference ?? formatTimeAgo(tx.date)}
        </p>
      </div>
      <div className="text-right flex-shrink-0">
        <p
          className={cn(
            'text-sm font-amount font-semibold',
            isIn ? 'text-emerald-600' : 'text-red-600',
          )}
        >
          {isIn ? '+' : '-'}KES {amount.toFixed(2)}
        </p>
        <div
          className={cn(
            'inline-flex items-center gap-0.5 text-[10px] font-medium',
            tx.status === 'SUCCESS' ? 'text-emerald-500' : 'text-gray-400',
          )}
        >
          {tx.status === 'SUCCESS' ? (
            <CheckCircle2 className="h-2.5 w-2.5" />
          ) : tx.status === 'FAILED' ? (
            <XCircle className="h-2.5 w-2.5 text-red-400" />
          ) : (
            <Clock className="h-2.5 w-2.5" />
          )}
          {tx.status}
        </div>
      </div>
    </div>
  );
}

// ─── Chama cycle card ─────────────────────────────────────────────────────────

function ChamaCycleCard({ groupId }: { groupId: string }) {
  const { data: cycle } = useQuery<CurrentCycle>({
    queryKey: ['cycle', groupId],
    queryFn: () => apiGet(`/cycles/${groupId}/current`),
    staleTime: 30_000,
  });

  if (!cycle) return <Skeleton className="h-20" />;

  const pct = cycle.totalMembers > 0
    ? Math.round((cycle.paidCount / cycle.totalMembers) * 100)
    : 0;

  return (
    <div className="bg-white rounded-xl border border-gray-100 p-4 shadow-sm">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-sm font-medium text-gray-800">Cycle #{cycle.cycleNumber}</p>
          <p className="text-xs text-gray-400">{formatDueDate(cycle.dueDate)}</p>
        </div>
        <span
          className={cn(
            'text-xs font-semibold px-2 py-0.5 rounded-full border',
            cycle.myStatus === 'PAID'
              ? 'chip-paid'
              : isOverdue(cycle.dueDate)
                ? 'chip-unpaid'
                : 'chip-pending',
          )}
        >
          {cycle.myStatus}
        </span>
      </div>

      {/* Progress bar */}
      <div className="mb-1.5">
        <div className="flex justify-between text-[10px] text-gray-400 mb-1">
          <span>{cycle.paidCount}/{cycle.totalMembers} paid</span>
          <span>{pct}%</span>
        </div>
        <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${pct}%`,
              background: 'var(--secondary)',
            }}
          />
        </div>
      </div>

      <p className="text-xs text-gray-500 mt-2">
        Pot: <span className="font-amount font-medium text-gray-700">{formatMoney(cycle.potAmount)}</span>
        {' '}of {formatMoney(cycle.expectedAmount)}
      </p>
    </div>
  );
}

// ─── Main dashboard ───────────────────────────────────────────────────────────

export default function MemberDashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  // Fetch member profile (wallet + score)
  const { data: member, isLoading: memberLoading } = useQuery<Member>({
    queryKey: ['member', user?.id],
    queryFn: () => apiGet(`/members/${user?.id}`),
    enabled: !!user?.id,
    // Poll every 5s if a payment is pending — handled separately
    refetchInterval: false,
    staleTime: 30_000,
  });

  // Fetch full score breakdown
  const { data: score } = useQuery<ReputationScore>({
    queryKey: ['score', user?.id],
    queryFn: () => apiGet(`/members/${user?.id}/score`),
    enabled: !!user?.id,
    staleTime: 60_000,
  });

  // Fetch user profile with memberships
  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: () => apiGet<{
      id: string;
      memberships: Array<{ groupId: string; group: { name: string; type: string } }>;
      loans: Array<{ status: string; outstandingBalance: string; dueDate: string }>;
    }>('/auth/me'),
    staleTime: 60_000,
  });

  // Fetch recent transactions
  const { data: txPage } = useQuery<{ data: Transaction[] }>({
    queryKey: ['transactions', user?.id, 'recent'],
    queryFn: () => apiGet(`/admin/transactions?page=1&pageSize=5`),
    staleTime: 30_000,
  });

  const badge = score?.badge ?? 'BRONZE';
  const badgeCfg = BADGE_CONFIG[badge];
  const activeLoan = me?.loans?.find((l) => l.status === 'ACTIVE');
  const overdueLoan = me?.loans?.find(
    (l) => l.status === 'ACTIVE' && isOverdue(l.dueDate),
  );

  return (
    <div className="page-container animate-fade-in">
      {/* ── Overdue loan alert ────────────────────────────────────────── */}
      {overdueLoan && (
        <div className="mb-4 flex items-start gap-3 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 animate-fade-in">
          <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0 text-red-500" />
          <div>
            <p className="font-semibold">Loan overdue</p>
            <p className="text-xs mt-0.5 text-red-600">
              You have an outstanding loan of{' '}
              <strong>{formatMoney(overdueLoan.outstandingBalance)}</strong> that is past due.
              Repay now to protect your credit score.
            </p>
          </div>
          <button
            onClick={() => navigate('/member/loans')}
            className="ml-auto flex-shrink-0 text-xs font-semibold text-red-700 underline"
          >
            View
          </button>
        </div>
      )}

      {/* ── Page header ───────────────────────────────────────────────── */}
      <div className="page-header flex items-center justify-between">
        <div>
          <h1 className="page-title">
            Good {getGreeting()}, {user?.firstName} 👋
          </h1>
          <p className="page-subtitle">Here's your financial overview</p>
        </div>
        <button
          onClick={() => navigate('/member/pay')}
          className="hidden sm:flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-[0.98]"
          style={{ background: 'var(--primary)' }}
        >
          <Wallet className="h-4 w-4" />
          Pay Now
        </button>
      </div>

      {/* ── KPI Row ───────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          title="Wallet Balance"
          loading={memberLoading}
          value={formatMoney(member?.walletBalance)}
          subtitle="Available to withdraw"
          accent="var(--primary)"
          icon={<Wallet className="h-4 w-4" style={{ color: 'var(--primary)' }} />}
        />

        <StatCard
          title="Reputation Score"
          loading={!score}
          value={
            <span className="flex items-baseline gap-1.5">
              {score?.score ?? '–'}
              <span className="text-sm font-sans font-normal text-gray-400">/1000</span>
            </span>
          }
          subtitle={`${badge} tier · ${score?.loanMultiplier ?? '–'}× loan multiplier`}
          accent="#7C3AED"
          icon={<TrendingUp className="h-4 w-4 text-purple-600" />}
        />

        {activeLoan ? (
          <StatCard
            title="Active Loan"
            value={formatMoney(activeLoan.outstandingBalance)}
            subtitle={`Due ${formatDueDate(activeLoan.dueDate)}`}
            accent="#EF4444"
            icon={<CreditCard className="h-4 w-4 text-red-500" />}
          />
        ) : (
          <StatCard
            title="Loan Limit"
            loading={!score || !member}
            value={formatMoneyCompact(score?.maxLoanAmount ?? '0')}
            subtitle="Based on your score"
            accent="var(--secondary)"
            icon={<CreditCard className="h-4 w-4" style={{ color: 'var(--secondary)' }} />}
          />
        )}

        <StatCard
          title="Chamas"
          value={me?.memberships?.length ?? '–'}
          subtitle="Active memberships"
          accent="#F59E0B"
          icon={<CheckCircle2 className="h-4 w-4 text-amber-500" />}
        />
      </div>

      {/* ── Main grid: cycles + transactions ─────────────────────────── */}
      <div className="grid lg:grid-cols-3 gap-4">
        {/* Chama cycle cards — left 2/3 */}
        <div className="lg:col-span-2 space-y-4">
          {/* Reputation badge banner */}
          {score && (
            <div
              className={cn(
                'rounded-xl border p-4 flex items-center gap-4 card-hover cursor-pointer',
                badgeCfg.bg,
                badgeCfg.border,
              )}
              onClick={() => navigate('/member/score')}
            >
              <span className="text-3xl">{badgeCfg.emoji}</span>
              <div className="flex-1 min-w-0">
                <p className={cn('text-sm font-semibold', badgeCfg.color)}>
                  {badge} Member
                </p>
                <div className="mt-1.5 h-2 bg-white/60 rounded-full overflow-hidden max-w-xs">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.round((score.score / 1000) * 100)}%`,
                      background: 'var(--primary)',
                    }}
                  />
                </div>
                <p className="text-xs mt-1 text-gray-500">
                  Score: <strong>{score.score}</strong>/1000 · Max loan:{' '}
                  <strong>{formatMoney(score.maxLoanAmount)}</strong>
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-gray-400 flex-shrink-0" />
            </div>
          )}

          {/* Active chama cycles */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-gray-800 text-sm">Active Chamas</h2>
              <button
                onClick={() => navigate('/member/chamas')}
                className="text-xs font-medium flex items-center gap-1 hover:opacity-70 transition-opacity"
                style={{ color: 'var(--primary)' }}
              >
                View all <ChevronRight className="h-3 w-3" />
              </button>
            </div>

            {me?.memberships && me.memberships.length > 0 ? (
              <div className="grid sm:grid-cols-2 gap-3">
                {me.memberships.slice(0, 4).map((m) => (
                  <div key={m.groupId}>
                    <p className="text-xs font-medium text-gray-500 mb-1.5 px-0.5">{m.group.name}</p>
                    <ChamaCycleCard groupId={m.groupId} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-dashed border-gray-200 p-8 text-center">
                <p className="text-sm text-gray-400">
                  You haven't been added to a chama yet.
                  <br />
                  Contact your organizer to get started.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Recent transactions — right 1/3 */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm h-full">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-gray-50">
              <h2 className="font-semibold text-gray-800 text-sm">Recent Transactions</h2>
              <button
                onClick={() => navigate('/member/transactions')}
                className="text-xs font-medium flex items-center gap-1 hover:opacity-70"
                style={{ color: 'var(--primary)' }}
              >
                All <ChevronRight className="h-3 w-3" />
              </button>
            </div>

            <div className="px-4 divide-y divide-gray-50">
              {txPage?.data && txPage.data.length > 0 ? (
                txPage.data.map((tx) => <TxRow key={tx.id} tx={tx} />)
              ) : (
                <div className="py-8 text-center">
                  <p className="text-sm text-gray-400">No transactions yet</p>
                </div>
              )}
            </div>

            {/* Quick actions */}
            <div className="px-4 py-3 border-t border-gray-50 grid grid-cols-2 gap-2">
              <button
                onClick={() => navigate('/member/pay')}
                className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold text-white transition-all hover:opacity-90"
                style={{ background: 'var(--primary)' }}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Pay Now
              </button>
              <button
                onClick={() => navigate('/member/loans')}
                className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold border border-gray-200 text-gray-600 hover:bg-gray-50 transition-all"
              >
                <ArrowDownLeft className="h-3.5 w-3.5" />
                Request Loan
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}