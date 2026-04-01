import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2, XCircle, Loader2, AlertCircle,
  TrendingUp, Clock, ChevronDown, ChevronUp,
  Banknote, User,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { apiGet, apiPost } from '@/lib/api';
import { formatMoney, parseMoney } from '@/lib/money';
import { formatDate } from '@/lib/dates';
import { cn } from '@/lib/utils';
import Decimal from 'decimal.js';
import type { Loan, ReputationBadge } from '@/types';

const BADGE_CFG: Record<ReputationBadge, { emoji: string; cls: string }> = {
  BRONZE:   { emoji: '🥉', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  SILVER:   { emoji: '🥈', cls: 'bg-gray-50 text-gray-600 border-gray-200' },
  GOLD:     { emoji: '🥇', cls: 'bg-yellow-50 text-yellow-700 border-yellow-200' },
  PLATINUM: { emoji: '💎', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
};

function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

// ─── Reject modal ─────────────────────────────────────────────────────────────
interface RejectModalProps {
  loan: Loan;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  loading: boolean;
}
function RejectModal({ loan, onClose, onConfirm, loading }: RejectModalProps) {
  const [reason, setReason] = useState('');
  const memberName = `${loan.member?.user.firstName ?? ''} ${loan.member?.user.lastName ?? ''}`.trim();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0">
            <XCircle className="h-5 w-5 text-red-500" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900">Reject loan request</h2>
            <p className="text-sm text-gray-500">{memberName} · {formatMoney(loan.principal)}</p>
          </div>
        </div>
        <p className="text-sm text-gray-600 mb-3">
          The member will be notified via WhatsApp. You may include a reason.
        </p>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3}
          placeholder="e.g. Outstanding loan balance must be cleared first…"
          className="w-full px-3 py-2.5 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-red-400 resize-none placeholder:text-gray-400" />
        <div className="flex gap-3 mt-4">
          <button onClick={onClose} disabled={loading}
            className="flex-1 py-2.5 rounded-lg border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            Cancel
          </button>
          <button onClick={() => onConfirm(reason)} disabled={loading}
            className="flex-1 py-2.5 rounded-lg text-sm font-semibold text-white bg-red-500 hover:bg-red-600 disabled:opacity-50 inline-flex items-center justify-center gap-2">
            {loading ? <><Loader2 className="h-4 w-4 animate-spin" />Rejecting…</> : 'Reject loan'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Pending loan card ────────────────────────────────────────────────────────
interface PendingCardProps {
  loan: Loan;
  onApprove: (id: string) => void;
  onReject: (loan: Loan) => void;
  approvingId: string | null;
}
function PendingCard({ loan, onApprove, onReject, approvingId }: PendingCardProps) {
  const [expanded, setExpanded] = useState(false);
  const m = loan.member;
  const badgeCfg = m ? BADGE_CFG[m.reputationScore > 749 ? 'PLATINUM' : m.reputationScore > 499 ? 'GOLD' : m.reputationScore > 249 ? 'SILVER' : 'BRONZE'] : null;
  const approving = approvingId === loan.id;

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="h-1 w-full" style={{ background: 'var(--primary)' }} />
      <div className="p-5">
        {/* Member header */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gray-100 flex items-center justify-center flex-shrink-0">
              <User className="h-5 w-5 text-gray-400" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-gray-900">
                {m?.user.firstName} {m?.user.lastName}
              </p>
              <p className="text-xs font-mono text-gray-400">{m?.user.phone}</p>
            </div>
          </div>
          <div className="text-right flex-shrink-0">
            <p className="font-amount font-bold text-xl text-gray-900">{formatMoney(loan.principal)}</p>
            <p className="text-xs text-gray-400">requested</p>
          </div>
        </div>

        {/* Eligibility quick view */}
        {m && (
          <div className="grid grid-cols-3 gap-2 mb-3">
            <div className="bg-gray-50 rounded-lg p-2 text-center">
              <p className="text-[10px] text-gray-400">Score</p>
              <p className="font-amount font-bold text-sm text-gray-800">{m.reputationScore}</p>
            </div>
            <div className="bg-gray-50 rounded-lg p-2 text-center">
              <p className="text-[10px] text-gray-400">Wallet</p>
              <p className="font-amount font-bold text-xs text-gray-800">{formatMoney(m.walletBalance)}</p>
            </div>
            <div className="bg-gray-50 rounded-lg p-2 text-center">
              <p className="text-[10px] text-gray-400">Badge</p>
              {badgeCfg && (
                <span className={cn('text-[10px] font-semibold px-1 py-0.5 rounded-full border', badgeCfg.cls)}>
                  {badgeCfg.emoji}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Description + chama */}
        <div className="space-y-1 mb-3 text-xs text-gray-500">
          {loan.groupName && <p>Chama: <span className="text-gray-700 font-medium">{loan.groupName}</span></p>}
          {loan.description && <p>Reason: <span className="text-gray-700">{loan.description}</span></p>}
          <p>Requested: {formatDate(loan.requestedAt)}</p>
        </div>

        {/* Expand for loan history */}
        {m && (
          <button onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-600 transition-colors mb-3">
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            {expanded ? 'Hide' : 'View'} loan history
          </button>
        )}
        {expanded && m && (
          <div className="mb-3 bg-gray-50 rounded-lg p-3 text-xs text-gray-600 space-y-1">
            <p className="font-medium text-gray-700 mb-1.5">Member #{m.memberNumber}</p>
            <p>Wallet balance: <span className="font-amount font-semibold">{formatMoney(m.walletBalance)}</span></p>
            <p>Reputation score: <span className="font-semibold">{m.reputationScore}/1000</span></p>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2">
          <button onClick={() => onReject(loan)}
            className="flex-1 py-2.5 rounded-xl border border-red-200 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 transition-colors inline-flex items-center justify-center gap-1.5">
            <XCircle className="h-3.5 w-3.5" />Reject
          </button>
          <button onClick={() => onApprove(loan.id)} disabled={approving}
            className="flex-1 py-2.5 rounded-xl text-xs font-semibold text-white transition-all hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
            style={{ background: 'var(--primary)' }}>
            {approving
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Approving…</>
              : <><CheckCircle2 className="h-3.5 w-3.5" />Approve + Disburse</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Active loan row ──────────────────────────────────────────────────────────
function ActiveLoanRow({ loan }: { loan: Loan }) {
  const repaid  = parseMoney(loan.amountRepaid);
  const total   = parseMoney(loan.totalDue);
  const pct     = total.gt(0) ? repaid.div(total).mul(100).toNumber() : 0;
  const overdue = new Date(loan.dueDate) < new Date() && loan.status !== 'PAID';

  return (
    <div className="px-5 py-3.5 border-b border-gray-50 last:border-0">
      <div className="flex items-center justify-between gap-4 mb-1.5">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-800 truncate">
            {loan.member?.user.firstName} {loan.member?.user.lastName}
          </p>
          <p className="text-xs text-gray-400">{loan.groupName} · due {formatDate(loan.dueDate)}</p>
        </div>
        <div className="text-right flex-shrink-0">
          <p className={cn('text-xs font-amount font-semibold', overdue ? 'text-red-600' : 'text-gray-700')}>
            {formatMoney(loan.outstandingBalance)} left
          </p>
          <p className="text-[10px] text-gray-400">of {formatMoney(loan.totalDue)}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{ width: `${pct}%`, background: overdue ? '#ef4444' : '#10B981' }}
          />
        </div>
        <span className={cn('text-[10px] font-semibold flex-shrink-0',
          overdue ? 'text-red-600' : 'text-gray-400')}>
          {pct.toFixed(0)}%{overdue && ' OVERDUE'}
        </span>
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function OrganizerLoansPage() {
  const queryClient = useQueryClient();
  const [rejectTarget, setRejectTarget] = useState<Loan | null>(null);
  const [approvingId, setApprovingId]   = useState<string | null>(null);

  const { data: loans = [], isLoading } = useQuery<Loan[]>({
    queryKey: ['organizer-loans'],
    queryFn: () => apiGet('/organizer/loans'),
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const pending = loans.filter((l) => l.status === 'PENDING');
  const active  = loans.filter((l) => l.status === 'ACTIVE');

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/organizer/loans/${id}/approve`, {}),
    onMutate: (id) => setApprovingId(id),
    onSuccess: () => {
      toast.success('Loan approved — M-Pesa B2C disbursement initiated');
      // Optimistic: remove from list
      queryClient.setQueryData<Loan[]>(['organizer-loans'], (old = []) =>
        old.map((l) => l.id === approvingId ? { ...l, status: 'ACTIVE' } : l),
      );
      queryClient.invalidateQueries({ queryKey: ['organizer-loans'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Approval failed'),
    onSettled: () => setApprovingId(null),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiPost(`/organizer/loans/${id}/reject`, { reason }),
    onSuccess: () => {
      toast.success('Loan rejected — member notified via WhatsApp');
      // Optimistic remove
      queryClient.setQueryData<Loan[]>(['organizer-loans'], (old = []) =>
        old.filter((l) => l.id !== rejectTarget?.id),
      );
      queryClient.invalidateQueries({ queryKey: ['organizer-loans'] });
      setRejectTarget(null);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Rejection failed'),
  });

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header">
        <div className="flex items-center gap-3">
          <h1 className="page-title">Loan Requests</h1>
          {!isLoading && pending.length > 0 && (
            <span className="inline-flex items-center justify-center h-6 min-w-6 px-1.5 rounded-full bg-amber-500 text-white text-xs font-bold">
              {pending.length}
            </span>
          )}
        </div>
        <p className="page-subtitle">Approve or reject pending loan requests · B2C auto-disburses on approval</p>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[1,2].map(i => <Sk key={i} className="h-56" />)}
        </div>
      ) : (
        <div className="space-y-8">
          {/* Pending queue */}
          <div>
            <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-2">
              <Clock className="h-3.5 w-3.5" />
              Pending ({pending.length})
            </h2>
            {pending.length === 0 ? (
              <div className="flex flex-col items-center py-12 text-center bg-white rounded-xl border border-gray-100">
                <CheckCircle2 className="h-8 w-8 text-emerald-300 mb-2" />
                <p className="text-sm font-medium text-gray-400">No pending loan requests</p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-4">
                {pending.map((loan) => (
                  <PendingCard key={loan.id} loan={loan}
                    onApprove={(id) => approveMutation.mutate(id)}
                    onReject={(l) => setRejectTarget(l)}
                    approvingId={approvingId} />
                ))}
              </div>
            )}
          </div>

          {/* Active loans */}
          {active.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-2">
                <TrendingUp className="h-3.5 w-3.5" />
                Active loans ({active.length})
              </h2>
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                {active.map((loan) => <ActiveLoanRow key={loan.id} loan={loan} />)}
              </div>
            </div>
          )}
        </div>
      )}

      {rejectTarget && (
        <RejectModal
          loan={rejectTarget}
          onClose={() => setRejectTarget(null)}
          onConfirm={(reason) => rejectMutation.mutate({ id: rejectTarget.id, reason })}
          loading={rejectMutation.isPending}
        />
      )}
    </div>
  );
}