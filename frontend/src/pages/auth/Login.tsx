import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Loader2, Phone, Lock, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/store/authStore';
import { login, getTenantConfig } from '@/lib/auth.api';

// ─── Validation ───────────────────────────────────────────────────────────────

const loginSchema = z.object({
  phone: z
    .string()
    .min(1, 'Phone number is required')
    .refine(
      (v) => /^(254|0)[17]\d{8}$/.test(v.replace(/\s/g, '')),
      'Enter a valid Kenyan phone number (e.g. 0712345678 or 254712345678)',
    ),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters'),
});

type LoginFormData = z.infer<typeof loginSchema>;

// ─── Redirect logic after login ───────────────────────────────────────────────

const ROLE_REDIRECTS: Record<string, string> = {
  MEMBER: '/member/dashboard',
  ORGANIZER: '/organizer/groups',
  SACCO_ADMIN: '/admin/dashboard',
  SUPER_ADMIN: '/super-admin/dashboard',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setAuth, setTenant } = useAuthStore();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  // Determine where to go after login
  const intendedPath = (location.state as { from?: string } | null)?.from;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginFormData) => {
    setServerError(null);
    try {
      // Normalize phone: 07XX → 2547XX
      const phone = data.phone.startsWith('0')
        ? '254' + data.phone.slice(1)
        : data.phone;

      const result = await login({ phone, password: data.password });
      setAuth(result.user, result.accessToken);

      // Fetch and apply tenant branding
      try {
        const tenant = await getTenantConfig();
        setTenant(tenant);
      } catch {
        // Non-fatal — proceed without tenant config
      }

      toast.success(`Welcome back, ${result.user.firstName}!`);

      // Navigate to intended path or role default
      const destination = intendedPath ?? ROLE_REDIRECTS[result.user.role] ?? '/';
      navigate(destination, { replace: true });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string; code?: string } } })
          ?.response?.data?.message ?? 'Login failed. Please try again.';
      setServerError(msg);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* ── Left panel: Brand / Hero ─────────────────────────────────────── */}
      <div
        className="hidden lg:flex lg:w-1/2 xl:w-3/5 flex-col justify-between p-12 auth-bg relative overflow-hidden"
      >
        {/* Decorative circles */}
        <div
          className="absolute -top-24 -right-24 w-96 h-96 rounded-full opacity-10"
          style={{ background: 'white' }}
        />
        <div
          className="absolute -bottom-32 -left-16 w-80 h-80 rounded-full opacity-5"
          style={{ background: 'white' }}
        />

        {/* Logo */}
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur-sm">
              <span className="text-white font-display font-bold text-lg">T</span>
            </div>
            <span className="text-white font-display text-xl font-bold tracking-tight">
              Tujijenge
            </span>
          </div>
        </div>

        {/* Hero text */}
        <div className="relative z-10 max-w-md">
          <h1 className="text-white font-display text-4xl xl:text-5xl font-bold leading-tight mb-4">
            Savings groups,
            <br />
            <span className="opacity-80">made simple.</span>
          </h1>
          <p className="text-white/70 text-lg leading-relaxed font-sans">
            Digital chama management for Kenyan SACCOs. Track contributions, manage loans,
            and grow together.
          </p>

          {/* Feature badges */}
          <div className="mt-8 flex flex-wrap gap-3">
            {['M-Pesa integrated', 'WhatsApp notifications', 'Reputation scoring'].map((f) => (
              <span
                key={f}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-white/15 text-white/90 backdrop-blur-sm border border-white/20"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-green-300 inline-block" />
                {f}
              </span>
            ))}
          </div>
        </div>

        {/* Bottom credit */}
        <p className="relative z-10 text-white/40 text-xs font-sans">
          © {new Date().getFullYear()} Tujijenge. Secure & RLS-enforced.
        </p>
      </div>

      {/* ── Right panel: Login form ──────────────────────────────────────── */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 bg-gray-50">
        {/* Mobile logo */}
        <div className="lg:hidden mb-8 flex items-center gap-2">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center"
            style={{ background: 'var(--primary)' }}
          >
            <span className="text-white font-display font-bold">T</span>
          </div>
          <span className="font-display text-lg font-bold text-gray-900">Tujijenge</span>
        </div>

        <div className="w-full max-w-sm">
          {/* Heading */}
          <div className="mb-8">
            <h2 className="font-display text-2xl font-bold text-gray-900">
              Sign in to your account
            </h2>
            <p className="mt-1 text-sm text-gray-500 font-sans">
              Enter your phone number and password to continue.
            </p>
          </div>

          {/* Server error */}
          {serverError && (
            <div className="mb-4 flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 animate-fade-in">
              <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
              <span>{serverError}</span>
            </div>
          )}

          {/* URL reason (e.g., session expired) */}
          {new URLSearchParams(location.search).get('reason') === 'session_expired' && (
            <div className="mb-4 flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-700 animate-fade-in">
              <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
              <span>Your session expired. Please sign in again.</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {/* Phone */}
            <div>
              <label
                htmlFor="phone"
                className="block text-sm font-medium text-gray-700 mb-1.5"
              >
                Phone number
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Phone className="h-4 w-4 text-gray-400" />
                </div>
                <input
                  {...register('phone')}
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="0712 345 678"
                  className={`
                    w-full pl-9 pr-4 py-2.5 rounded-lg border text-sm font-sans
                    bg-white text-gray-900 placeholder:text-gray-400
                    focus:outline-none focus:ring-2 focus:border-transparent transition-all
                    ${errors.phone
                      ? 'border-red-300 focus:ring-red-400'
                      : 'border-gray-200 focus:ring-[var(--primary)]'
                    }
                  `}
                />
              </div>
              {errors.phone && (
                <p className="mt-1.5 text-xs text-red-600">{errors.phone.message}</p>
              )}
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-gray-700"
                >
                  Password
                </label>
                {/* TODO: Add forgot password page */}
                <button
                  type="button"
                  className="text-xs font-medium hover:opacity-80 transition-opacity"
                  style={{ color: 'var(--primary)' }}
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Lock className="h-4 w-4 text-gray-400" />
                </div>
                <input
                  {...register('password')}
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className={`
                    w-full pl-9 pr-10 py-2.5 rounded-lg border text-sm font-sans
                    bg-white text-gray-900 placeholder:text-gray-400
                    focus:outline-none focus:ring-2 focus:border-transparent transition-all
                    ${errors.password
                      ? 'border-red-300 focus:ring-red-400'
                      : 'border-gray-200 focus:ring-[var(--primary)]'
                    }
                  `}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 transition-colors"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1.5 text-xs text-red-600">{errors.password.message}</p>
              )}
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="
                w-full flex items-center justify-center gap-2
                px-4 py-2.5 rounded-lg text-sm font-semibold text-white
                transition-all duration-150 mt-2
                disabled:opacity-60 disabled:cursor-not-allowed
                hover:opacity-90 active:scale-[0.98]
                focus:outline-none focus:ring-2 focus:ring-offset-2
              "
              style={{ background: 'var(--primary)', '--tw-ring-color': 'var(--primary)' } as React.CSSProperties}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                'Sign in'
              )}
            </button>
          </form>

          {/* Register link */}
          <p className="mt-6 text-center text-sm text-gray-500 font-sans">
            New to Tujijenge?{' '}
            <Link
              to="/register"
              className="font-medium hover:opacity-80 transition-opacity"
              style={{ color: 'var(--primary)' }}
            >
              Create an account
            </Link>
          </p>

          {/* WhatsApp hint */}
          <div className="mt-6 p-3 rounded-lg bg-gray-100 border border-gray-200">
            <p className="text-xs text-gray-500 text-center font-sans">
              You can also check your balance and score via{' '}
              <span className="font-medium text-gray-700">WhatsApp</span>
              {' '}— text <span className="font-mono font-medium text-gray-700">HELP</span> to your SACCO's number.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}