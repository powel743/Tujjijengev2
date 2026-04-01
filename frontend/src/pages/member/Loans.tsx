import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Landmark, AlertCircle, CheckCircle2, Loader2,
  ChevronDown, TrendingUp, Clock, XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { apiGet, apiPost } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { parseMoney, formatMoney, getMaxLoanAmount } from '@/lib/money';
import { formatDate, isOverdue } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Member, ReputationScore, Loan, Group } from '@/types';

const BADGE_CONFIG = {
  BRONZE:   { emoji: '🥉', label: 'Bronze', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
  SILVER:   { emoji: '🥈', label: 'Silver', color: 'text-gray-500',  bg: 'bg-gray-100', border: 'border-gray-300' },
  GOLD:     { emoji: '🥇', label: 'Gold',   color: 'text-amber-500', bg: 'bg-amber-50', border: 'border-amber-300' },
  PLATINUM: { emoji: '💎', label: 'Platinum', color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-200' },
} as const;

const STATUS_CONFIG: Record<string, string> = {
  PENDING:   'chip-pending',
  ACTIVE:    'bg-blue-50 text-blue-700 border border-blue-200',
  PAID:      'chip-paid',
  DEFAULTED: 'chip-unpaid',
  REJECTED:  'bg-gray-100 text-gray-500 border border-gray-200',
};

function inputCls(err: boolean) {
  return cn(
    'w-full px-3 py-2.5 rounded-lg border text-sm font-sans bg-white',
    'placeholder:text-gray-400 text-gray-900',
    'focus:outline-none focus:ring-2 focus:border-transparent transition-all',
    err ? 'border-red-300 focus:ring-red-400' : 'border-gray-200 focus:ring-[var(--primary)]',
  );
}

export default function LoansPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const [showForm, setShowForm] = useState(false);

  const { data: member } = useQuery<Member>({
    queryKey: ['member', user?.id],
    queryFn: () => apiGet(`/members/${user?.id}`),
    enabled: !!user?.id,
  });

  const { data: score } = useQuery<ReputationScore>({
    queryKey: ['score', user?.id],
    queryFn: () => apiGet(`/members/${user?.id}/score`),
    enabled: !!user?.id,
    staleTime: 60_000,
  });

  const { data: me } = useQuery<any>({
    queryKey: ['me'],
    queryFn: () => apiGet('/auth/me'),
    staleTime: 60_000,
  });

  const loans: Loan[] = me?.loans ?? [];
  const activeLoan = loans.find((l) => l.status === 'ACTIVE');
  const groups: Group[] = me?.memberships?.map((m: any) => ({ id: m.groupId, name: m.group?.name, type: m.group?.type })) ?? [];

  const maxLoan = score && member
    ? getMaxLoanAmount(member.walletBalance, score.badge)
    : parseMoney('0');

  const loanSchema = z.object({
    amount: z
      .string()
      .min(1, 'Amount required')
      .refine((v) => !isNaN(Number(v)) && Number(v) > 0, 'Enter a valid amount')
      .refine((v) => parseMoney(v).lessThanOrEqualTo(maxLoan), `Maximum loan is ${formatMoney(maxLoan)}`),
    groupId: z.string().min(1, 'Select a chama'),
    description: z.string().optional(),
  });
  type LoanForm = z.infer<typeof loanSchema>;

  const form = useForm<LoanForm>({ resolver: zodResolver(loanSchema) });

  const loanMutation = useMutation({
    mutationFn: (d: LoanForm) => apiPost('/loans/request', d),
    onSuccess: () => {
      toast.success('Loan request submitted! Your organizer will review it shortly.');
      queryClient.invalidateQueries({ queryKey: ['me'] });
      setShowForm(false);
      form.reset();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Failed to submit loan request.'),
  });

  const badge = score?.badge ?? 'BRONZE';
  const badgeCfg = BADGE_CONFIG[badge];

  return (
    <div className="page-container max-w-2xl animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Loans</h1>
        <p className="page-subtitle">Request and manage your chama loans</p>
      </div>

      {/* Eligibility card */}
      <div className={cn('rounded-xl border p-5 mb-6', badgeCfg.bg, badgeCfg.border)}>
        <div className="flex items-center gap-4">
          <span className="text-4xl">{badgeCfg.emoji}</span>
          <div className="flex-1 min-w-0">
            <p className={cn('text-sm font-semibold', badgeCfg.color)}>{badgeCfg.label} member</p>
            <p className="text-xs text-gray-500 mt-0.5">
              Score: <strong>{score?.score ?? '–'}</strong>/1000 ·
              Multiplier: <strong>{score?.loanMultiplier ?? '–'}×</strong>
            </p>
          </div>
          <div className="text-right flex-shrink-0">
            <p className="text-xs text-gray-500">Max loan</p>
            <p className="font-amount font-bold text-lg text-gray-900">{formatMoney(maxLoan)}</p>
          </div>
        </div>
        {badge === 'BRONZE' && (
          <div className="mt-3 flex gap-2 text-xs text-amber-700 bg-amber-100/60 rounded-lg px-3 py-2 border border-amber-200">
            <AlertCircle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
            <span>Pay on time for 3+ months to reach Silver and unlock a higher loan limit.</span>
          </div>
        )}
      </div>

      {/* Active loan */}
      {activeLoan && (
        <div className="bg-white rounded-xl border border-blue-100 shadow-sm p-5 mb-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-gray-800 text-sm">Active Loan</h2>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">ACTIVE</span>
          </div>
          <div className="grid grid-cols-2 gap-3 mb-4">
            {[
              { label: 'Principal', val: formatMoney(activeLoan.principal) },
              { label: 'Interest',  val: formatMoney(activeLoan.interest) },
              { label: 'Repaid',    val: formatMoney(activeLoan.amountRepaid) },
              { label: 'Outstanding', val: formatMoney(activeLoan.outstandingBalance) },
            ].map(({ label, val }) => (
              <div key={label}>
                <p className="text-[10px] text-gray-400 uppercase tracking-wide">{label}</p>
                <p className="font-amount font-semibold text-gray-900 text-sm">{val}</p>
              </div>
            ))}
          </div>

          {/* Repayment progress */}
          {(() => {
            const total = parseMoney(activeLoan.totalDue);
            const repaid = parseMoney(activeLoan.amountRepaid);
            const pct = total.isZero() ? 0 : Math.round(repaid.dividedBy(total).times(100).toNumber());
            return (
              <>
                <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                  <span>Repayment progress</span><span>{pct}%</span>
                </div>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: 'var(--secondary)' }} />
                </div>
              </>
            );
          })()}

          <div className="mt-3 flex items-center gap-1.5 text-xs">
            {isOverdue(activeLoan.dueDate)
              ? <><XCircle className="h-3.5 w-3.5 text-red-500" /><span className="text-red-600 font-medium">Overdue — due {formatDate(activeLoan.dueDate)}</span></>
              : <><Clock className="h-3.5 w-3.5 text-gray-400" /><span className="text-gray-500">Due {formatDate(activeLoan.dueDate)}</span></>
            }
          </div>

          <p className="mt-3 text-xs text-amber-600 bg-amber-50 rounded-lg px-3 py-2 border border-amber-100">
            Repay your current loan before requesting a new one.
          </p>
        </div>
      )}

      {/* Loan request form */}
      {!activeLoan && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-800 text-sm">Request a loan</h2>
            <span className="text-xs text-gray-400">Max: <span className="font-amount font-medium text-gray-700">{formatMoney(maxLoan)}</span></span>
          </div>

          {!showForm ? (
            <button
              onClick={() => setShowForm(true)}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90"
              style={{ background: 'var(--primary)' }}
            >
              <Landmark className="h-4 w-4" /> Request Loan
            </button>
          ) : (
            <form onSubmit={form.handleSubmit((d) => loanMutation.mutate(d))} className="space-y-4" noValidate>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Amount (KES) <span className="text-gray-400">— max {formatMoney(maxLoan)}</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-500">KES</span>
                  <input {...form.register('amount')} type="number" inputMode="numeric" min="1"
                    max={maxLoan.toFixed(0)} placeholder="0.00"
                    className={cn(inputCls(!!form.formState.errors.amount), 'pl-12 font-amount')} />
                </div>
                {form.formState.errors.amount && <p className="mt-1 text-xs text-red-600">{form.formState.errors.amount.message}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Chama</label>
                <div className="relative">
                  <select {...form.register('groupId')} className={cn(inputCls(!!form.formState.errors.groupId), 'appearance-none pr-8')}>
                    <option value="">Select a chama…</option>
                    {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                </div>
                {form.formState.errors.groupId && <p className="mt-1 text-xs text-red-600">{form.formState.errors.groupId.message}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Purpose <span className="text-gray-400">(optional)</span></label>
                <textarea {...form.register('description')} rows={2} placeholder="e.g. School fees, medical emergency…"
                  className={cn(inputCls(false), 'resize-none')} />
              </div>

              <div className="flex gap-2">
                <button type="button" onClick={() => { setShowForm(false); form.reset(); }}
                  className="flex-1 py-2.5 rounded-lg text-sm font-semibold border border-gray-200 text-gray-700 hover:bg-gray-50 transition-all">
                  Cancel
                </button>
                <button type="submit" disabled={loanMutation.isPending}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90 disabled:opacity-60"
                  style={{ background: 'var(--primary)' }}>
                  {loanMutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Submitting…</> : 'Submit request'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Loan history */}
      {loans.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-gray-50">
            <h2 className="font-semibold text-gray-800 text-sm">Loan history</h2>
          </div>
          <div className="divide-y divide-gray-50">
            {loans.map((loan) => (
              <div key={loan.id} className="px-5 py-3.5 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-amount font-semibold text-gray-900 text-sm">{formatMoney(loan.principal)}</span>
                    <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full', STATUS_CONFIG[loan.status] ?? STATUS_CONFIG.REJECTED)}>
                      {loan.status}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400 mt-0.5">{formatDate(loan.requestedAt)}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-xs text-gray-500">Outstanding</p>
                  <p className="font-amount text-sm font-medium text-gray-700">{formatMoney(loan.outstandingBalance)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}