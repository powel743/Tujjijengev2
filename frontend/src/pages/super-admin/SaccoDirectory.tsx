import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Plus, Search, CheckCircle2, XCircle, Building2,
  ChevronRight, Users, TrendingUp, MoreVertical,
  AlertTriangle, PowerOff,
} from 'lucide-react';
import { apiGet } from '@/lib/api';
import { formatMoney, formatMoneyCompact } from '@/lib/money';
import { formatDate } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { TenantRow } from '@/types';

function MpesaBadge({ configured }: { configured: boolean }) {
  return configured ? (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
      <CheckCircle2 className="h-3 w-3" />M-Pesa ✓
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
      <XCircle className="h-3 w-3" />M-Pesa ✗
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={cn(
      'text-[10px] font-semibold px-1.5 py-0.5 rounded-full border',
      status === 'ACTIVE'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : 'bg-gray-100 text-gray-500 border-gray-200',
    )}>
      {status}
    </span>
  );
}

function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded', className)} />;
}

export default function SaccoDirectoryPage() {
  const navigate = useNavigate();
  const [search, setSearch]   = useState('');
  const [mpesaFilter, setMpesa] = useState<'all' | 'configured' | 'missing'>('all');
  const [statusFilter, setStatus] = useState<'all' | 'ACTIVE' | 'SUSPENDED'>('all');

  const { data, isLoading } = useQuery<TenantRow[]>({
    queryKey: ['tenants'],
    queryFn: () => apiGet('/super-admin/tenants'),
    staleTime: 30_000,
  });

  const tenants = (data ?? []).filter((t) => {
    const matchSearch = !search || t.name.toLowerCase().includes(search.toLowerCase()) || t.slug.toLowerCase().includes(search.toLowerCase());
    const matchMpesa  = mpesaFilter === 'all' || (mpesaFilter === 'configured' ? t.mpesaConfigured : !t.mpesaConfigured);
    const matchStatus = statusFilter === 'all' || t.status === statusFilter;
    return matchSearch && matchMpesa && matchStatus;
  });

  const missing = (data ?? []).filter((t) => !t.mpesaConfigured).length;

  return (
    <div className="page-container animate-fade-in">
      {/* Header */}
      <div className="page-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="page-title">SACCO Directory</h1>
          <p className="page-subtitle">
            {data?.length ?? '–'} SACCOs registered
            {missing > 0 && (
              <span className="ml-2 inline-flex items-center gap-1 text-amber-600 text-xs font-medium">
                <AlertTriangle className="h-3 w-3" />{missing} missing M-Pesa credentials
              </span>
            )}
          </p>
        </div>
        <button
          onClick={() => navigate('/super-admin/saccos/new')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-[0.98]"
          style={{ background: '#1C1917' }}
        >
          <Plus className="h-4 w-4" />Create New SACCO
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or slug…"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#1C1917] bg-white"
          />
        </div>
        {[
          { key: 'all', label: 'All M-Pesa' },
          { key: 'configured', label: 'Configured' },
          { key: 'missing', label: 'Missing' },
        ].map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setMpesa(key as typeof mpesaFilter)}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-medium transition-all border',
              mpesaFilter === key
                ? 'bg-gray-900 text-white border-gray-900'
                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50',
            )}
          >
            {label}
          </button>
        ))}
        {[
          { key: 'all', label: 'All status' },
          { key: 'ACTIVE', label: 'Active' },
          { key: 'SUSPENDED', label: 'Suspended' },
        ].map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setStatus(key as typeof statusFilter)}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-medium transition-all border',
              statusFilter === key
                ? 'bg-gray-900 text-white border-gray-900'
                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        {/* Desktop header */}
        <div className="hidden sm:grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 border-b border-gray-50 text-xs font-semibold text-gray-400 uppercase tracking-wide">
          <span>SACCO</span>
          <span>Members</span>
          <span>Monthly Vol.</span>
          <span>M-Pesa</span>
          <span>Status</span>
          <span />
        </div>

        {isLoading ? (
          <div className="divide-y divide-gray-50">
            {[1,2,3,4,5].map(i => (
              <div key={i} className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-4 items-center px-5 py-4">
                <div className="flex items-center gap-3">
                  <Sk className="h-8 w-8 rounded-lg" />
                  <div className="space-y-1.5">
                    <Sk className="h-3.5 w-28" />
                    <Sk className="h-2.5 w-20" />
                  </div>
                </div>
                <Sk className="h-3.5 w-12" />
                <Sk className="h-3.5 w-16" />
                <Sk className="h-5 w-20 rounded-full" />
                <Sk className="h-5 w-14 rounded-full" />
                <Sk className="h-4 w-4 rounded" />
              </div>
            ))}
          </div>
        ) : tenants.length === 0 ? (
          <div className="py-16 text-center">
            <Building2 className="h-8 w-8 text-gray-200 mx-auto mb-2" />
            <p className="text-sm text-gray-400">No SACCOs match these filters</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-50">
            {tenants.map((t) => (
              <div
                key={t.id}
                className="flex flex-col sm:grid sm:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] sm:gap-4 items-start sm:items-center px-5 py-4 hover:bg-gray-50/60 transition-colors cursor-pointer gap-2"
                onClick={() => navigate(`/super-admin/saccos/${t.id}`)}
              >
                {/* SACCO name + slug */}
                <div className="flex items-center gap-3 w-full sm:w-auto">
                  {t.logoUrl ? (
                    <img src={t.logoUrl} alt={t.name} className="h-8 w-8 rounded-lg object-contain border border-gray-100 flex-shrink-0" />
                  ) : (
                    <div
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
                      style={{ background: t.primaryColor }}
                    >
                      {t.name[0]}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{t.name}</p>
                    <p className="text-xs text-gray-400 font-mono">{t.slug}.tujijenge.app</p>
                  </div>
                </div>

                {/* Mobile: inline grid */}
                <div className="flex flex-wrap gap-x-4 gap-y-1 sm:contents w-full">
                  <div className="flex items-center gap-1 text-sm text-gray-700 sm:block">
                    <Users className="h-3.5 w-3.5 text-gray-400 sm:hidden" />
                    <span className="font-medium">{t.memberCount.toLocaleString('en-KE')}</span>
                    <span className="text-xs text-gray-400 sm:hidden"> members</span>
                  </div>
                  <div className="flex items-center gap-1 text-sm text-gray-700 sm:block">
                    <TrendingUp className="h-3.5 w-3.5 text-gray-400 sm:hidden" />
                    <span className="font-amount font-medium">{formatMoneyCompact(t.monthlyVolume)}</span>
                    <span className="text-xs text-gray-400 sm:hidden">/mo</span>
                  </div>
                  <div><MpesaBadge configured={t.mpesaConfigured} /></div>
                  <div><StatusBadge status={t.status} /></div>
                </div>

                {/* Date + arrow */}
                <div className="hidden sm:flex items-center gap-2 flex-shrink-0">
                  <span className="text-xs text-gray-400">{formatDate(t.createdAt)}</span>
                  <ChevronRight className="h-4 w-4 text-gray-300" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Footer count */}
        {tenants.length > 0 && (
          <div className="px-5 py-3 border-t border-gray-50">
            <p className="text-xs text-gray-400">Showing {tenants.length} of {data?.length ?? 0} SACCOs</p>
          </div>
        )}
      </div>
    </div>
  );
}