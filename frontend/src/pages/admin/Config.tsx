import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Eye, EyeOff, Loader2, CheckCircle2, XCircle,
  AlertCircle, Smartphone, CreditCard, Palette,
  Save, TestTube,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { apiGet, apiPatch, apiPost } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';

// ─── Schema ───────────────────────────────────────────────────────────────────
const configSchema = z.object({
  primaryColor:           z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Valid hex colour required'),
  secondaryColor:         z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Valid hex colour required'),
  mpesaPaybill:           z.string().optional(),
  mpesaConsumerKey:       z.string().optional(),
  mpesaConsumerSecret:    z.string().optional(),
  mpesaPasskey:           z.string().optional(),
  mpesaInitiatorName:     z.string().optional(),
  mpesaInitiatorPassword: z.string().optional(),
  mpesaB2CShortcode:      z.string().optional(),
  paystackPublicKey:      z.string().optional(),
  paystackSecretKey:      z.string().optional(),
});

type ConfigForm = z.infer<typeof configSchema>;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function inputCls(err?: boolean) {
  return cn(
    'w-full px-3 py-2.5 rounded-lg border text-sm font-sans bg-white',
    'placeholder:text-gray-400 text-gray-900',
    'focus:outline-none focus:ring-2 focus:border-transparent transition-all',
    err ? 'border-red-300 focus:ring-red-400' : 'border-gray-200 focus:ring-[var(--primary)]',
  );
}

interface SectionProps { title: string; icon: React.ReactNode; children: React.ReactNode; }
function Section({ title, icon, children }: SectionProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden mb-5">
      <div className="flex items-center gap-3 px-5 py-3.5 border-b border-gray-50 bg-gray-50/50">
        <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: 'var(--primary)18' }}>
          {icon}
        </div>
        <h2 className="text-sm font-semibold text-gray-800">{title}</h2>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

interface FieldProps { label: string; hint?: string; error?: string; required?: boolean; children: React.ReactNode; }
function Field({ label, hint, error, required, children }: FieldProps) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1.5">
        {label}{required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

function SecretField({
  label, hint, fieldName, register, errors, placeholder,
}: {
  label: string; hint?: string; fieldName: keyof ConfigForm;
  register: any; errors: any; placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label} hint={hint} error={errors[fieldName]?.message}>
      <div className="relative">
        <input
          {...register(fieldName)}
          type={show ? 'text' : 'password'}
          placeholder={placeholder ?? '••••••••'}
          className={cn(inputCls(!!errors[fieldName]), 'pr-10 font-mono text-xs')}
        />
        <button type="button" onClick={() => setShow(!show)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </Field>
  );
}

// ─── Test button ──────────────────────────────────────────────────────────────
type TestState = 'idle' | 'testing' | 'success' | 'failed';

function TestButton({ label, endpoint }: { label: string; endpoint: string }) {
  const [state, setState] = useState<TestState>('idle');

  async function runTest() {
    setState('testing');
    try {
      await apiPost(endpoint, {});
      setState('success');
      toast.success(`${label} connection successful`);
    } catch {
      setState('failed');
      toast.error(`${label} connection failed — check your credentials`);
    } finally {
      setTimeout(() => setState('idle'), 3000);
    }
  }

  return (
    <button type="button" onClick={runTest} disabled={state === 'testing'}
      className={cn(
        'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all',
        state === 'success' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
        state === 'failed'  ? 'bg-red-50 text-red-700 border-red-200' :
        'bg-white text-gray-600 border-gray-200 hover:bg-gray-50',
      )}>
      {state === 'testing' ? <Loader2 className="h-3 w-3 animate-spin" /> :
       state === 'success' ? <CheckCircle2 className="h-3 w-3" /> :
       state === 'failed'  ? <XCircle className="h-3 w-3" /> :
       <TestTube className="h-3 w-3" />}
      {state === 'testing' ? 'Testing…' : state === 'success' ? 'Connected' : state === 'failed' ? 'Failed' : `Test ${label}`}
    </button>
  );
}

// ─── Live colour preview ──────────────────────────────────────────────────────
function ColorPreview({ primary, secondary, name }: { primary: string; secondary: string; name: string }) {
  const isValidHex = (c: string) => /^#[0-9a-fA-F]{6}$/.test(c);
  const p = isValidHex(primary) ? primary : '#1E40AF';
  const s = isValidHex(secondary) ? secondary : '#10B981';

  return (
    <div className="rounded-xl border border-gray-100 overflow-hidden mt-2">
      <div className="px-4 py-3 text-white text-sm font-semibold flex items-center justify-between"
        style={{ background: p }}>
        <span>{name || 'Your SACCO'} — preview</span>
        <span className="text-white/60 text-xs">Live preview</span>
      </div>
      <div className="px-4 py-3 bg-white flex items-center gap-3">
        <div className="h-8 w-8 rounded-lg flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
          style={{ background: p }}>
          {(name || 'T')[0]}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-900">{name || 'Your SACCO'}</p>
          <div className="flex gap-1.5 mt-1">
            <span className="w-3 h-3 rounded-full border" style={{ background: p }} />
            <span className="w-3 h-3 rounded-full border" style={{ background: s }} />
            <span className="text-[10px] text-gray-400 ml-0.5">Brand colours</span>
          </div>
        </div>
        <button className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white flex-shrink-0"
          style={{ background: s }}>
          Pay Now
        </button>
      </div>
    </div>
  );
}

// ─── M-Pesa missing banner ────────────────────────────────────────────────────
function MpesaMissingBanner() {
  return (
    <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 mb-5">
      <AlertCircle className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5" />
      <div>
        <p className="text-sm font-semibold text-amber-800">M-Pesa not configured</p>
        <p className="text-xs text-amber-700 mt-0.5">
          Members cannot make STK Push payments until all 7 Daraja fields are saved.
          Complete the setup below.
        </p>
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function AdminConfigPage() {
  const queryClient = useQueryClient();
  const { setTenant, tenant } = useAuthStore();

  const { data: config, isLoading } = useQuery({
    queryKey: ['admin-config'],
    queryFn: () => apiGet<ConfigForm & { name?: string }>('/admin/config'),
    staleTime: 60_000,
  });

  const {
    register, handleSubmit, watch, reset,
    formState: { errors, isDirty },
  } = useForm<ConfigForm>({
    resolver: zodResolver(configSchema),
    defaultValues: {
      primaryColor: '#1E40AF',
      secondaryColor: '#10B981',
    },
  });

  // Populate form when data loads
  useEffect(() => {
    if (config) {
      reset({
        primaryColor:           config.primaryColor           ?? '#1E40AF',
        secondaryColor:         config.secondaryColor         ?? '#10B981',
        mpesaPaybill:           config.mpesaPaybill           ?? '',
        mpesaConsumerKey:       config.mpesaConsumerKey       ?? '',
        mpesaConsumerSecret:    config.mpesaConsumerSecret    ?? '',
        mpesaPasskey:           config.mpesaPasskey           ?? '',
        mpesaInitiatorName:     config.mpesaInitiatorName     ?? '',
        mpesaInitiatorPassword: config.mpesaInitiatorPassword ?? '',
        mpesaB2CShortcode:      config.mpesaB2CShortcode      ?? '',
        paystackPublicKey:      config.paystackPublicKey      ?? '',
        paystackSecretKey:      config.paystackSecretKey      ?? '',
      });
    }
  }, [config, reset]);

  const saveMutation = useMutation({
    mutationFn: (data: ConfigForm) => apiPatch('/admin/config', data),
    onSuccess: () => {
      toast.success('Configuration saved');
      queryClient.invalidateQueries({ queryKey: ['admin-config'] });
      // Update brand colours in Zustand immediately
      const vals = watch();
      if (tenant) {
        setTenant({ ...tenant, primaryColor: vals.primaryColor, secondaryColor: vals.secondaryColor });
      }
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Save failed'),
  });

  const primary   = watch('primaryColor');
  const secondary = watch('secondaryColor');

  const mpesaFields = [
    config?.mpesaPaybill, config?.mpesaConsumerKey, config?.mpesaConsumerSecret,
    config?.mpesaPasskey, config?.mpesaInitiatorName, config?.mpesaInitiatorPassword,
    config?.mpesaB2CShortcode,
  ];
  const mpesaMissing = !isLoading && mpesaFields.some((f) => !f);

  if (isLoading) {
    return (
      <div className="page-container max-w-2xl animate-fade-in">
        <div className="page-header"><h1 className="page-title">Configuration</h1></div>
        <div className="space-y-4">{[1,2,3].map(i => <Sk key={i} className="h-40" />)}</div>
      </div>
    );
  }

  function Sk({ className }: { className?: string }) {
    return <div className={cn('skeleton rounded-lg', className)} />;
  }

  return (
    <div className="page-container max-w-2xl animate-fade-in">
      <div className="page-header flex items-center justify-between">
        <div>
          <h1 className="page-title">Configuration</h1>
          <p className="page-subtitle">Branding, M-Pesa Daraja credentials, and Paystack keys</p>
        </div>
        <button
          type="button"
          onClick={handleSubmit((d) => saveMutation.mutate(d))}
          disabled={saveMutation.isPending || !isDirty}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90 disabled:opacity-50"
          style={{ background: 'var(--primary)' }}
        >
          {saveMutation.isPending
            ? <><Loader2 className="h-4 w-4 animate-spin" />Saving…</>
            : <><Save className="h-4 w-4" />Save changes</>}
        </button>
      </div>

      {mpesaMissing && <MpesaMissingBanner />}

      <form onSubmit={handleSubmit((d) => saveMutation.mutate(d))} noValidate>

        {/* ── Branding ───────────────────────────────────────────────── */}
        <Section title="Branding" icon={<Palette className="h-4 w-4" style={{ color: 'var(--primary)' }} />}>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <Field label="Primary colour" required error={errors.primaryColor?.message}
              hint="Main colour — nav bar, buttons">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-lg border border-gray-200 flex-shrink-0 shadow-sm transition-all"
                  style={{ background: /^#[0-9a-fA-F]{6}$/.test(primary) ? primary : '#e5e7eb' }} />
                <input {...register('primaryColor')} type="text" placeholder="#1E40AF"
                  className={cn(inputCls(!!errors.primaryColor), 'font-mono')} />
              </div>
            </Field>

            <Field label="Secondary colour" required error={errors.secondaryColor?.message}
              hint="Accent colour — progress bars, CTAs">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-lg border border-gray-200 flex-shrink-0 shadow-sm transition-all"
                  style={{ background: /^#[0-9a-fA-F]{6}$/.test(secondary) ? secondary : '#e5e7eb' }} />
                <input {...register('secondaryColor')} type="text" placeholder="#10B981"
                  className={cn(inputCls(!!errors.secondaryColor), 'font-mono')} />
              </div>
            </Field>
          </div>

          <ColorPreview primary={primary} secondary={secondary} name={config?.name ?? tenant?.name ?? ''} />
        </Section>

        {/* ── M-Pesa ─────────────────────────────────────────────────── */}
        <Section title="M-Pesa Daraja" icon={<Smartphone className="h-4 w-4 text-emerald-600" />}>
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-blue-50 border border-blue-100 text-xs text-blue-700 mb-4">
            <AlertCircle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
            <span>
              These credentials come from your SACCO's Safaricom Daraja account.
              All 7 fields are required for STK Push and B2C disbursements to work.
            </span>
          </div>

          <div className="space-y-4">
            <Field label="Paybill number" hint="e.g. 4067844 — members use this to pay via M-Pesa menu">
              <input {...register('mpesaPaybill')} type="text" inputMode="numeric"
                placeholder="4067844" className={cn(inputCls(), 'font-mono')} />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <SecretField label="Consumer Key" fieldName="mpesaConsumerKey"
                hint="OAuth2 Client ID from Daraja portal"
                register={register} errors={errors} placeholder="Enter Consumer Key…" />

              <SecretField label="Consumer Secret" fieldName="mpesaConsumerSecret"
                hint="OAuth2 Client Secret"
                register={register} errors={errors} placeholder="Enter Consumer Secret…" />

              <SecretField label="Passkey" fieldName="mpesaPasskey"
                hint="STK Push password hash — unique per Paybill"
                register={register} errors={errors} placeholder="Enter Passkey…" />

              <Field label="Initiator Name" hint="B2C API username (e.g. testapi)">
                <input {...register('mpesaInitiatorName')} type="text"
                  placeholder="testapi" className={cn(inputCls(), 'font-mono text-xs')} />
              </Field>

              <SecretField label="Initiator Password" fieldName="mpesaInitiatorPassword"
                hint="B2C API password — encrypted with Safaricom certificate"
                register={register} errors={errors} placeholder="Enter Initiator Password…" />

              <Field label="B2C Shortcode" hint="Usually same as Paybill number">
                <input {...register('mpesaB2CShortcode')} type="text" inputMode="numeric"
                  placeholder="4067844" className={cn(inputCls(), 'font-mono')} />
              </Field>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-gray-50 flex items-center gap-2">
            <TestButton label="M-Pesa" endpoint="/admin/config/test-mpesa" />
            <p className="text-xs text-gray-400">Verifies OAuth token can be obtained with current credentials</p>
          </div>
        </Section>

        {/* ── Paystack ───────────────────────────────────────────────── */}
        <Section title="Paystack" icon={<CreditCard className="h-4 w-4 text-blue-600" />}>
          <div className="space-y-4">
            <Field label="Public Key" hint="Starts with pk_live_ or pk_test_ — safe to expose on frontend">
              <input {...register('paystackPublicKey')} type="text"
                placeholder="pk_live_…"
                className={cn(inputCls(!!errors.paystackPublicKey), 'font-mono text-xs')} />
              {errors.paystackPublicKey && (
                <p className="mt-1 text-xs text-red-600">{errors.paystackPublicKey.message}</p>
              )}
            </Field>

            <SecretField label="Secret Key" fieldName="paystackSecretKey"
              hint="Starts with sk_live_ — never expose this on the frontend"
              register={register} errors={errors} placeholder="sk_live_…" />
          </div>

          <div className="mt-4 pt-4 border-t border-gray-50 flex items-center gap-2">
            <TestButton label="Paystack" endpoint="/admin/config/test-paystack" />
            <p className="text-xs text-gray-400">Verifies secret key is valid with Paystack API</p>
          </div>
        </Section>

        {/* Bottom save button (duplicate for convenience) */}
        <div className="flex justify-end pb-4">
          <button
            type="submit"
            disabled={saveMutation.isPending || !isDirty}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90 disabled:opacity-50"
            style={{ background: 'var(--primary)' }}
          >
            {saveMutation.isPending
              ? <><Loader2 className="h-4 w-4 animate-spin" />Saving…</>
              : <><Save className="h-4 w-4" />Save all changes</>}
          </button>
        </div>
      </form>
    </div>
  );
}