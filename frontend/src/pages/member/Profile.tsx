import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  User, Phone, Mail, Bell, BellOff, LogOut, Eye, EyeOff,
  Loader2, CheckCircle2, MessageCircle, Copy, Check,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { apiGet, apiPost, apiPatch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { logout as logoutApi, logoutAll } from '@/lib/auth.api';
import { formatDate } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Member } from '@/types';

const profileSchema = z.object({
  firstName: z.string().min(2, 'At least 2 characters'),
  lastName:  z.string().min(2, 'At least 2 characters'),
  email: z.string().optional().refine((v) => !v || z.string().email().safeParse(v).success, 'Invalid email'),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password required'),
  newPassword: z.string().min(8, 'At least 8 characters').regex(/[A-Z]/, 'Needs uppercase').regex(/[0-9]/, 'Needs a number'),
  confirmPassword: z.string(),
}).refine((d) => d.newPassword === d.confirmPassword, { message: "Passwords don't match", path: ['confirmPassword'] });

type ProfileForm  = z.infer<typeof profileSchema>;
type PasswordForm = z.infer<typeof passwordSchema>;

function inputCls(err: boolean) {
  return cn(
    'w-full px-3 py-2.5 rounded-lg border text-sm font-sans bg-white',
    'placeholder:text-gray-400 text-gray-900',
    'focus:outline-none focus:ring-2 focus:border-transparent transition-all',
    err ? 'border-red-300 focus:ring-red-400' : 'border-gray-200 focus:ring-[var(--primary)]',
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  function copy() {
    navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  }
  return (
    <button onClick={copy} className="p-1 rounded text-gray-400 hover:text-gray-600 transition-colors">
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, tenant, clearAuth } = useAuthStore();
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew]         = useState(false);
  const [logoutAllConfirm, setLogoutAllConfirm] = useState(false);

  const { data: me } = useQuery<any>({
    queryKey: ['me'],
    queryFn: () => apiGet('/auth/me'),
    staleTime: 60_000,
  });
  const memberships = me?.memberships ?? [];
  const notificationsEnabled = me?.notificationsEnabled ?? true;

  const profileForm = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: { firstName: user?.firstName ?? '', lastName: user?.lastName ?? '', email: user?.email ?? '' },
  });

  const passwordForm = useForm<PasswordForm>({ resolver: zodResolver(passwordSchema) });

  const profileMutation = useMutation({
    mutationFn: (d: ProfileForm) => apiPatch('/auth/me', d),
    onSuccess: () => { toast.success('Profile updated'); queryClient.invalidateQueries({ queryKey: ['me'] }); },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Update failed'),
  });

  const passwordMutation = useMutation({
    mutationFn: (d: PasswordForm) => apiPost('/auth/change-password', { currentPassword: d.currentPassword, newPassword: d.newPassword }),
    onSuccess: () => { toast.success('Password changed'); passwordForm.reset(); },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Password change failed'),
  });

  const notifMutation = useMutation({
    mutationFn: (enabled: boolean) => apiPost('/auth/notification-pref', { enabled }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['me'] }); },
  });

  async function handleLogout() {
    try { await logoutApi(); } catch { /* ignore */ }
    clearAuth();
    navigate('/login', { replace: true });
  }

  async function handleLogoutAll() {
    try { await logoutAll(); } catch { /* ignore */ }
    clearAuth();
    toast.success('All sessions signed out');
    navigate('/login', { replace: true });
  }

  const waNumber = tenant?.mpesaPaybill ? `+254${tenant.mpesaPaybill}` : null;

  return (
    <div className="page-container max-w-2xl animate-fade-in space-y-6">
      <div className="page-header">
        <h1 className="page-title">Profile</h1>
        <p className="page-subtitle">Manage your account and notification preferences</p>
      </div>

      {/* Avatar + basic info */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <div className="flex items-center gap-4 mb-5">
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center text-white font-display font-bold text-xl flex-shrink-0"
            style={{ background: 'var(--primary)' }}
          >
            {user?.firstName?.[0]}{user?.lastName?.[0]}
          </div>
          <div>
            <p className="font-semibold text-gray-900">{user?.firstName} {user?.lastName}</p>
            <p className="text-sm text-gray-500">{user?.phone}</p>
            <p className="text-xs text-gray-400 mt-0.5">Member since {user ? formatDate(user.createdAt) : '–'}</p>
          </div>
        </div>

        <form onSubmit={profileForm.handleSubmit((d) => profileMutation.mutate(d))} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">First name</label>
              <input {...profileForm.register('firstName')} className={inputCls(!!profileForm.formState.errors.firstName)} />
              {profileForm.formState.errors.firstName && <p className="mt-1 text-xs text-red-600">{profileForm.formState.errors.firstName.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Last name</label>
              <input {...profileForm.register('lastName')} className={inputCls(!!profileForm.formState.errors.lastName)} />
              {profileForm.formState.errors.lastName && <p className="mt-1 text-xs text-red-600">{profileForm.formState.errors.lastName.message}</p>}
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Email <span className="text-gray-400">(optional)</span></label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input {...profileForm.register('email')} type="email" autoComplete="email"
                className={cn(inputCls(!!profileForm.formState.errors.email), 'pl-9')} />
            </div>
          </div>
          <button type="submit" disabled={profileMutation.isPending}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90 disabled:opacity-60"
            style={{ background: 'var(--primary)' }}>
            {profileMutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Saving…</> : 'Save changes'}
          </button>
        </form>
      </div>

      {/* Member numbers per chama */}
      {memberships.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-gray-50">
            <h2 className="font-semibold text-gray-800 text-sm">Member numbers</h2>
            <p className="text-xs text-gray-400 mt-0.5">Use these as your M-Pesa Paybill account number</p>
          </div>
          <div className="divide-y divide-gray-50">
            {memberships.map((m: any) => (
              <div key={m.groupId} className="flex items-center justify-between px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-gray-800">{m.group?.name}</p>
                  <p className="text-xs text-gray-400">{m.group?.type}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-sm font-semibold text-gray-700">{m.memberNumber ?? 'N/A'}</span>
                  {m.memberNumber && <CopyButton text={m.memberNumber} />}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* WhatsApp bot */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-lg bg-[#25D366] flex items-center justify-center flex-shrink-0">
            <MessageCircle className="h-5 w-5 text-white" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-800 text-sm">WhatsApp bot</h2>
            <p className="text-xs text-gray-400">Get balance, score, and confirmations on WhatsApp</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-4">
          {[
            { cmd: 'BALANCE', desc: 'Wallet + next payment' },
            { cmd: 'SCORE',   desc: 'Full score card' },
            { cmd: 'HELP',    desc: 'All commands' },
            { cmd: 'STOP',    desc: 'Pause notifications' },
          ].map(({ cmd, desc }) => (
            <div key={cmd} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-50 border border-gray-100">
              <span className="font-mono text-xs font-bold text-gray-700">{cmd}</span>
              <span className="text-[10px] text-gray-400">— {desc}</span>
            </div>
          ))}
        </div>

        {waNumber ? (
          <a
            href={`https://wa.me/${waNumber.replace('+', '')}?text=HELP`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold text-white bg-[#25D366] hover:bg-[#1ebe5d] transition-all"
          >
            <MessageCircle className="h-4 w-4" />
            Open WhatsApp
          </a>
        ) : (
          <p className="text-xs text-gray-400 text-center">WhatsApp number not configured for this SACCO yet.</p>
        )}
      </div>

      {/* Notifications toggle */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {notificationsEnabled ? <Bell className="h-5 w-5 text-gray-500" /> : <BellOff className="h-5 w-5 text-gray-400" />}
          <div>
            <p className="text-sm font-medium text-gray-800">Push notifications</p>
            <p className="text-xs text-gray-400">Payment confirmations, reminders, loan updates</p>
          </div>
        </div>
        <button
          onClick={() => notifMutation.mutate(!notificationsEnabled)}
          disabled={notifMutation.isPending}
          className={cn(
            'relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none',
            notificationsEnabled ? 'bg-[var(--primary)]' : 'bg-gray-200',
          )}
        >
          <span className={cn('inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform', notificationsEnabled ? 'translate-x-6' : 'translate-x-1')} />
        </button>
      </div>

      {/* Change password */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <h2 className="font-semibold text-gray-800 text-sm mb-4">Change password</h2>
        <form onSubmit={passwordForm.handleSubmit((d) => passwordMutation.mutate(d))} className="space-y-4" noValidate>
          {[
            { name: 'currentPassword' as const, label: 'Current password', show: showCurrent, toggle: () => setShowCurrent(!showCurrent) },
            { name: 'newPassword'     as const, label: 'New password',     show: showNew,     toggle: () => setShowNew(!showNew) },
            { name: 'confirmPassword' as const, label: 'Confirm new password', show: showNew, toggle: () => setShowNew(!showNew) },
          ].map(({ name, label, show, toggle }) => (
            <div key={name}>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">{label}</label>
              <div className="relative">
                <input {...passwordForm.register(name)} type={show ? 'text' : 'password'} autoComplete="new-password"
                  className={cn(inputCls(!!passwordForm.formState.errors[name]), 'pr-10')} />
                <button type="button" onClick={toggle} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {passwordForm.formState.errors[name] && <p className="mt-1 text-xs text-red-600">{passwordForm.formState.errors[name]?.message}</p>}
            </div>
          ))}
          <button type="submit" disabled={passwordMutation.isPending}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90 disabled:opacity-60"
            style={{ background: 'var(--primary)' }}>
            {passwordMutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Changing…</> : 'Change password'}
          </button>
        </form>
      </div>

      {/* Sign out */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-3">
        <h2 className="font-semibold text-gray-800 text-sm">Sessions</h2>
        <button onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold border border-gray-200 text-gray-700 hover:bg-gray-50 transition-all">
          <LogOut className="h-4 w-4" />Sign out
        </button>
        {!logoutAllConfirm ? (
          <button onClick={() => setLogoutAllConfirm(true)}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 border border-red-100 transition-all">
            Logout all devices
          </button>
        ) : (
          <div className="rounded-lg bg-red-50 border border-red-100 p-3 text-sm">
            <p className="text-red-700 font-medium mb-2">Sign out of all devices?</p>
            <p className="text-xs text-red-600 mb-3">This will revoke all active sessions including this one.</p>
            <div className="flex gap-2">
              <button onClick={() => setLogoutAllConfirm(false)} className="flex-1 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-600 hover:bg-white transition-all">Cancel</button>
              <button onClick={handleLogoutAll} className="flex-1 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-all">Sign out all</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}