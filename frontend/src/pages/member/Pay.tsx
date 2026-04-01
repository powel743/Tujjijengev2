import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Smartphone, CreditCard, Loader2, CheckCircle2,
  XCircle, AlertCircle, RefreshCw, Phone, ChevronDown,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { apiGet, apiPost } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { parseMoney, formatMoney, addMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Member, CardInitializeResponse, StkPushResponse, Group } from '@/types';

type Tab = 'mpesa' | 'card';
type StkState = 'idle' | 'waiting' | 'success' | 'timeout' | 'failed';

const STK_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 5_000;

const mpesaSchema = z.object({
  phone: z.string().min(1, 'Phone required').refine(
    (v) => /^(254|0)[17]\d{8}$/.test(v.replace(/\s/g, '')),
    'Enter a valid Kenyan phone number',
  ),
  amount: z.string().min(1, 'Amount required').refine(
    (v) => !isNaN(Number(v)) && Number(v) >= 10,
    'Minimum KES 10',
  ),
  groupId: z.string().min(1, 'Select a chama'),
});

const cardSchema = z.object({
  amount: z.string().min(1, 'Amount required').refine(
    (v) => !isNaN(Number(v)) && Number(v) >= 10,
    'Minimum KES 10',
  ),
  email: z.string().email('Enter a valid email'),
  groupId: z.string().min(1, 'Select a chama'),
});

type MpesaForm = z.infer<typeof mpesaSchema>;
type CardForm  = z.infer<typeof cardSchema>;

function calcFee(amount: string) {
  const a = parseMoney(amount);
  if (a.isZero()) return { fee: '0.00', total: '0.00' };
  let fee = a.times('0.015');
  if (a.greaterThan('2500')) fee = fee.plus('100');
  if (fee.greaterThan('1000')) fee = parseMoney('1000');
  return { fee: fee.toFixed(2), total: addMoney(a, fee).toFixed(2) };
}

function inputCls(err: boolean) {
  return cn(
    'w-full px-3 py-2.5 rounded-lg border text-sm font-sans bg-white',
    'placeholder:text-gray-400 text-gray-900',
    'focus:outline-none focus:ring-2 focus:border-transparent transition-all',
    err ? 'border-red-300 focus:ring-red-400' : 'border-gray-200 focus:ring-[var(--primary)]',
  );
}

export default function PayPage() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const [tab, setTab]           = useState<Tab>('mpesa');
  const [stkState, setStkState] = useState<StkState>('idle');
  const [secondsLeft, setSeconds] = useState(60);
  const [prevBalance, setPrevBalance] = useState<string | null>(null);
  const timeoutRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const defaultGroupId = searchParams.get('groupId') ?? '';

  const { data: member } = useQuery<Member>({
    queryKey: ['member', user?.id],
    queryFn: () => apiGet(`/members/${user?.id}`),
    enabled: !!user?.id,
    refetchInterval: stkState === 'waiting' ? POLL_INTERVAL_MS : false,
  });

  const { data: memberships } = useQuery<any>({
    queryKey: ['me'],
    queryFn: () => apiGet('/auth/me'),
    staleTime: 60_000,
  });
  const groups: Group[] = memberships?.memberships?.map((m: any) => ({ id: m.groupId, name: m.group?.name, type: m.group?.type })) ?? [];

  const mpesaForm = useForm<MpesaForm>({
    resolver: zodResolver(mpesaSchema),
    defaultValues: { phone: user?.phone ?? '', amount: '', groupId: defaultGroupId },
  });
  const cardForm = useForm<CardForm>({
    resolver: zodResolver(cardSchema),
    defaultValues: { amount: '', email: user?.email ?? '', groupId: defaultGroupId },
  });

  const cardAmount = cardForm.watch('amount');
  const { fee, total } = calcFee(cardAmount);

  // Detect balance increase -> payment confirmed
  useEffect(() => {
    if (stkState !== 'waiting' || !member) return;
    if (prevBalance === null) { setPrevBalance(member.walletBalance); return; }
    const gained = parseMoney(member.walletBalance).minus(parseMoney(prevBalance));
    if (gained.isPositive() && !gained.isZero()) {
      clearTimers();
      setStkState('success');
      toast.success(`Payment received! ${formatMoney(gained)} credited.`);
      queryClient.invalidateQueries({ queryKey: ['member'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
    }
  }, [member?.walletBalance]);

  useEffect(() => () => clearTimers(), []);

  function clearTimers() {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (countdownRef.current) clearInterval(countdownRef.current);
  }

  function startTimers() {
    setSeconds(60);
    countdownRef.current = setInterval(() => {
      setSeconds((s) => {
        if (s <= 1) { clearTimers(); setStkState('timeout'); return 0; }
        return s - 1;
      });
    }, 1000);
  }

  function reset() {
    clearTimers();
    setStkState('idle');
    setPrevBalance(null);
    mpesaForm.reset({ phone: user?.phone ?? '', amount: '', groupId: defaultGroupId });
  }

  const stkMutation = useMutation({
    mutationFn: (d: MpesaForm) => {
      const phone = d.phone.startsWith('0') ? '254' + d.phone.slice(1) : d.phone;
      return apiPost<StkPushResponse>('/payments/mpesa/stk', { amount: d.amount, phone, groupId: d.groupId });
    },
    onSuccess: () => {
      setPrevBalance(member?.walletBalance ?? null);
      setStkState('waiting');
      startTimers();
    },
    onError: (err: any) => {
      const code = err?.response?.data?.code;
      toast.error(
        code === 'MPESA_CREDENTIALS_MISSING'
          ? 'M-Pesa not configured for this SACCO. Contact your admin.'
          : err?.response?.data?.message ?? 'Failed to send STK Push.',
      );
      setStkState('failed');
    },
  });

  const cardMutation = useMutation({
    mutationFn: (d: CardForm) =>
      apiPost<CardInitializeResponse>('/payments/card/initialize', { amount: d.amount, groupId: d.groupId, email: d.email }),
    onSuccess: (res) => { window.location.href = res.authorizationUrl; },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Failed to initialise card payment.'),
  });

  return (
    <div className="page-container max-w-lg mx-auto animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Make Payment</h1>
        <p className="page-subtitle">
          Wallet balance:{' '}
          <span className="font-amount font-semibold text-gray-700">{formatMoney(member?.walletBalance)}</span>
        </p>
      </div>

      {/* Tabs */}
      <div className="flex bg-gray-100 rounded-xl p-1 mb-6">
        {([{ key: 'mpesa', label: 'M-Pesa', icon: Smartphone }, { key: 'card', label: 'Card', icon: CreditCard }] as const).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => { setTab(key); reset(); }}
            className={cn(
              'flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all',
              tab === key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700',
            )}
          >
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">

        {/* ── M-Pesa Tab ─────────────────────────────────────────────── */}
        {tab === 'mpesa' && (
          <>
            {stkState === 'waiting' && (
              <div className="flex flex-col items-center py-8 gap-4 animate-fade-in">
                <div className="relative">
                  <div className="w-16 h-16 rounded-full border-4 border-gray-100 flex items-center justify-center">
                    <Smartphone className="h-7 w-7 text-gray-400" />
                  </div>
                  <div className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-amber-400 flex items-center justify-center animate-pulse">
                    <span className="text-[9px] font-bold text-white">{secondsLeft}</span>
                  </div>
                </div>
                <div className="text-center">
                  <p className="font-semibold text-gray-900">Check your phone</p>
                  <p className="text-sm text-gray-500 mt-1">Enter your M-Pesa PIN to complete payment</p>
                  <p className="text-xs text-gray-400 mt-2">Request expires in {secondsLeft}s</p>
                </div>
                <button onClick={reset} className="text-sm text-gray-400 hover:text-gray-600 underline underline-offset-2">Cancel</button>
              </div>
            )}

            {['success', 'timeout', 'failed'].includes(stkState) && (
              <div className={cn(
                'rounded-xl border p-6 flex flex-col items-center gap-3 animate-fade-in',
                stkState === 'success' ? 'bg-emerald-50 border-emerald-100' :
                stkState === 'timeout' ? 'bg-amber-50 border-amber-100' : 'bg-red-50 border-red-100',
              )}>
                {stkState === 'success'
                  ? <CheckCircle2 className="h-10 w-10 text-emerald-500" />
                  : <XCircle className={cn('h-10 w-10', stkState === 'timeout' ? 'text-amber-500' : 'text-red-500')} />
                }
                <div className="text-center">
                  <p className="font-semibold text-gray-900">
                    {stkState === 'success' ? 'Payment received!' : stkState === 'timeout' ? 'Payment not received' : 'Payment failed'}
                  </p>
                  <p className="text-sm text-gray-500 mt-1">
                    {stkState === 'success'
                      ? 'Your wallet has been credited.'
                      : stkState === 'timeout'
                      ? 'Request timed out. Check M-Pesa messages before retrying.'
                      : 'Cancelled or declined. No money was deducted.'}
                  </p>
                </div>
                <button onClick={reset} className="text-sm font-medium underline underline-offset-2" style={{ color: 'var(--primary)' }}>
                  {stkState === 'success' ? 'Make another payment' : 'Try again'}
                </button>
              </div>
            )}

            {['idle', 'sending'].includes(stkState) && (
              <form onSubmit={mpesaForm.handleSubmit((d) => stkMutation.mutate(d))} className="space-y-4" noValidate>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">M-Pesa phone number</label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <input {...mpesaForm.register('phone')} type="tel" inputMode="tel" placeholder="0712 345 678"
                      className={cn(inputCls(!!mpesaForm.formState.errors.phone), 'pl-9')} />
                  </div>
                  {mpesaForm.formState.errors.phone && <p className="mt-1 text-xs text-red-600">{mpesaForm.formState.errors.phone.message}</p>}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Amount (KES)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-500">KES</span>
                    <input {...mpesaForm.register('amount')} type="number" inputMode="numeric" min="10" placeholder="0.00"
                      className={cn(inputCls(!!mpesaForm.formState.errors.amount), 'pl-12 font-amount')} />
                  </div>
                  {mpesaForm.formState.errors.amount && <p className="mt-1 text-xs text-red-600">{mpesaForm.formState.errors.amount.message}</p>}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Chama</label>
                  <div className="relative">
                    <select {...mpesaForm.register('groupId')}
                      className={cn(inputCls(!!mpesaForm.formState.errors.groupId), 'appearance-none pr-8')}>
                      <option value="">Select a chama…</option>
                      {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.type})</option>)}
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                  </div>
                  {mpesaForm.formState.errors.groupId && <p className="mt-1 text-xs text-red-600">{mpesaForm.formState.errors.groupId.message}</p>}
                </div>

                <div className="flex gap-2.5 p-3 rounded-lg bg-blue-50 border border-blue-100 text-xs text-blue-700">
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                  <span>An M-Pesa prompt will be sent to your phone. Enter your PIN within 60 seconds. No charges until you confirm.</span>
                </div>

                <button type="submit" disabled={stkMutation.isPending}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
                  style={{ background: 'var(--primary)' }}>
                  {stkMutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Sending…</> : <><Smartphone className="h-4 w-4" />Send STK Push</>}
                </button>
              </form>
            )}
          </>
        )}

        {/* ── Card Tab ───────────────────────────────────────────────── */}
        {tab === 'card' && (
          <form onSubmit={cardForm.handleSubmit((d) => cardMutation.mutate(d))} className="space-y-4" noValidate>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Amount (KES)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-500">KES</span>
                <input {...cardForm.register('amount')} type="number" inputMode="numeric" min="10" placeholder="0.00"
                  className={cn(inputCls(!!cardForm.formState.errors.amount), 'pl-12 font-amount')} />
              </div>
              {cardForm.formState.errors.amount && <p className="mt-1 text-xs text-red-600">{cardForm.formState.errors.amount.message}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Email (for receipt)</label>
              <input {...cardForm.register('email')} type="email" autoComplete="email" placeholder="jane@example.com"
                className={inputCls(!!cardForm.formState.errors.email)} />
              {cardForm.formState.errors.email && <p className="mt-1 text-xs text-red-600">{cardForm.formState.errors.email.message}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Chama</label>
              <div className="relative">
                <select {...cardForm.register('groupId')} className={cn(inputCls(!!cardForm.formState.errors.groupId), 'appearance-none pr-8')}>
                  <option value="">Select a chama…</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.type})</option>)}
                </select>
                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
              </div>
              {cardForm.formState.errors.groupId && <p className="mt-1 text-xs text-red-600">{cardForm.formState.errors.groupId.message}</p>}
            </div>

            {cardAmount && Number(cardAmount) >= 10 && (
              <div className="rounded-lg bg-gray-50 border border-gray-100 divide-y divide-gray-100 text-sm animate-fade-in">
                {[
                  { label: 'Amount', val: `KES ${Number(cardAmount).toLocaleString('en-KE', { minimumFractionDigits: 2 })}` },
                  { label: 'Paystack fee (1.5%)', val: `KES ${Number(fee).toLocaleString('en-KE', { minimumFractionDigits: 2 })}` },
                ].map(({ label, val }) => (
                  <div key={label} className="flex justify-between px-3 py-2 text-gray-600">
                    <span>{label}</span><span className="font-amount">{val}</span>
                  </div>
                ))}
                <div className="flex justify-between px-3 py-2 font-semibold text-gray-900">
                  <span>Total charged</span>
                  <span className="font-amount">KES {Number(total).toLocaleString('en-KE', { minimumFractionDigits: 2 })}</span>
                </div>
              </div>
            )}

            <button type="submit" disabled={cardMutation.isPending}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
              style={{ background: 'var(--primary)' }}>
              {cardMutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Redirecting…</> : <><CreditCard className="h-4 w-4" />Pay with Card</>}
            </button>
            <p className="text-center text-xs text-gray-400">Powered by Paystack · Secure hosted payment page</p>
          </form>
        )}
      </div>

      {/* Paybill instructions */}
      <div className="mt-4 p-4 rounded-xl bg-gray-50 border border-gray-100">
        <p className="text-xs font-semibold text-gray-600 mb-1">Pay via M-Pesa Paybill menu</p>
        <p className="text-xs text-gray-500 leading-relaxed">
          Dial <strong>*334#</strong> → Lipa na M-Pesa → Pay Bill → Enter SACCO Paybill → Account: your member number (e.g. <strong>ACC-001</strong>)
        </p>
      </div>
    </div>
  );
}