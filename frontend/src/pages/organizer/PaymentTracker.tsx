import { useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, Banknote, Send, Loader2, CheckCircle2,
  Clock, AlertCircle, RefreshCw, Users, X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { apiGet, apiPost } from '@/lib/api';
import { formatMoney, parseMoney } from '@/lib/money';
import { formatDate, formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { TrackerResponse, TrackerMember } from '@/types';

// ─── Cash payment modal ───────────────────────────────────────────────────────
interface CashModalProps {
  member: TrackerMember;
  groupId: string;
  expectedAmount: string;
  onClose: () => void;
  onSuccess: () => void;
}

function CashModal({ member, groupId, expectedAmount, onClose, onSuccess }: CashModalProps) {
  const [amount, setAmount] = useState(parseMoney(expectedAmount).toFixed(2));
  const [error, setError]   = useState('');

  const mutation = useMutation({
    mutationFn: () => apiPost('/organizer/payments/manual', {
      memberId: member.id,
      groupId,
      amount,
    }),
    onSuccess: () => {
      toast.success(`Cash payment recorded for ${member.user.firstName}`);
      onSuccess();
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message ?? 'Failed to record payment');
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const val = parseFloat(amount);
    if (isNaN(val) || val <= 0) {
      setError('Enter a valid amount');
      return;
    }
    setError('');
    mutation.mutate();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/40 backdrop-blur-sm animate-fade-in">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-gray-50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 flex items-center justify-center">
              <Banknote className="h-4.5 w-4.5 text-amber-600" />
            </div>
            <div>
              <h2 className="font-semibold text-gray-900">Record Cash Payment</h2>
              <p className="text-xs text-gray-500">{member.user.firstName} · {member.user.phone}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
            <X className="h-4 w-4 text-gray-400" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Amount (KES)</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-gray-400">KES</span>
              <input
                type="number"
                inputMode="decimal"
                value={amount}
                onChange={(e) => { setAmount(e.target.value); setError(''); }}
                step="0.01"
                min="0.01"
                className={cn(
                  'w-full pl-12 pr-4 py-3 rounded-xl border text-lg font-amount font-semibold focus:outline-none focus:ring-2 focus:border-transparent',
                  error ? 'border-red-300 focus:ring-red-400' : 'border-gray-200 focus:ring-[var(--primary)]',
                )}
              />
            </div>
            {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
            <p className="mt-1 text-xs text-gray-400">
              Default: expected contribution of {formatMoney(expectedAmount)}
            </p>
          </div>

          <div className="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 text-xs text-amber-700 flex items-start gap-2">
            <AlertCircle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
            <span>
              Cash payments generate a <strong>CASH-XXXXXXXX</strong> reference and earn fewer reputation points
              than M-Pesa payments (+2 vs +5).
            </span>
          </div>

          <div className="flex gap-3">
            <button type="button" onClick={onClose} disabled={mutation.isPending}
              className="flex-1 py-3 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50">
              Cancel
            </button>
            <button type="submit" disabled={mutation.isPending}
              className="flex-1 py-3 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-2"
              style={{ background: 'var(--primary)' }}>
              {mutation.isPending
                ? <><Loader2 className="h-4 w-4 animate-spin" />Recording…</>
                : <><CheckCircle2 className="h-4 w-4" />Record Payment</>}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Member row ───────────────────────────────────────────────────────────────
interface MemberRowProps {
  member: TrackerMember;
  groupId: string;
  expectedAmount: string;
  onCashPay: (m: TrackerMember) => void;
  onRemind: (m: TrackerMember) => void;
  reminding: boolean;
}

function MemberRow({ member, groupId, expectedAmount, onCashPay, onRemind, reminding }: MemberRowProps) {
  const isPaid = member.status === 'PAID';

  const METHOD_ICON: Record<string, string> = {
    MPESA: '📱',
    CARD:  '💳',
    CASH:  '💵',
  };

  return (
    <div className={cn(
      'flex items-center gap-3 px-4 py-3.5 border-b border-gray-50 last:border-0 transition-colors',
      isPaid ? 'bg-white' : 'bg-red-50/30',
    )}>
      {/* Status indicator */}
      <div className={cn(
        'w-2 h-2 rounded-full flex-shrink-0',
        isPaid ? 'bg-emerald-400' : 'bg-red-400',
      )} />

      {/* Member info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-semibold text-gray-900">{member.user.firstName}</p>
          <span className="text-[10px] font-mono text-gray-400">{member.memberNumber}</span>
        </div>
        <p className="text-xs text-gray-400 font-mono">{member.user.phone}</p>
      </div>

      {/* Payment info (paid state) */}
      {isPaid && (
        <div className="text-right flex-shrink-0 hidden sm:block">
          <p className="font-amount text-sm font-semibold text-emerald-600">
            {member.paymentMethod && <span className="mr-1 text-xs">{METHOD_ICON[member.paymentMethod]}</span>}
            {member.amount ? formatMoney(member.amount) : '—'}
          </p>
          {member.paidAt && (
            <p className="text-[10px] text-gray-400">{formatDateTime(member.paidAt)}</p>
          )}
          {member.mpesaReference && (
            <p className="text-[10px] font-mono text-gray-400">{member.mpesaReference}</p>
          )}
        </div>
      )}

      {/* Status chip */}
      <span className={cn(
        'text-[10px] font-bold px-2 py-1 rounded-full border flex-shrink-0 whitespace-nowrap',
        isPaid
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-red-50 text-red-700 border-red-200',
      )}>
        {isPaid ? '✓ PAID' : 'UNPAID'}
      </span>

      {/* Actions (unpaid only) */}
      {!isPaid && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            onClick={() => onCashPay(member)}
            title="Record cash payment"
            className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 transition-colors"
          >
            <Banknote className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onRemind(member)}
            disabled={reminding}
            title="Send WhatsApp reminder"
            className="p-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 transition-colors disabled:opacity-50"
          >
            {reminding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function PaymentTrackerPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate    = useNavigate();
  const queryClient = useQueryClient();

  const [cashTarget,   setCashTarget]   = useState<TrackerMember | null>(null);
  const [remindingId,  setRemindingId]  = useState<string | null>(null);
  const [lastRefresh,  setLastRefresh]  = useState<Date>(new Date());

  const queryKey = ['tracker', groupId];

  const { data, isLoading, refetch, isFetching } = useQuery<TrackerResponse>({
    queryKey,
    queryFn: () => apiGet(`/organizer/groups/${groupId}/tracker`),
    refetchInterval: 30_000,
    staleTime: 15_000,
    enabled: !!groupId,
    onSuccess: () => setLastRefresh(new Date()),
  });

  // ── Optimistic cash payment mutation ──────────────────────────────────────
  const cashMutation = useMutation({
    mutationFn: (vars: { memberId: string; amount: string }) =>
      apiPost('/organizer/payments/manual', { memberId: vars.memberId, groupId, amount: vars.amount }),

    onMutate: async ({ memberId }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<TrackerResponse>(queryKey);
      queryClient.setQueryData<TrackerResponse>(queryKey, (old) => {
        if (!old) return old;
        return {
          ...old,
          members: old.members.map((m) =>
            m.id === memberId
              ? { ...m, status: 'PAID', paymentMethod: 'CASH', paidAt: new Date().toISOString() }
              : m,
          ),
          summary: {
            paid: old.summary.paid + 1,
            unpaid: old.summary.unpaid - 1,
            completionPercent: ((old.summary.paid + 1) / (old.members.length)) * 100,
          },
        };
      });
      return { previous };
    },
    onError: (err: any, _, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKey, ctx.previous);
      toast.error(err?.response?.data?.message ?? 'Failed to record payment');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  // ── Send reminder mutation ────────────────────────────────────────────────
  const remindMutation = useMutation({
    mutationFn: ({ memberId }: { memberId: string }) =>
      apiPost('/organizer/send-reminder', { memberId, groupId }),
    onMutate: ({ memberId }) => setRemindingId(memberId),
    onSuccess: (_, { memberId }) => {
      const member = data?.members.find((m) => m.id === memberId);
      toast.success(`Reminder sent to ${member?.user.firstName ?? 'member'} via WhatsApp`);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Failed to send reminder'),
    onSettled: () => setRemindingId(null),
  });

  // ── Send all reminders ────────────────────────────────────────────────────
  const sendAllMutation = useMutation({
    mutationFn: () => {
      const unpaid = data?.members.filter((m) => m.status === 'UNPAID') ?? [];
      return Promise.all(
        unpaid.map((m) => apiPost('/organizer/send-reminder', { memberId: m.id, groupId })),
      );
    },
    onSuccess: () => toast.success(`Reminders sent to all unpaid members`),
    onError: () => toast.error('Some reminders failed to send'),
  });

  const cycle   = data?.cycle;
  const members = data?.members ?? [];
  const summary = data?.summary;

  // Sort: UNPAID first (backend should do this, but enforce client-side too)
  const sorted = [...members].sort((a, b) => {
    if (a.status === 'UNPAID' && b.status === 'PAID') return -1;
    if (a.status === 'PAID' && b.status === 'UNPAID') return 1;
    return a.user.firstName.localeCompare(b.user.firstName);
  });

  const unpaidCount = summary?.unpaid ?? 0;
  const pct = summary?.completionPercent ?? 0;

  return (
    <div className="page-container animate-fade-in">
      {/* Header */}
      <div className="page-header">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/organizer/groups')}
            className="p-2 rounded-xl border border-gray-200 hover:bg-gray-50 transition-colors">
            <ArrowLeft className="h-4 w-4 text-gray-600" />
          </button>
          <div>
            <h1 className="page-title">Payment Tracker</h1>
            <p className="page-subtitle flex items-center gap-2">
              <span className={cn('w-1.5 h-1.5 rounded-full', isFetching ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400')} />
              Auto-refreshes every 30s
              {lastRefresh && (
                <span className="text-gray-300">· {lastRefresh.toLocaleTimeString('en-KE')}</span>
              )}
            </p>
          </div>
        </div>
        <button onClick={() => refetch()} disabled={isFetching}
          className="p-2 rounded-xl border border-gray-200 hover:bg-gray-50 transition-colors disabled:opacity-40">
          <RefreshCw className={cn('h-4 w-4 text-gray-500', isFetching && 'animate-spin')} />
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[1,2,3].map(i => <div key={i} className="skeleton h-24 rounded-xl" />)}
        </div>
      ) : !cycle ? (
        <div className="flex flex-col items-center py-20 text-center">
          <Clock className="h-10 w-10 text-gray-200 mb-3" />
          <p className="font-semibold text-gray-500">No active cycle</p>
          <p className="text-sm text-gray-400 mt-1">This chama has no active payment cycle</p>
        </div>
      ) : (
        <>
          {/* ── Cycle summary bar ──────────────────────────────────────────── */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 mb-4">
            <div className="flex items-start justify-between gap-4 mb-3">
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide font-medium">Cycle #{cycle.number}</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {formatDate(cycle.startDate)} → {formatDate(cycle.dueDate)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-gray-400">Pot collected</p>
                <p className="font-amount font-bold text-xl text-gray-900">{formatMoney(cycle.potAmount)}</p>
                <p className="text-xs text-gray-400">of {formatMoney(cycle.expectedAmount)} expected</p>
              </div>
            </div>

            {/* Progress bar */}
            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-gray-500">
                  {summary?.paid ?? 0} paid · <span className="text-red-500 font-medium">{unpaidCount} unpaid</span>
                </span>
                <span className="font-semibold text-gray-700">{pct.toFixed(0)}%</span>
              </div>
              <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${Math.min(pct, 100)}%`,
                    background: pct === 100 ? '#10B981' : 'var(--primary)',
                  }}
                />
              </div>
            </div>
          </div>

          {/* ── Bulk reminder ─────────────────────────────────────────────── */}
          {unpaidCount > 0 && (
            <div className="flex items-center justify-between mb-3 px-1">
              <p className="text-xs text-red-600 font-medium flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5" />
                {unpaidCount} member{unpaidCount !== 1 ? 's' : ''} yet to pay
              </p>
              <button
                onClick={() => sendAllMutation.mutate()}
                disabled={sendAllMutation.isPending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors disabled:opacity-50"
              >
                {sendAllMutation.isPending
                  ? <><Loader2 className="h-3 w-3 animate-spin" />Sending…</>
                  : <><Send className="h-3 w-3" />Remind all unpaid</>}
              </button>
            </div>
          )}

          {/* ── Member list ───────────────────────────────────────────────── */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-50 bg-gray-50/50">
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <Users className="h-3.5 w-3.5" />
                {members.length} members
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-red-400" />
                  Unpaid top
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Paid
                </span>
              </div>
            </div>

            {sorted.length === 0 ? (
              <div className="py-12 text-center text-sm text-gray-400">No members in this cycle</div>
            ) : (
              sorted.map((member) => (
                <MemberRow
                  key={member.id}
                  member={member}
                  groupId={groupId!}
                  expectedAmount={cycle.expectedAmount}
                  onCashPay={setCashTarget}
                  onRemind={(m) => remindMutation.mutate({ memberId: m.id })}
                  reminding={remindingId === member.id}
                />
              ))
            )}
          </div>

          {/* ── Summary footer ────────────────────────────────────────────── */}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
              <p className="text-xs text-gray-400 mb-1">Collected</p>
              <p className="font-amount font-bold text-lg text-emerald-600">{formatMoney(cycle.potAmount)}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
              <p className="text-xs text-gray-400 mb-1">Outstanding</p>
              <p className="font-amount font-bold text-lg text-red-500">
                {formatMoney(parseMoney(cycle.expectedAmount).minus(parseMoney(cycle.potAmount)).toFixed(2))}
              </p>
            </div>
          </div>
        </>
      )}

      {/* Cash payment modal */}
      {cashTarget && cycle && (
        <CashModal
          member={cashTarget}
          groupId={groupId!}
          expectedAmount={cycle.expectedAmount}
          onClose={() => setCashTarget(null)}
          onSuccess={() => {
            cashMutation.mutate({ memberId: cashTarget.id, amount: cycle.expectedAmount });
          }}
        />
      )}
    </div>
  );
}