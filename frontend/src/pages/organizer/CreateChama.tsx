import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import {
  ChevronRight, ChevronLeft, Building2, Settings2,
  Eye, CheckCircle2, Loader2, AlertCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { apiPost } from '@/lib/api';
import { formatMoney, parseMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { GroupType } from '@/types';

// ─── Schemas per step ─────────────────────────────────────────────────────────
const step1Schema = z.object({
  name:        z.string().min(3, 'Name must be at least 3 characters'),
  type:        z.enum(['MGR', 'WELFARE', 'CUSTOM']),
  description: z.string().optional(),
});

const step2Schema = z.object({
  contributionAmount: z.string()
    .min(1, 'Amount required')
    .refine((v) => parseFloat(v) >= 100, 'Minimum contribution is KES 100'),
  cycleDuration: z.enum(['7', '14', '30', 'custom']),
  customDays:    z.string().optional(),
});

type Step1 = z.infer<typeof step1Schema>;
type Step2 = z.infer<typeof step2Schema>;

// ─── Step progress indicator ──────────────────────────────────────────────────
function StepProgress({ current, total }: { current: number; total: number }) {
  const steps = [
    { n: 1, label: 'Details' },
    { n: 2, label: 'Rules' },
    { n: 3, label: 'Review' },
  ];
  return (
    <div className="flex items-center gap-0 mb-8">
      {steps.map(({ n, label }, i) => (
        <div key={n} className="flex items-center">
          <div className="flex flex-col items-center">
            <div className={cn(
              'w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all',
              n < current  ? 'bg-emerald-500 text-white' :
              n === current ? 'text-white shadow-lg' : 'bg-gray-100 text-gray-400',
            )}
              style={n === current ? { background: 'var(--primary)' } : {}}>
              {n < current ? <CheckCircle2 className="h-4 w-4" /> : n}
            </div>
            <span className={cn(
              'text-[10px] font-medium mt-1 whitespace-nowrap',
              n === current ? 'text-gray-800' : 'text-gray-400',
            )}>{label}</span>
          </div>
          {i < steps.length - 1 && (
            <div className={cn('flex-1 h-px w-16 mb-4 mx-1 transition-all', n < current ? 'bg-emerald-400' : 'bg-gray-200')} />
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Type selector ────────────────────────────────────────────────────────────
const TYPE_OPTIONS: { value: GroupType; label: string; desc: string; icon: string }[] = [
  { value: 'MGR',     label: 'Merry-Go-Round', icon: '🔄',
    desc: 'Members contribute each cycle. The pot rotates to one recipient per round.' },
  { value: 'WELFARE', label: 'Welfare Fund',   icon: '🛡️',
    desc: 'Members contribute to a pool. Payouts on hardship requests.' },
  { value: 'CUSTOM',  label: 'Custom',         icon: '⚙️',
    desc: 'Investment clubs, table banking, or any flexible arrangement.' },
];

function TypeCard({
  opt, selected, onSelect,
}: { opt: (typeof TYPE_OPTIONS)[number]; selected: boolean; onSelect: () => void }) {
  return (
    <button type="button" onClick={onSelect}
      className={cn(
        'w-full text-left p-4 rounded-xl border-2 transition-all',
        selected ? 'border-[var(--primary)] bg-[var(--primary)]/5' : 'border-gray-100 bg-white hover:border-gray-200',
      )}>
      <div className="flex items-center gap-3">
        <span className="text-2xl flex-shrink-0">{opt.icon}</span>
        <div className="min-w-0">
          <p className={cn('text-sm font-semibold', selected ? 'text-[var(--primary)]' : 'text-gray-800')}>
            {opt.label}
          </p>
          <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{opt.desc}</p>
        </div>
        <div className={cn(
          'w-4 h-4 rounded-full border-2 flex-shrink-0 ml-auto flex items-center justify-center',
          selected ? 'border-[var(--primary)]' : 'border-gray-300',
        )}>
          {selected && <div className="w-2 h-2 rounded-full" style={{ background: 'var(--primary)' }} />}
        </div>
      </div>
    </button>
  );
}

function inputCls(err?: boolean) {
  return cn(
    'w-full px-3 py-2.5 rounded-xl border text-sm bg-white placeholder:text-gray-400',
    'focus:outline-none focus:ring-2 focus:border-transparent transition-all',
    err ? 'border-red-300 focus:ring-red-400' : 'border-gray-200 focus:ring-[var(--primary)]',
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function CreateChamaPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);

  // Form state held across steps
  const [step1Data, setStep1Data] = useState<Step1>({ name: '', type: 'MGR', description: '' });
  const [step2Data, setStep2Data] = useState<Step2>({ contributionAmount: '', cycleDuration: '30' });

  // Step 1
  const form1 = useForm<Step1>({
    resolver: zodResolver(step1Schema),
    defaultValues: step1Data,
  });

  // Step 2
  const form2 = useForm<Step2>({
    resolver: zodResolver(step2Schema),
    defaultValues: step2Data,
  });

  const cycleDuration = form2.watch('cycleDuration');

  function resolvedDays(): number {
    if (step2Data.cycleDuration === 'custom') return parseInt(step2Data.customDays ?? '30') || 30;
    return parseInt(step2Data.cycleDuration);
  }

  const mutation = useMutation({
    mutationFn: () => apiPost('/groups', {
      name:               step1Data.name,
      type:               step1Data.type,
      description:        step1Data.description || undefined,
      contributionAmount: step2Data.contributionAmount,
      cycleDuration:      resolvedDays(),
    }),
    onSuccess: () => {
      toast.success('Chama submitted! Awaiting SACCO Admin approval.', { duration: 5000 });
      navigate('/organizer/groups');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Failed to create chama'),
  });

  // ── Step content ─────────────────────────────────────────────────────────
  function Step1Content() {
    return (
      <form onSubmit={form1.handleSubmit((d) => { setStep1Data(d); setStep(2); })}>
        <div className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Chama name <span className="text-red-400">*</span>
            </label>
            <input {...form1.register('name')} placeholder="e.g. Tuesday Tech Fund"
              className={inputCls(!!form1.formState.errors.name)} />
            {form1.formState.errors.name && (
              <p className="mt-1 text-xs text-red-600">{form1.formState.errors.name.message}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Chama type <span className="text-red-400">*</span>
            </label>
            <div className="space-y-2">
              {TYPE_OPTIONS.map((opt) => (
                <TypeCard key={opt.value} opt={opt}
                  selected={form1.watch('type') === opt.value}
                  onSelect={() => form1.setValue('type', opt.value)} />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Description <span className="text-gray-400 font-normal text-xs">(optional)</span>
            </label>
            <textarea {...form1.register('description')} rows={2}
              placeholder="Brief description of the group's purpose…"
              className={cn(inputCls(), 'resize-none')} />
          </div>
        </div>

        <div className="flex justify-end mt-6">
          <button type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 transition-all"
            style={{ background: 'var(--primary)' }}>
            Next: Contribution rules <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </form>
    );
  }

  function Step2Content() {
    const CYCLE_OPTIONS = [
      { value: '7',  label: 'Weekly',     desc: 'Every 7 days' },
      { value: '14', label: 'Fortnightly',desc: 'Every 14 days' },
      { value: '30', label: 'Monthly',    desc: 'Every 30 days' },
      { value: 'custom', label: 'Custom', desc: 'Set exact number of days' },
    ];

    return (
      <form onSubmit={form2.handleSubmit((d) => { setStep2Data(d); setStep(3); })}>
        <div className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Contribution amount (KES) <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-gray-400">KES</span>
              <input {...form2.register('contributionAmount')} type="number" inputMode="decimal"
                step="0.01" min="100" placeholder="1000"
                className={cn(inputCls(!!form2.formState.errors.contributionAmount), 'pl-12 font-amount')} />
            </div>
            {form2.formState.errors.contributionAmount && (
              <p className="mt-1 text-xs text-red-600">{form2.formState.errors.contributionAmount.message}</p>
            )}
            <p className="mt-1 text-xs text-gray-400">Minimum KES 100 per cycle</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Cycle duration</label>
            <div className="grid grid-cols-2 gap-2">
              {CYCLE_OPTIONS.map((opt) => (
                <button key={opt.value} type="button"
                  onClick={() => form2.setValue('cycleDuration', opt.value as any)}
                  className={cn(
                    'p-3 rounded-xl border-2 text-left transition-all',
                    form2.watch('cycleDuration') === opt.value
                      ? 'border-[var(--primary)] bg-[var(--primary)]/5'
                      : 'border-gray-100 bg-white hover:border-gray-200',
                  )}>
                  <p className={cn('text-sm font-semibold', form2.watch('cycleDuration') === opt.value ? 'text-[var(--primary)]' : 'text-gray-800')}>
                    {opt.label}
                  </p>
                  <p className="text-xs text-gray-400">{opt.desc}</p>
                </button>
              ))}
            </div>

            {cycleDuration === 'custom' && (
              <div className="mt-3">
                <label className="block text-xs text-gray-500 mb-1">Number of days</label>
                <input {...form2.register('customDays')} type="number" inputMode="numeric"
                  min="1" max="365" placeholder="e.g. 21"
                  className={inputCls(!!form2.formState.errors.customDays)} />
              </div>
            )}
          </div>

          {step1Data.type === 'MGR' && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-purple-50 border border-purple-100 text-xs text-purple-700">
              <AlertCircle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
              <span>
                For MGR chamas, the pot rotation order is assigned automatically when members join.
                You can reorder it after the chama is approved.
              </span>
            </div>
          )}
        </div>

        <div className="flex gap-3 mt-6">
          <button type="button" onClick={() => setStep(1)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 bg-white hover:bg-gray-50 transition-colors">
            <ChevronLeft className="h-4 w-4" /> Back
          </button>
          <button type="submit"
            className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 transition-all"
            style={{ background: 'var(--primary)' }}>
            Review & submit <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </form>
    );
  }

  function Step3Content() {
    const typeOpt = TYPE_OPTIONS.find((t) => t.value === step1Data.type);
    const days = resolvedDays();
    const cycleLabel = days === 7 ? 'Weekly' : days === 14 ? 'Fortnightly' : days === 30 ? 'Monthly' : `${days} days`;

    return (
      <div>
        <div className="bg-gray-50 rounded-xl border border-gray-100 p-5 mb-5 space-y-4">
          <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide text-xs">Review your chama</h3>

          <div className="space-y-3">
            {[
              { label: 'Name',         value: step1Data.name },
              { label: 'Type',         value: `${typeOpt?.icon} ${typeOpt?.label}` },
              { label: 'Contribution', value: formatMoney(step2Data.contributionAmount) },
              { label: 'Cycle',        value: cycleLabel },
            ].map(({ label, value }) => (
              <div key={label} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                <span className="text-xs text-gray-500">{label}</span>
                <span className="text-sm font-semibold text-gray-800">{value}</span>
              </div>
            ))}
            {step1Data.description && (
              <div className="pt-1">
                <p className="text-xs text-gray-500 mb-1">Description</p>
                <p className="text-sm text-gray-700">{step1Data.description}</p>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-amber-50 border border-amber-100 mb-5 text-xs text-amber-700">
          <AlertCircle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
          <span>
            After submitting, this chama will be in <strong>Pending</strong> state until your
            SACCO Admin approves it. You'll receive a WhatsApp notification once approved.
          </span>
        </div>

        <div className="flex gap-3">
          <button type="button" onClick={() => setStep(2)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 bg-white hover:bg-gray-50 transition-colors">
            <ChevronLeft className="h-4 w-4" /> Back
          </button>
          <button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending}
            className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 transition-all disabled:opacity-50"
            style={{ background: 'var(--primary)' }}>
            {mutation.isPending
              ? <><Loader2 className="h-4 w-4 animate-spin" />Submitting…</>
              : <><CheckCircle2 className="h-4 w-4" />Submit for approval</>}
          </button>
        </div>
      </div>
    );
  }

  const STEPS = [
    { icon: Building2, label: 'Chama details' },
    { icon: Settings2, label: 'Contribution rules' },
    { icon: Eye,       label: 'Review' },
  ];

  return (
    <div className="page-container max-w-lg animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Create Chama</h1>
        <p className="page-subtitle">3 steps to launch your savings group</p>
      </div>

      <StepProgress current={step} total={3} />

      {/* Step card */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-center gap-3 mb-5">
          {(() => {
            const s = STEPS[step - 1];
            const Icon = s.icon;
            return (
              <>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                  style={{ background: 'var(--primary)18' }}>
                  <Icon className="h-4.5 w-4.5" style={{ color: 'var(--primary)' }} />
                </div>
                <h2 className="font-semibold text-gray-800">{s.label}</h2>
              </>
            );
          })()}
        </div>

        {step === 1 && <Step1Content />}
        {step === 2 && <Step2Content />}
        {step === 3 && <Step3Content />}
      </div>
    </div>
  );
}