import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import {
  Building2, Smartphone, CreditCard, ChevronRight,
  ChevronLeft, Check, Loader2, Eye, EyeOff, AlertCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { apiPost } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { CreateSaccoPayload } from '@/types';

// ─── Steps config ─────────────────────────────────────────────────────────────
const STEPS = [
  { id: 1, label: 'Identity',   icon: Building2,  desc: 'SACCO name, slug & branding' },
  { id: 2, label: 'M-Pesa',     icon: Smartphone,  desc: '7 Daraja credentials' },
  { id: 3, label: 'Paystack',   icon: CreditCard,  desc: 'Payment keys & admin account' },
] as const;

// ─── Validation schemas per step ──────────────────────────────────────────────
const step1Schema = z.object({
  name:           z.string().min(3, 'At least 3 characters').max(100),
  slug:           z.string().min(3).max(50).regex(/^[a-z0-9-]+$/, 'Only lowercase letters, numbers, hyphens'),
  primaryColor:   z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Must be a valid hex colour e.g. #1E40AF'),
  secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Must be a valid hex colour e.g. #10B981'),
});

const step2Schema = z.object({
  mpesaPaybill:           z.string().min(5, 'Enter Paybill number').max(10),
  mpesaConsumerKey:       z.string().min(10, 'Enter Consumer Key'),
  mpesaConsumerSecret:    z.string().min(10, 'Enter Consumer Secret'),
  mpesaPasskey:           z.string().min(10, 'Enter Passkey'),
  mpesaInitiatorName:     z.string().min(2, 'Enter Initiator Name'),
  mpesaInitiatorPassword: z.string().min(4, 'Enter Initiator Password'),
  mpesaB2CShortcode:      z.string().min(5, 'Enter B2C Shortcode'),
});

const step3Schema = z.object({
  paystackPublicKey:  z.string().min(10, 'Enter Paystack Public Key').startsWith('pk_', 'Must start with pk_'),
  paystackSecretKey:  z.string().min(10, 'Enter Paystack Secret Key').startsWith('sk_', 'Must start with sk_'),
  adminFirstName:     z.string().min(2),
  adminLastName:      z.string().min(2),
  adminEmail:         z.string().email('Enter a valid email'),
  adminPhone:         z.string().refine((v) => /^(254|0)[17]\d{8}$/.test(v.replace(/\s/g, '')), 'Valid Kenyan phone required'),
  adminPassword:      z.string().min(8, 'At least 8 characters').regex(/[A-Z]/, 'Uppercase required').regex(/[0-9]/, 'Number required'),
});

const fullSchema = step1Schema.merge(step2Schema).merge(step3Schema);
type FullForm = z.infer<typeof fullSchema>;

// ─── Input helpers ────────────────────────────────────────────────────────────
function inputCls(err: boolean) {
  return cn(
    'w-full px-3 py-2.5 rounded-lg border text-sm font-sans bg-white',
    'placeholder:text-gray-400 text-gray-900',
    'focus:outline-none focus:ring-2 focus:border-transparent transition-all',
    err ? 'border-red-300 focus:ring-red-400' : 'border-gray-200 focus:ring-gray-800',
  );
}

interface FieldProps {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}
function Field({ label, required, error, hint, children }: FieldProps) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1.5">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

// ─── Step Progress ────────────────────────────────────────────────────────────
function StepProgress({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-0 mb-8">
      {STEPS.map((s, i) => (
        <div key={s.id} className="flex items-center flex-1">
          <div className="flex flex-col items-center flex-shrink-0">
            <div className={cn(
              'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all',
              s.id < current
                ? 'bg-gray-900 border-gray-900 text-white'
                : s.id === current
                ? 'bg-white border-gray-900 text-gray-900'
                : 'bg-white border-gray-200 text-gray-400',
            )}>
              {s.id < current ? <Check className="h-4 w-4" /> : s.id}
            </div>
            <p className={cn('text-[10px] font-semibold mt-1 whitespace-nowrap', s.id <= current ? 'text-gray-700' : 'text-gray-400')}>
              {s.label}
            </p>
          </div>
          {i < STEPS.length - 1 && (
            <div className={cn('flex-1 h-0.5 mx-2 mb-4 rounded', s.id < current ? 'bg-gray-900' : 'bg-gray-200')} />
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Masked / Secret field ────────────────────────────────────────────────────
function SecretInput({ register, name, error, placeholder }: {
  register: any; name: string; error?: string; placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <div className="relative">
        <input {...register(name)} type={show ? 'text' : 'password'} placeholder={placeholder}
          className={cn(inputCls(!!error), 'pr-10 font-mono text-xs')} />
        <button type="button" onClick={() => setShow(!show)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function CreateSaccoPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);

  const form = useForm<FullForm>({
    mode: 'onChange',
    defaultValues: {
      primaryColor: '#1E40AF',
      secondaryColor: '#10B981',
    },
  });

  const { register, handleSubmit, trigger, watch, formState: { errors } } = form;
  const primaryColor = watch('primaryColor');
  const secondaryColor = watch('secondaryColor');
  const saccoName = watch('name');
  const slug = watch('slug');

  // Auto-generate slug from name
  function generateSlug(name: string) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
  }

  const createMutation = useMutation({
    mutationFn: (payload: FullForm) => {
      const phone = payload.adminPhone.startsWith('0')
        ? '254' + payload.adminPhone.slice(1)
        : payload.adminPhone;
      return apiPost('/super-admin/tenants', { ...payload, adminPhone: phone });
    },
    onSuccess: (data: any) => {
      toast.success(`${saccoName} is now live at ${slug}.tujijenge.app`);
      navigate('/super-admin/saccos');
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message ?? 'Failed to create SACCO.';
      if (msg.includes('slug')) toast.error('That slug is already taken. Choose another.');
      else toast.error(msg);
    },
  });

  // Validate current step fields before advancing
  async function nextStep() {
    const stepFields: Record<number, (keyof FullForm)[]> = {
      1: ['name', 'slug', 'primaryColor', 'secondaryColor'],
      2: ['mpesaPaybill', 'mpesaConsumerKey', 'mpesaConsumerSecret', 'mpesaPasskey',
          'mpesaInitiatorName', 'mpesaInitiatorPassword', 'mpesaB2CShortcode'],
    };
    const valid = await trigger(stepFields[step]);
    if (valid) setStep(step + 1);
  }

  const stepInfo = STEPS[step - 1];

  return (
    <div className="page-container max-w-2xl animate-fade-in">
      <div className="page-header">
        <button onClick={() => navigate('/super-admin/saccos')}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 mb-3 transition-colors">
          <ChevronLeft className="h-4 w-4" />Back to directory
        </button>
        <h1 className="page-title">Create New SACCO</h1>
        <p className="page-subtitle">After creation, the SACCO is immediately live at {slug || '{slug}'}.tujijenge.app</p>
      </div>

      <StepProgress current={step} />

      <form onSubmit={handleSubmit((d) => createMutation.mutate(d))} noValidate>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
          {/* Step header */}
          <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-50">
            <div className="h-9 w-9 rounded-lg bg-gray-900 flex items-center justify-center flex-shrink-0">
              <stepInfo.icon className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="font-semibold text-gray-900">Step {step}: {stepInfo.label}</p>
              <p className="text-xs text-gray-400">{stepInfo.desc}</p>
            </div>
          </div>

          {/* ── Step 1: Identity ──────────────────────────────────────── */}
          {step === 1 && (
            <div className="space-y-4">
              <Field label="SACCO name" required error={errors.name?.message}>
                <input {...register('name', { onChange: (e) => { if (!form.getValues('slug')) form.setValue('slug', generateSlug(e.target.value)); } })}
                  type="text" placeholder="Stima SACCO" className={inputCls(!!errors.name)} />
              </Field>

              <Field label="Subdomain slug" required error={errors.slug?.message}
                hint="This becomes {slug}.tujijenge.app — cannot be changed later">
                <div className="flex rounded-lg border overflow-hidden border-gray-200 focus-within:ring-2 focus-within:ring-gray-800">
                  <span className="px-3 py-2.5 bg-gray-50 text-xs text-gray-500 border-r border-gray-200 flex items-center flex-shrink-0">slug.</span>
                  <input {...register('slug')} type="text" placeholder="stima-sacco"
                    className="flex-1 px-3 py-2.5 text-sm font-mono focus:outline-none" />
                  <span className="px-3 py-2.5 bg-gray-50 text-xs text-gray-500 border-l border-gray-200 flex items-center flex-shrink-0">.tujijenge.app</span>
                </div>
                {errors.slug && <p className="mt-1 text-xs text-red-600">{errors.slug.message}</p>}
              </Field>

              <div className="grid grid-cols-2 gap-4">
                <Field label="Primary colour" required error={errors.primaryColor?.message}>
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-lg border border-gray-200 flex-shrink-0 shadow-sm" style={{ background: primaryColor }} />
                    <input {...register('primaryColor')} type="text" placeholder="#1E40AF"
                      className={cn(inputCls(!!errors.primaryColor), 'font-mono')} />
                  </div>
                </Field>
                <Field label="Secondary colour" required error={errors.secondaryColor?.message}>
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-lg border border-gray-200 flex-shrink-0 shadow-sm" style={{ background: secondaryColor }} />
                    <input {...register('secondaryColor')} type="text" placeholder="#10B981"
                      className={cn(inputCls(!!errors.secondaryColor), 'font-mono')} />
                  </div>
                </Field>
              </div>

              {/* Live preview */}
              {saccoName && (
                <div className="rounded-xl border border-gray-100 overflow-hidden mt-2">
                  <div className="px-4 py-3 text-white text-sm font-semibold" style={{ background: primaryColor }}>
                    {saccoName} — preview
                  </div>
                  <div className="px-4 py-3 bg-white flex items-center gap-3">
                    <div className="h-7 w-7 rounded-lg flex items-center justify-center text-white text-xs font-bold" style={{ background: primaryColor }}>
                      {saccoName[0]}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-900">{saccoName}</p>
                      <p className="text-xs text-gray-400">{slug || 'your-slug'}.tujijenge.app</p>
                    </div>
                    <button className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: secondaryColor }}>
                      Pay Now
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Step 2: M-Pesa ────────────────────────────────────────── */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="flex gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-100 text-xs text-amber-700 mb-4">
                <AlertCircle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                <span>
                  These credentials are unique to this SACCO's Safaricom Daraja account.
                  The SACCO admin can update them anytime from their Configuration page.
                  Credentials are stored encrypted at rest.
                </span>
              </div>

              <Field label="Paybill number" required error={errors.mpesaPaybill?.message} hint="e.g. 4067844">
                <input {...register('mpesaPaybill')} type="text" inputMode="numeric" placeholder="4067844"
                  className={cn(inputCls(!!errors.mpesaPaybill), 'font-mono')} />
              </Field>

              <div className="grid grid-cols-1 gap-4">
                {[
                  { name: 'mpesaConsumerKey'       as const, label: 'Consumer Key',        hint: 'OAuth2 Client ID from Daraja portal' },
                  { name: 'mpesaConsumerSecret'    as const, label: 'Consumer Secret',     hint: 'OAuth2 Client Secret — keep this safe' },
                  { name: 'mpesaPasskey'           as const, label: 'Passkey',             hint: 'STK Push password hash — unique per Paybill' },
                  { name: 'mpesaInitiatorName'     as const, label: 'Initiator Name',      hint: 'B2C API username e.g. testapi' },
                  { name: 'mpesaInitiatorPassword' as const, label: 'Initiator Password',  hint: 'B2C API password — will be RSA-encrypted' },
                  { name: 'mpesaB2CShortcode'      as const, label: 'B2C Shortcode',       hint: 'Usually same as Paybill number' },
                ].map(({ name, label, hint }) => (
                  <Field key={name} label={label} required error={(errors as any)[name]?.message} hint={hint}>
                    <SecretInput register={register} name={name} error={(errors as any)[name]?.message} placeholder={`Enter ${label}…`} />
                  </Field>
                ))}
              </div>
            </div>
          )}

          {/* ── Step 3: Paystack + Admin User ─────────────────────────── */}
          {step === 3 && (
            <div className="space-y-4">
              {/* Paystack */}
              <div className="pb-4 mb-4 border-b border-gray-50">
                <p className="text-sm font-semibold text-gray-700 mb-3">Paystack keys</p>
                <div className="grid grid-cols-1 gap-4">
                  <Field label="Public Key" required error={errors.paystackPublicKey?.message} hint="Starts with pk_live_ or pk_test_">
                    <input {...register('paystackPublicKey')} type="text" placeholder="pk_live_…"
                      className={cn(inputCls(!!errors.paystackPublicKey), 'font-mono text-xs')} />
                  </Field>
                  <Field label="Secret Key" required error={errors.paystackSecretKey?.message} hint="Starts with sk_live_ or sk_test_">
                    <SecretInput register={register} name="paystackSecretKey" error={errors.paystackSecretKey?.message} placeholder="sk_live_…" />
                  </Field>
                </div>
              </div>

              {/* Admin user */}
              <div>
                <p className="text-sm font-semibold text-gray-700 mb-1">SACCO Admin account</p>
                <p className="text-xs text-gray-400 mb-3">This person will receive login credentials and manage the SACCO.</p>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="First name" required error={errors.adminFirstName?.message}>
                      <input {...register('adminFirstName')} type="text" placeholder="Jane" className={inputCls(!!errors.adminFirstName)} />
                    </Field>
                    <Field label="Last name" required error={errors.adminLastName?.message}>
                      <input {...register('adminLastName')} type="text" placeholder="Wanjiru" className={inputCls(!!errors.adminLastName)} />
                    </Field>
                  </div>
                  <Field label="Email" required error={errors.adminEmail?.message}>
                    <input {...register('adminEmail')} type="email" placeholder="admin@stima.co.ke" className={inputCls(!!errors.adminEmail)} />
                  </Field>
                  <Field label="Phone" required error={errors.adminPhone?.message} hint="254XXXXXXXXX or 07XX format">
                    <input {...register('adminPhone')} type="tel" inputMode="tel" placeholder="0712 345 678" className={inputCls(!!errors.adminPhone)} />
                  </Field>
                  <Field label="Temporary password" required error={errors.adminPassword?.message} hint="Admin will be prompted to change this on first login">
                    <SecretInput register={register} name="adminPassword" error={errors.adminPassword?.message} placeholder="Min 8 chars, uppercase + number" />
                  </Field>
                </div>
              </div>

              {/* Review summary */}
              <div className="mt-4 rounded-xl bg-gray-50 border border-gray-100 p-4 space-y-2">
                <p className="text-xs font-semibold text-gray-600 mb-2">Review</p>
                {[
                  { label: 'SACCO name', val: saccoName },
                  { label: 'Subdomain', val: `${slug}.tujijenge.app` },
                  { label: 'M-Pesa Paybill', val: watch('mpesaPaybill') },
                  { label: 'Admin phone', val: watch('adminPhone') },
                ].map(({ label, val }) => val && (
                  <div key={label} className="flex justify-between text-xs">
                    <span className="text-gray-500">{label}</span>
                    <span className="font-medium text-gray-800 font-mono">{val}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between mt-4 gap-3">
          {step > 1 ? (
            <button type="button" onClick={() => setStep(step - 1)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-all">
              <ChevronLeft className="h-4 w-4" />Back
            </button>
          ) : (
            <button type="button" onClick={() => navigate('/super-admin/saccos')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-all">
              Cancel
            </button>
          )}

          {step < 3 ? (
            <button type="button" onClick={nextStep}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-[0.98]"
              style={{ background: '#1C1917' }}>
              Next <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button type="submit" disabled={createMutation.isPending}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
              style={{ background: '#1C1917' }}>
              {createMutation.isPending
                ? <><Loader2 className="h-4 w-4 animate-spin" />Creating SACCO…</>
                : <><Check className="h-4 w-4" />Create SACCO</>}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}