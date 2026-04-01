import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, User, Wallet, Star, Calendar, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { format, parseISO, subMonths, startOfMonth } from 'date-fns';
import { apiGet } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { formatDate } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { OrganizerMemberDetail, ReputationBadge } from '@/types';

const BADGE_CFG: Record<ReputationBadge, { emoji: string; label: string; cls: string }> = {
  BRONZE:   { emoji: '🥉', label: 'Bronze',   cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  SILVER:   { emoji: '🥈', label: 'Silver',   cls: 'bg-gray-50 text-gray-600 border-gray-200' },
  GOLD:     { emoji: '🥇', label: 'Gold',     cls: 'bg-yellow-50 text-yellow-700 border-yellow-200' },
  PLATINUM: { emoji: '💎', label: 'Platinum', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
};

const STATUS_CLR = {
  PAID:    { bg: 'bg-emerald-400',  text: 'text-emerald-700', border: 'border-emerald-200' },
  UNPAID:  { bg: 'bg-red-400',      text: 'text-red-700',     border: 'border-red-100' },
  PARTIAL: { bg: 'bg-amber-400',    text: 'text-amber-700',   border: 'border-amber-200' },
};

function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

// ─── 12-month calendar grid ───────────────────────────────────────────────────
function PaymentCalendar({
  history, paymentRate,
}: {
  history: OrganizerMemberDetail['paymentHistory'];
  paymentRate: number;
}) {
  // Build last 12 months (newest last)
  const months = Array.from({ length: 12 }, (_, i) => {
    const dt = startOfMonth(subMonths(new Date(), 11 - i));
    return format(dt, 'yyyy-MM');
  });

  // Map history by month key
  const byMonth = Object.fromEntries(history.map((h) => [h.month, h]));

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-gray-800">12-month payment history</h3>
        <span className={cn(
          'text-xs font-semibold px-2 py-0.5 rounded-full border',
          paymentRate >= 80 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
          paymentRate >= 50 ? 'bg-amber-50 text-amber-700 border-amber-200' :
          'bg-red-50 text-red-700 border-red-200',
        )}>
          {paymentRate.toFixed(0)}% on time
        </span>
      </div>

      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
        {months.map((month) => {
          const h = byMonth[month];
          const status = h?.status ?? null;
          const clr = status ? STATUS_CLR[status] : null;
          const label = format(parseISO(`${month}-01`), 'MMM');

          return (
            <div key={month} className="flex flex-col items-center gap-1 group relative">
              <div
                title={`${label}: ${status ?? 'No data'}`}
                className={cn(
                  'w-full aspect-square rounded-lg border transition-all cursor-default',
                  clr ? `${clr.bg}/20 ${clr.border}` : 'bg-gray-100 border-gray-100',
                )}>
                <div className={cn('w-full h-full rounded-lg opacity-30', clr?.bg ?? 'bg-transparent')} />
              </div>
              <span className="text-[9px] text-gray-400 leading-none hidden sm:block">{label}</span>

              {/* Tooltip */}
              <div className="absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 z-10
                hidden group-hover:block whitespace-nowrap
                bg-gray-900 text-white text-[9px] px-2 py-1 rounded shadow-lg pointer-events-none">
                {label}: {status ?? 'No data'}
                {h?.amount && ` · ${formatMoney(h.amount)}`}
              </div>
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 mt-2">
        {Object.entries(STATUS_CLR).map(([status, clr]) => (
          <div key={status} className="flex items-center gap-1.5 text-[10px] text-gray-400">
            <span className={cn('w-2.5 h-2.5 rounded-sm', `${clr.bg}/40 border ${clr.border}`)} />
            {status.charAt(0) + status.slice(1).toLowerCase()}
          </div>
        ))}
        <div className="flex items-center gap-1.5 text-[10px] text-gray-400">
          <span className="w-2.5 h-2.5 rounded-sm bg-gray-100 border border-gray-100" />
          No data
        </div>
      </div>
    </div>
  );
}

// ─── Reputation event row ─────────────────────────────────────────────────────
function RepLogRow({ entry }: { entry: OrganizerMemberDetail['reputationLog'][number] }) {
  return (
    <div className="flex items-center gap-3 px-5 py-3 border-b border-gray-50 last:border-0">
      <div className={cn('w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0',
        entry.delta > 0 ? 'bg-emerald-50' : entry.delta < 0 ? 'bg-red-50' : 'bg-gray-100')}>
        {entry.delta > 0
          ? <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
          : entry.delta < 0
          ? <TrendingDown className="h-3.5 w-3.5 text-red-500" />
          : <Minus className="h-3.5 w-3.5 text-gray-400" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-gray-700 truncate">{entry.reason}</p>
        <p className="text-[10px] text-gray-400">{formatDate(entry.date)}</p>
      </div>
      <div className="text-right flex-shrink-0">
        <p className={cn('text-sm font-amount font-semibold',
          entry.delta > 0 ? 'text-emerald-600' : 'text-red-600')}>
          {entry.delta > 0 ? '+' : ''}{entry.delta}
        </p>
        <p className="text-[10px] text-gray-400">{entry.scoreAfter}</p>
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function MemberDetailPage() {
  const { memberId } = useParams<{ memberId: string }>();
  const navigate     = useNavigate();

  const { data: member, isLoading } = useQuery<OrganizerMemberDetail>({
    queryKey: ['organizer-member', memberId],
    queryFn: () => apiGet(`/organizer/members/${memberId}`),
    enabled: !!memberId,
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <div className="page-container animate-fade-in">
        <div className="flex items-center gap-3 mb-6">
          <div className="skeleton h-9 w-9 rounded-xl" />
          <div className="space-y-1.5">
            <Sk className="h-5 w-32" />
            <Sk className="h-3 w-24" />
          </div>
        </div>
        <div className="space-y-4">{[1,2,3].map(i => <Sk key={i} className="h-40" />)}</div>
      </div>
    );
  }

  if (!member) return null;

  const badge = BADGE_CFG[member.reputationBadge];
  const paidMonths = member.paymentHistory.filter(h => h.status === 'PAID').length;

  return (
    <div className="page-container animate-fade-in">
      {/* Header */}
      <div className="page-header">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)}
            className="p-2 rounded-xl border border-gray-200 hover:bg-gray-50 transition-colors flex-shrink-0">
            <ArrowLeft className="h-4 w-4 text-gray-600" />
          </button>
          <div>
            <h1 className="page-title">{member.user.firstName} {member.user.lastName}</h1>
            <p className="page-subtitle font-mono">{member.user.phone} · {member.memberNumber}</p>
          </div>
        </div>
      </div>

      {/* ── Member header card ──────────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 mb-4">
        <div className="flex items-center gap-4 mb-4">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-white font-bold text-xl flex-shrink-0"
            style={{ background: 'var(--primary)' }}>
            {member.user.firstName[0]}{member.user.lastName[0]}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-semibold text-gray-900">
                {member.user.firstName} {member.user.lastName}
              </h2>
              <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full border', badge.cls)}>
                {badge.emoji} {badge.label}
              </span>
            </div>
            <p className="text-sm text-gray-500">{member.group.name} · {member.group.type}</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="bg-gray-50 rounded-xl p-3 text-center">
            <Wallet className="h-4 w-4 text-gray-400 mx-auto mb-1" />
            <p className="font-amount font-bold text-sm text-gray-800">{formatMoney(member.walletBalance)}</p>
            <p className="text-[10px] text-gray-400">Wallet</p>
          </div>
          <div className="bg-gray-50 rounded-xl p-3 text-center">
            <Star className="h-4 w-4 text-gray-400 mx-auto mb-1" />
            <p className="font-amount font-bold text-sm text-gray-800">{member.reputationScore}</p>
            <p className="text-[10px] text-gray-400">Score</p>
          </div>
          <div className="bg-gray-50 rounded-xl p-3 text-center">
            <Calendar className="h-4 w-4 text-gray-400 mx-auto mb-1" />
            <p className="font-bold text-sm text-gray-800">{paidMonths}/12</p>
            <p className="text-[10px] text-gray-400">Months paid</p>
          </div>
        </div>
      </div>

      {/* ── 12-month calendar ───────────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 mb-4">
        <PaymentCalendar
          history={member.paymentHistory}
          paymentRate={member.paymentRate}
        />
      </div>

      {/* ── Loan history ────────────────────────────────────────────────── */}
      {member.loans.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden mb-4">
          <div className="px-5 py-3.5 border-b border-gray-50">
            <h3 className="text-sm font-semibold text-gray-800">Loan history</h3>
          </div>
          <div className="divide-y divide-gray-50">
            {member.loans.map((loan) => {
              const STATUS_LOAN_CLR: Record<string, string> = {
                ACTIVE:   'bg-blue-50 text-blue-700 border-blue-200',
                PAID:     'bg-emerald-50 text-emerald-700 border-emerald-200',
                DEFAULTED:'bg-red-50 text-red-700 border-red-200',
                REJECTED: 'bg-gray-50 text-gray-600 border-gray-200',
                PENDING:  'bg-amber-50 text-amber-700 border-amber-200',
              };
              return (
                <div key={loan.id} className="flex items-center gap-4 px-5 py-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-amount text-sm font-semibold text-gray-800">{formatMoney(loan.principal)}</p>
                      <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full border', STATUS_LOAN_CLR[loan.status] ?? STATUS_LOAN_CLR.PENDING)}>
                        {loan.status}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400">
                      Due {formatDate(loan.dueDate)}
                      {loan.description && ` · ${loan.description}`}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-xs text-gray-500 font-amount">{formatMoney(loan.amountRepaid)} repaid</p>
                    <p className="text-[10px] text-gray-400">of {formatMoney(loan.totalDue)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Reputation log ──────────────────────────────────────────────── */}
      {member.reputationLog.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-gray-50">
            <h3 className="text-sm font-semibold text-gray-800">Reputation events</h3>
          </div>
          <div className="max-h-72 overflow-y-auto">
            {member.reputationLog.slice(0, 20).map((entry) => (
              <RepLogRow key={entry.id} entry={entry} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}