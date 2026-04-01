import { useQuery } from '@tanstack/react-query';
import {
  Building2, Users, TrendingUp, DollarSign,
  CheckCircle2, XCircle, ArrowUpRight, ArrowDownRight,
  BarChart3, AlertTriangle,
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { apiGet } from '@/lib/api';
import { formatMoney, formatMoneyCompact, parseMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { PlatformStats } from '@/types';

// ─── Skeleton ─────────────────────────────────────────────────────────────────
function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

// ─── KPI card ─────────────────────────────────────────────────────────────────
interface KpiProps {
  title: string;
  value: React.ReactNode;
  sub?: string;
  icon: React.ReactNode;
  accent: string;
  trend?: number;          // % change — positive green, negative red
  loading?: boolean;
}
function KpiCard({ title, value, sub, icon, accent, trend, loading }: KpiProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <div className="flex items-start justify-between mb-3">
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">{title}</p>
        <div className="h-8 w-8 rounded-lg flex items-center justify-center" style={{ background: `${accent}18` }}>
          {icon}
        </div>
      </div>
      {loading ? <Sk className="h-7 w-28 mb-1" /> : (
        <div className="text-2xl font-amount font-bold text-gray-900 leading-tight">{value}</div>
      )}
      <div className="flex items-center gap-2 mt-1">
        {trend !== undefined && !loading && (
          <span className={cn('flex items-center gap-0.5 text-xs font-semibold', trend >= 0 ? 'text-emerald-600' : 'text-red-500')}>
            {trend >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            {Math.abs(trend)}%
          </span>
        )}
        {sub && <p className="text-xs text-gray-400">{sub}</p>}
      </div>
    </div>
  );
}

// ─── M-Pesa status summary ────────────────────────────────────────────────────
function MpesaStatusBar({ configured, missing }: { configured: number; missing: number }) {
  const total = configured + missing;
  const pct   = total > 0 ? Math.round((configured / total) * 100) : 0;
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-gray-800">M-Pesa credential status</h3>
        <span className="text-xs text-gray-400">{configured}/{total} SACCOs configured</span>
      </div>
      <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden mb-2">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${pct}%`, background: '#10B981' }}
        />
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-1 text-emerald-600">
          <CheckCircle2 className="h-3 w-3" />{configured} configured
        </span>
        {missing > 0 && (
          <span className="flex items-center gap-1 text-amber-600">
            <AlertTriangle className="h-3 w-3" />{missing} missing credentials
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Custom tooltip ───────────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-lg px-3 py-2 text-xs">
      <p className="font-medium text-gray-700 mb-1">{label}</p>
      {payload.map((p: any) => (
        <p key={p.dataKey} style={{ color: p.color }}>
          {p.name}: <span className="font-amount font-semibold">
            {p.name === 'Volume' ? formatMoneyCompact(p.value) : p.value}
          </span>
        </p>
      ))}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function SuperAdminDashboardPage() {
  const { data: stats, isLoading } = useQuery<PlatformStats>({
    queryKey: ['platform-stats'],
    queryFn: () => apiGet('/super-admin/platform-stats'),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  // Merge growth series for combined chart
  const volumeData = stats?.volumeGrowth?.map((d) => ({
    month: d.month,
    Volume: parseMoney(d.amount).toNumber(),
  })) ?? [];

  const memberData = stats?.memberGrowth?.map((d) => ({
    month: d.month,
    Members: d.count,
  })) ?? [];

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Platform Dashboard</h1>
        <p className="page-subtitle">Live overview of all SACCOs on Tujijenge</p>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard title="Total SACCOs"       loading={isLoading} value={stats?.totalSaccos ?? '–'}
          sub="registered tenants" accent="#1E40AF" icon={<Building2 className="h-4 w-4 text-blue-600" />} />
        <KpiCard title="Total Members"      loading={isLoading} value={(stats?.totalMembers ?? 0).toLocaleString('en-KE')}
          sub="across all SACCOs" accent="#7C3AED" icon={<Users className="h-4 w-4 text-purple-600" />} />
        <KpiCard title="Monthly Volume"     loading={isLoading} value={stats ? formatMoneyCompact(stats.totalVolumeThisMonth) : '–'}
          sub="this month" accent="#10B981" icon={<TrendingUp className="h-4 w-4 text-emerald-600" />} />
        <KpiCard title="Platform MRR"       loading={isLoading} value={stats ? formatMoneyCompact(stats.platformMrr) : '–'}
          sub="recurring revenue" accent="#F59E0B" icon={<DollarSign className="h-4 w-4 text-amber-500" />} />
      </div>

      {/* M-Pesa status + Default rate */}
      <div className="grid lg:grid-cols-2 gap-4 mb-6">
        {isLoading
          ? <><Sk className="h-24" /><Sk className="h-24" /></>
          : (
            <>
              <MpesaStatusBar
                configured={stats?.mpesaConfiguredCount ?? 0}
                missing={stats?.mpesaMissingCount ?? 0}
              />
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-gray-800">Platform loan default rate</h3>
                  <span className={cn(
                    'text-xs font-semibold px-2 py-0.5 rounded-full border',
                    (stats?.platformDefaultRate ?? 0) < 5
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : (stats?.platformDefaultRate ?? 0) < 15
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-red-50 text-red-700 border-red-200',
                  )}>
                    {stats?.platformDefaultRate?.toFixed(1) ?? '–'}%
                  </span>
                </div>
                <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${Math.min(stats?.platformDefaultRate ?? 0, 100)}%`,
                      background: (stats?.platformDefaultRate ?? 0) < 5 ? '#10B981' : (stats?.platformDefaultRate ?? 0) < 15 ? '#F59E0B' : '#EF4444',
                    }}
                  />
                </div>
                <p className="text-xs text-gray-400 mt-2">
                  {(stats?.platformDefaultRate ?? 0) < 5
                    ? 'Healthy — within acceptable range'
                    : (stats?.platformDefaultRate ?? 0) < 15
                    ? 'Elevated — monitor closely'
                    : 'Critical — immediate review needed'}
                </p>
              </div>
            </>
          )
        }
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-4 mb-6">
        {/* Volume chart */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-gray-800 mb-4">Monthly volume (KES)</h3>
          {isLoading ? <Sk className="h-40" /> : (
            <ResponsiveContainer width="100%" height={160}>
              <LineChart data={volumeData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false}
                  tickFormatter={(v) => v >= 1_000_000 ? `${(v/1_000_000).toFixed(1)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}K` : v} />
                <Tooltip content={<ChartTooltip />} />
                <Line type="monotone" dataKey="Volume" stroke="#1E40AF" strokeWidth={2} dot={false} name="Volume" />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Member growth chart */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-gray-800 mb-4">Member growth</h3>
          {isLoading ? <Sk className="h-40" /> : (
            <ResponsiveContainer width="100%" height={160}>
              <LineChart data={memberData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip />} />
                <Line type="monotone" dataKey="Members" stroke="#10B981" strokeWidth={2} dot={false} name="Members" />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Top SACCOs by volume */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-50 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-800">Top SACCOs by volume this month</h3>
          <BarChart3 className="h-4 w-4 text-gray-400" />
        </div>
        {isLoading ? (
          <div className="divide-y divide-gray-50">
            {[1,2,3,4,5].map(i => (
              <div key={i} className="flex items-center gap-3 px-5 py-3.5">
                <Sk className="h-4 w-6 rounded" />
                <Sk className="flex-1 h-3.5 rounded" />
                <Sk className="h-3.5 w-20 rounded" />
              </div>
            ))}
          </div>
        ) : stats?.saccosByVolume?.length ? (
          <div className="divide-y divide-gray-50">
            {stats.saccosByVolume.slice(0, 10).map((sacco, i) => (
              <div key={sacco.id} className="flex items-center gap-4 px-5 py-3.5 hover:bg-gray-50/50 transition-colors">
                <span className="text-xs font-bold text-gray-400 w-5 text-center flex-shrink-0">
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">{sacco.name}</p>
                  <p className="text-xs text-gray-400">{sacco.memberCount.toLocaleString('en-KE')} members · {sacco.slug}</p>
                </div>
                {/* Volume bar */}
                <div className="hidden sm:block w-24">
                  <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.round((parseMoney(sacco.volume).toNumber() / parseMoney(stats.saccosByVolume[0].volume).toNumber()) * 100)}%`,
                        background: 'var(--primary)',
                      }}
                    />
                  </div>
                </div>
                <span className="font-amount text-sm font-semibold text-gray-700 flex-shrink-0">
                  {formatMoneyCompact(sacco.volume)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-10 text-center text-sm text-gray-400">No data available</div>
        )}
      </div>
    </div>
  );
}