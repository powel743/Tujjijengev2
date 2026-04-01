import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Search, Shield, User, Phone, Building2,
  Wallet, Star, AlertTriangle, Loader2,
} from 'lucide-react';
import { apiGet } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { ReputationBadge } from '@/types';

// Shape returned by GET /api/members/lookup?phone=254...
interface LookupResult {
  userId: string;
  firstName: string;
  lastName: string;
  phone: string;
  memberships: {
    memberId: string;
    groupId: string;
    groupName: string;
    memberNumber: string;
    walletBalance: string;
    reputationScore: number;
    reputationBadge: ReputationBadge;
    status: 'ACTIVE' | 'SUSPENDED';
    joinedAt: string;
  }[];
}

const BADGE_CFG: Record<ReputationBadge, { emoji: string; cls: string }> = {
  BRONZE:   { emoji: '🥉', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  SILVER:   { emoji: '🥈', cls: 'bg-gray-50 text-gray-600 border-gray-200' },
  GOLD:     { emoji: '🥇', cls: 'bg-yellow-50 text-yellow-700 border-yellow-200' },
  PLATINUM: { emoji: '💎', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
};

function formatPhone(raw: string): string {
  // Normalise to 254XXXXXXXXX
  let p = raw.replace(/\D/g, '');
  if (p.startsWith('0')) p = '254' + p.slice(1);
  if (p.startsWith('+')) p = p.slice(1);
  return p;
}

export default function MemberLookupPage() {
  const [phone, setPhone]       = useState('');
  const [result, setResult]     = useState<LookupResult | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [consented, setConsented] = useState(false);

  const lookupMutation = useMutation({
    mutationFn: async (rawPhone: string) => {
      const normalised = formatPhone(rawPhone);
      return apiGet<LookupResult>(`/members/lookup?phone=${normalised}`);
    },
    onSuccess: (data) => {
      setResult(data);
      setNotFound(false);
    },
    onError: (err: any) => {
      setResult(null);
      if (err?.response?.status === 404) {
        setNotFound(true);
      }
    },
  });

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!phone.trim()) return;
    setResult(null);
    setNotFound(false);
    lookupMutation.mutate(phone.trim());
  }

  const totalBalance = result
    ? result.memberships.reduce((sum, m) => sum + parseFloat(m.walletBalance), 0)
    : 0;

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Member Lookup</h1>
        <p className="page-subtitle">Search any member across all chamas by phone number</p>
      </div>

      {/* KDPA notice */}
      <div className="flex items-start gap-3 p-4 rounded-xl bg-blue-50 border border-blue-100 mb-5">
        <Shield className="h-5 w-5 text-blue-500 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-blue-800">KDPA compliance notice</p>
          <p className="text-xs text-blue-700 mt-0.5">
            Member profile lookups are audit-logged under the Kenya Data Protection Act.
            Only perform lookups for legitimate SACCO administration purposes.
            Every search is recorded with your name, role, and timestamp.
          </p>
          <label className="flex items-center gap-2 mt-2 cursor-pointer">
            <input
              type="checkbox"
              checked={consented}
              onChange={(e) => setConsented(e.target.checked)}
              className="rounded border-gray-300 focus:ring-blue-500"
            />
            <span className="text-xs text-blue-700 font-medium">
              I confirm this lookup is for authorised SACCO administration purposes
            </span>
          </label>
        </div>
      </div>

      {/* Search form */}
      <form onSubmit={handleSearch} className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 mb-5">
        <label className="block text-sm font-medium text-gray-700 mb-1.5">
          Member phone number
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              type="tel"
              placeholder="0712 345 678 or 254712345678"
              className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent"
            />
          </div>
          <button
            type="submit"
            disabled={!phone.trim() || !consented || lookupMutation.isPending}
            className="px-4 py-2.5 rounded-lg text-sm font-semibold text-white inline-flex items-center gap-2 disabled:opacity-50 transition-all hover:opacity-90"
            style={{ background: 'var(--primary)' }}
          >
            {lookupMutation.isPending
              ? <><Loader2 className="h-4 w-4 animate-spin" />Searching…</>
              : <><Search className="h-4 w-4" />Search</>}
          </button>
        </div>
        <p className="text-xs text-gray-400 mt-1.5">
          Enter Kenyan mobile number in any format — we'll normalise it automatically
        </p>
      </form>

      {/* Not found */}
      {notFound && (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-amber-50 border border-amber-100 mb-4 animate-fade-in">
          <AlertTriangle className="h-5 w-5 text-amber-500 flex-shrink-0" />
          <div>
            <p className="text-sm font-semibold text-amber-800">No member found</p>
            <p className="text-xs text-amber-700 mt-0.5">
              No member registered with <span className="font-mono font-medium">{phone}</span> in this SACCO.
            </p>
          </div>
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="animate-fade-in space-y-4">
          {/* Identity card */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <div className="flex items-center gap-4 mb-4">
              <div className="w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 text-white font-bold text-lg"
                style={{ background: 'var(--primary)' }}>
                {result.firstName[0]}{result.lastName[0]}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-gray-900 text-lg">
                  {result.firstName} {result.lastName}
                </h3>
                <p className="text-sm text-gray-500 font-mono">{result.phone}</p>
              </div>
            </div>

            {/* Summary stats */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-gray-50 rounded-xl p-3 text-center">
                <p className="text-xs text-gray-400 mb-1">Chamas</p>
                <p className="font-amount font-bold text-lg text-gray-800">{result.memberships.length}</p>
              </div>
              <div className="bg-gray-50 rounded-xl p-3 text-center">
                <p className="text-xs text-gray-400 mb-1">Total wallet</p>
                <p className="font-amount font-bold text-sm text-gray-800">{formatMoney(totalBalance.toFixed(2))}</p>
              </div>
              <div className="bg-gray-50 rounded-xl p-3 text-center">
                <p className="text-xs text-gray-400 mb-1">Top score</p>
                <p className="font-amount font-bold text-lg text-gray-800">
                  {Math.max(...result.memberships.map(m => m.reputationScore))}
                </p>
              </div>
            </div>
          </div>

          {/* Per-chama memberships */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-50">
              <h3 className="text-sm font-semibold text-gray-800">Chama memberships</h3>
            </div>
            <div className="divide-y divide-gray-50">
              {result.memberships.map((m) => {
                const badge = BADGE_CFG[m.reputationBadge];
                return (
                  <div key={m.memberId} className="px-5 py-4 flex items-center gap-4">
                    <div className="w-9 h-9 rounded-xl bg-gray-50 flex items-center justify-center flex-shrink-0">
                      <Building2 className="h-4.5 w-4.5 text-gray-400" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-gray-800">{m.groupName}</p>
                        <span className={cn(
                          'text-[10px] font-bold px-1.5 py-0.5 rounded-full border',
                          m.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200',
                        )}>
                          {m.status}
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 font-mono mt-0.5">{m.memberNumber}</p>
                    </div>

                    <div className="text-right flex-shrink-0 space-y-1">
                      <div className="flex items-center gap-1.5 justify-end">
                        <Wallet className="h-3 w-3 text-gray-400" />
                        <span className="font-amount text-sm font-semibold text-gray-800">
                          {formatMoney(m.walletBalance)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 justify-end">
                        <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full border flex items-center gap-1', badge.cls)}>
                          <span>{badge.emoji}</span>
                          {m.reputationScore}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Audit confirmation */}
          <div className="flex items-center gap-2 text-xs text-gray-400 px-1">
            <Shield className="h-3.5 w-3.5" />
            This lookup has been recorded in the KDPA audit log.
          </div>
        </div>
      )}
    </div>
  );
}