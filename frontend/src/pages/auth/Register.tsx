import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Loader2, Phone, Lock, User, Mail, AlertCircle, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/store/authStore';
import { register as registerUser, getTenantConfig } from '@/lib/auth.api';

// ─── Validation ───────────────────────────────────────────────────────────────

const registerSchema = z
  .object({
    firstName: z.string().min(2, 'First name must be at least 2 characters').max(50),
    lastName: z.string().min(2, 'Last name must be at least 2 characters').max(50),
    phone: z
      .string()
      .min(1, 'Phone number is required')
      .refine(
        (v) => /^(254|0)[17]\d{8}$/.test(v.replace(/\s/g, '')),
        'Enter a valid Kenyan phone number (e.g. 0712345678)',
      ),
    email: z
      .string()
      .optional()
      .refine((v) => !v || z.string().email().safeParse(v).success, 'Invalid email address'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Must contain an uppercase letter')
      .regex(/[0-9]/, 'Must contain a number'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

type RegisterFormData = z.infer<typeof registerSchema>;

// ─── Password strength indicator ─────────────────────────────────────────────

function PasswordStrength({ password }: { password: string }) {
  if (!password) return null;

  const checks = [
    { label: '8+ characters', ok: password.length >= 8 },
    { label: 'Uppercase letter', ok: /[A-Z]/.test(password) },
    { label: 'Number', ok: /[0-9]/.test(password) },
  ];

  return (
    <div className="mt-2 space-y-1">
      {checks.map(({ label, ok }) => (
        <div key={label} className="flex items-center gap-1.5 text-xs">
          <CheckCircle2
            className={`h-3 w-3 ${ok ? 'text-emerald-500' : 'text-gray-300'}`}
          />
          <span className={ok ? 'text-emerald-600' : 'text-gray-400'}>{label}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function RegisterPage() {
  const navigate = useNavigate();
  const { setAuth, setTenant } = useAuthStore();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
  });

  const passwordValue = watch('password', '');

  const onSubmit = async (data: RegisterFormData) => {
    setServerError(null);
    try {
      const phone = data.phone.startsWith('0')
        ? '254' + data.phone.slice(1)
        : data.phone;

      const result = await registerUser({
        firstName: data.firstName,
        lastName: data.lastName,
        phone,
        email: data.email || undefined,
        password: data.password,
      });

      setAuth(result.user, result.accessToken);

      try {
        const tenant = await getTenantConfig();
        setTenant(tenant);
      } catch {
        // Non-fatal
      }

      toast.success(`Welcome to Tujijenge, ${result.user.firstName}!`);
      navigate('/member/dashboard', { replace: true });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Registration failed. Please try again.';
      setServerError(msg);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* ── Left panel ───────────────────────────────────────────────────── */}
      <div className="hidden lg:flex lg:w-2/5 flex-col justify-between p-12 auth-bg relative overflow-hidden">
        <div
          className="absolute -top-20 -right-20 w-72 h-72 rounded-full opacity-10"
          style={{ background: 'white' }}
        />
        <div
          className="absolute -bottom-28 -left-12 w-64 h-64 rounded-full opacity-5"
          style={{ background: 'white' }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur-sm">
            <span className="text-white font-display font-bold text-lg">T</span>
          </div>
          <span className="text-white font-display text-xl font-bold">Tujijenge</span>
        </div>

        <div className="relative z-10">
          <h1 className="text-white font-display text-3xl font-bold leading-tight mb-4">
            Join your SACCO's digital chama platform
          </h1>
          <p className="text-white/70 text-base leading-relaxed">
            Create your account to start tracking contributions, building your credit score,
            and accessing chama loans.
          </p>

          <div className="mt-8 grid grid-cols-2 gap-4">
            {[
              { value: '10,000+', label: 'Active members' },
              { value: 'KES 50M+', label: 'Monthly volume' },
              { value: '500+', label: 'Chamas' },
              { value: '0 fees', label: 'To join' },
            ].map(({ value, label }) => (
              <div key={label} className="bg-white/10 backdrop-blur-sm rounded-lg p-3 border border-white/20">
                <div className="text-white font-display font-bold text-xl">{value}</div>
                <div className="text-white/60 text-xs mt-0.5">{label}</div>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-white/40 text-xs">
          © {new Date().getFullYear()} Tujijenge. Your data is protected.
        </p>
      </div>

      {/* ── Right panel: Register form ────────────────────────────────────── */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-10 bg-gray-50 overflow-y-auto">
        {/* Mobile logo */}
        <div className="lg:hidden mb-6 flex items-center gap-2">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center"
            style={{ background: 'var(--primary)' }}
          >
            <span className="text-white font-display font-bold">T</span>
          </div>
          <span className="font-display text-lg font-bold text-gray-900">Tujijenge</span>
        </div>

        <div className="w-full max-w-sm">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold text-gray-900">Create your account</h2>
            <p className="mt-1 text-sm text-gray-500">
              Your organizer will add you to a chama after registration.
            </p>
          </div>

          {serverError && (
            <div className="mb-4 flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 animate-fade-in">
              <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
              <span>{serverError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {/* Name row */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">First name</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    {...register('firstName')}
                    type="text"
                    autoComplete="given-name"
                    placeholder="Jane"
                    className={inputClass(!!errors.firstName)}
                    style={{ paddingLeft: '2.25rem' }}
                  />
                </div>
                {errors.firstName && <p className="mt-1 text-xs text-red-600">{errors.firstName.message}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Last name</label>
                <input
                  {...register('lastName')}
                  type="text"
                  autoComplete="family-name"
                  placeholder="Wanjiru"
                  className={inputClassNoIcon(!!errors.lastName)}
                />
                {errors.lastName && <p className="mt-1 text-xs text-red-600">{errors.lastName.message}</p>}
              </div>
            </div>

            {/* Phone */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Phone number <span className="text-gray-400">(for M-Pesa)</span>
              </label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  {...register('phone')}
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="0712 345 678"
                  className={inputClass(!!errors.phone)}
                  style={{ paddingLeft: '2.25rem' }}
                />
              </div>
              {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>}
            </div>

            {/* Email (optional) */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Email <span className="text-gray-400">(optional)</span>
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  {...register('email')}
                  type="email"
                  autoComplete="email"
                  placeholder="jane@example.com"
                  className={inputClass(!!errors.email)}
                  style={{ paddingLeft: '2.25rem' }}
                />
              </div>
              {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
            </div>

            {/* Password */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  {...register('password')}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Create a strong password"
                  className={inputClass(!!errors.password)}
                  style={{ paddingLeft: '2.25rem', paddingRight: '2.5rem' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 transition-colors"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
              <PasswordStrength password={passwordValue} />
            </div>

            {/* Confirm Password */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Confirm password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  {...register('confirmPassword')}
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Repeat your password"
                  className={inputClass(!!errors.confirmPassword)}
                  style={{ paddingLeft: '2.25rem', paddingRight: '2.5rem' }}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(!showConfirm)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 transition-colors"
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.confirmPassword && (
                <p className="mt-1 text-xs text-red-600">{errors.confirmPassword.message}</p>
              )}
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="
                w-full flex items-center justify-center gap-2 mt-2
                px-4 py-2.5 rounded-lg text-sm font-semibold text-white
                transition-all duration-150
                disabled:opacity-60 disabled:cursor-not-allowed
                hover:opacity-90 active:scale-[0.98]
                focus:outline-none focus:ring-2 focus:ring-offset-2
              "
              style={{ background: 'var(--primary)' } as React.CSSProperties}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating account...
                </>
              ) : (
                'Create account'
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-gray-500">
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-medium hover:opacity-80 transition-opacity"
              style={{ color: 'var(--primary)' }}
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Input class helpers ──────────────────────────────────────────────────────

function inputClass(hasError: boolean) {
  return `
    w-full pl-9 pr-4 py-2.5 rounded-lg border text-sm font-sans
    bg-white text-gray-900 placeholder:text-gray-400
    focus:outline-none focus:ring-2 focus:border-transparent transition-all
    ${hasError ? 'border-red-300 focus:ring-red-400' : 'border-gray-200 focus:ring-[var(--primary)]'}
  `;
}

function inputClassNoIcon(hasError: boolean) {
  return `
    w-full px-3 py-2.5 rounded-lg border text-sm font-sans
    bg-white text-gray-900 placeholder:text-gray-400
    focus:outline-none focus:ring-2 focus:border-transparent transition-all
    ${hasError ? 'border-red-300 focus:ring-red-400' : 'border-gray-200 focus:ring-[var(--primary)]'}
  `;
}