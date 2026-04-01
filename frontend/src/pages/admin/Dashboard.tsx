import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Users, Building2, TrendingUp, AlertTriangle,
  ArrowUpRight, ArrowDownRight, ChevronRight,
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, PieChart, Pie, Cell, Legend,
} from 'recharts';
import { apiGet } from '@/lib/api';
import { formatMoney, formatMoneyCompact, parseMoney } from '@/lib/money';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { AdminDashboard, Transaction } from '@/types';

// ─── Skeleton ─────────────────────────────────────────────────────────────────
function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────
interface KpiProps {
  title: string;
  value: React.ReactNode;
  sub?: string;
  icon: React.ReactNode;
  accent: string;
  trend?: number;
  loading?: boolean;
}
function KpiCard({ title, value, sub, icon, accent, trend, loading }: KpiProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 card-hover">
      <div className="flex items-start justify-between mb-3">
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">{title}</p>
        <div className="h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ background: `${accent}18` }}>
          {icon}
        </div>
      </div>
      {loading
        ? <Sk className="h-7 w-32 mb-1" />
        : <div className="text-2xl font-amount font-bold text-gray-900 leading-tight">{value}</div>
      }
      <div className="flex items-center gap-2 mt-1">
        {trend !== undefined && !loading && (
          <span className={cn(
            'flex items-center gap-0.5 text-xs font-semibold',
            trend >= 0 ? 'text-emerald-600' : 'text-red-500',
          )}>
            {trend >= 0
              ? <ArrowUpRight className="h-3 w-3" />
              : <ArrowDownRight className="h-3 w-3" />}
            {Math.abs(trend).toFixed(1)}%
          </span>
        )}
        {sub && <p className="text-xs text-gray-400">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Custom chart tooltip ─────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-lg px-3 py-2 text-xs">
      <p className="font-medium text-gray-700 mb-1">{label}</p>
      {payload.map((p: any) => (
        <p key={p.dataKey} style={{ color: p.color }}>
          {p.name}:{' '}
          <span className="font-amount font-semibold">
            {p.name === 'Volume' ? formatMoneyCompact(p.value) : p.value}
          </span>
        </p>
      ))}
    </div>
  );
}

// ─── Payment method donut ─────────────────────────────────────────────────────
const METHOD_COLORS: Record<string, string> = {
  MPESA: '#10B981',
  CARD: '#3B82F6',
  CASH: '#F59E0B',
};

function PaymentDonut({ data }: { data: AdminDashboard['paymentMethodBreakdown'] }) {
  const chartData = data.map((d) => ({
    name: d.method,
    value: d.percentage,
    count: d.count,
  }));

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <h3 className="text-sm font-semibold text-gray-800 mb-4">Payment methods</h3>
      <ResponsiveContainer width="100%" height={180}>
        <PieChart>
          <Pie
            data={chartData}
            cx="50%"
            cy="50%"
            innerRadius={50}
            outerRadius={72}
            dataKey="value"
            strokeWidth={2}
          >
            {chartData.map((entry) => (
              <Cell key={entry.name} fill={METHOD_COLORS[entry.name] ?? '#9ca3af'} />
            ))}
          </Pie>
          <Tooltip
            formatter={(value: number, name: string) => [`${value.toFixed(1)}%`, name]}
            contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e5e7eb' }}
          />
          <Legend
            iconType="circle"
            iconSize={8}
            formatter={(value) => <span className="text-xs text-gray-600">{value}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── Recent transaction row ───────────────────────────────────────────────────
const METHOD_PILL: Record<string, string> = {
  MPESA: 'bg-emerald-50 text-emerald-700',
  CARD:  'bg-blue-50 text-blue-700',
  CASH:  'bg-amber-50 text-amber-700',
};

function TxRow({ tx }: { tx: Transaction }) {
  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-gray-50 last:border-0">
      <span className={cn('text-[10px] font-bold px-1.5 py-0.5 rounded flex-shrink-0',
        METHOD_PILL[tx.paymentMethod] ?? METHOD_PILL.CASH)}>
        {tx.paymentMethod}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-gray-800 truncate capitalize">
          {tx.type.toLowerCase().replace('_', ' ')}
          {tx.memberName && <span className="text-gray-400 font-normal"> · {tx.memberName}</span>}
        </p>
        <p className="text-[10px] text-gray-400">{formatDateTime(tx.date)}</p>
      </div>
      <span className={cn('text-xs font-amount font-semibold flex-shrink-0',
        ['CONTRIBUTION','LOAN','PAYOUT'].includes(tx.type) ? 'text-emerald-600' : 'text-red-600')}>
        {formatMoney(tx.amount)}
      </span>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function AdminDashboardPage() {
  const navigate = useNavigate();

  const { data, isLoading } = useQuery<AdminDashboard>({
    queryKey: ['admin-dashboard'],
    queryFn: () => apiGet('/admin/dashboard'),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const volumeChartData = (data?.volumeTrend ?? []).map((d) => ({
    date: d.date,
    Volume: parseMoney(d.amount).toNumber(),
  }));

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Dashboard</h1>
        <p className="page-subtitle">SACCO overview · refreshes every 60s</p>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard title="Total Members" loading={isLoading}
          value={(data?.totalMembers ?? 0).toLocaleString('en-KE')}
          sub="registered members" accent="#1E40AF"
          icon={<Users className="h-4 w-4 text-blue-600" />}
        />
        <KpiCard title="Active Chamas" loading={isLoading}
          value={data?.activeChamas ?? '–'}
          sub="running cycles" accent="#7C3AED"
          icon={<Building2 className="h-4 w-4 text-purple-600" />}
        />
        <KpiCard title="Monthly Volume" loading={isLoading}
          value={data ? formatMoneyCompact(data.monthlyVolume) : '–'}
          sub="this month" accent="#10B981" trend={data?.volumeTrendPercent}
          icon={<TrendingUp className="h-4 w-4 text-emerald-600" />}
        />
        <KpiCard title="Default Rate" loading={isLoading}
          value={data ? `${data.loanDefaultRate.toFixed(1)}%` : '–'}
          sub={data ? `${data.defaultedLoanCount} defaulted loans` : ''}
          accent="#EF4444"
          icon={<AlertTriangle className="h-4 w-4 text-red-500" />}
        />
      </div>

      {/* Loan health bar */}
      {!isLoading && data && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 mb-6">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-gray-800">Loan health</h3>
            <span className={cn(
              'text-xs font-semibold px-2 py-0.5 rounded-full border',
              data.loanDefaultRate < 5
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : data.loanDefaultRate < 15
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : 'bg-red-50 text-red-700 border-red-200',
            )}>
              {data.loanDefaultRate < 5 ? 'Healthy' : data.loanDefaultRate < 15 ? 'Elevated' : 'Critical'}
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs text-gray-500 mb-2">
            <span>{data.activeLoanCount} active</span>
            <span>·</span>
            <span className={data.defaultedLoanCount > 0 ? 'text-red-600 font-medium' : ''}>
              {data.defaultedLoanCount} defaulted
            </span>
          </div>
          <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${Math.min(data.loanDefaultRate, 100)}%`,
                background: data.loanDefaultRate < 5 ? '#10B981' : data.loanDefaultRate < 15 ? '#F59E0B' : '#EF4444',
              }}
            />
          </div>
        </div>
      )}

      {/* Charts + recent transactions */}
      <div className="grid lg:grid-cols-3 gap-4 mb-6">
        {/* Volume trend — spans 2 cols */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-gray-100 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-gray-800 mb-4">30-day collection volume (KES)</h3>
          {isLoading
            ? <Sk className="h-44" />
            : (
              <ResponsiveContainer width="100%" height={176}>
                <LineChart data={volumeChartData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false}
                    tickFormatter={(v) => v >= 1_000_000 ? `${(v/1_000_000).toFixed(1)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}K` : v} />
                  <Tooltip content={<ChartTooltip />} />
                  <Line type="monotone" dataKey="Volume" stroke="var(--primary)" strokeWidth={2} dot={false} name="Volume" />
                </LineChart>
              </ResponsiveContainer>
            )
          }
        </div>

        {/* Payment donut */}
        {isLoading
          ? <Sk className="h-64" />
          : data?.paymentMethodBreakdown.length
          ? <PaymentDonut data={data.paymentMethodBreakdown} />
          : <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 flex items-center justify-center text-sm text-gray-400">No payment data</div>
        }
      </div>

      {/* Top chamas + recent transactions */}
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Top chamas */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-50">
            <h3 className="text-sm font-semibold text-gray-800">Top chamas by volume</h3>
            <button onClick={() => navigate('/admin/chamas')}
              className="text-xs font-medium flex items-center gap-1 hover:opacity-70"
              style={{ color: 'var(--primary)' }}>
              All <ChevronRight className="h-3 w-3" />
            </button>
          </div>
          {isLoading
            ? <div className="p-4 space-y-3">{[1,2,3,4,5].map(i => <Sk key={i} className="h-8" />)}</div>
            : (data?.topGroups ?? []).length === 0
            ? <div className="py-10 text-center text-sm text-gray-400">No chama data yet</div>
            : (
              <div className="divide-y divide-gray-50">
                {(data?.topGroups ?? []).slice(0, 5).map((g, i) => (
                  <div key={g.id} className="flex items-center gap-3 px-5 py-3 hover:bg-gray-50/50 transition-colors cursor-pointer"
                    onClick={() => navigate(`/admin/chamas`)}>
                    <span className="text-xs font-bold text-gray-400 w-4 flex-shrink-0">{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">{g.name}</p>
                      <p className="text-xs text-gray-400">{g.memberCount} members</p>
                    </div>
                    <span className="font-amount text-sm font-semibold text-gray-700 flex-shrink-0">
                      {formatMoneyCompact(g.volume)}
                    </span>
                  </div>
                ))}
              </div>
            )
          }
        </div>

        {/* Recent transactions */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-50">
            <h3 className="text-sm font-semibold text-gray-800">Recent transactions</h3>
            <button onClick={() => navigate('/admin/transactions')}
              className="text-xs font-medium flex items-center gap-1 hover:opacity-70"
              style={{ color: 'var(--primary)' }}>
              All <ChevronRight className="h-3 w-3" />
            </button>
          </div>
          <div className="px-5 py-1">
            {isLoading
              ? <div className="space-y-3 py-3">{[1,2,3,4,5].map(i => <Sk key={i} className="h-8" />)}</div>
              : (data?.recentTransactions ?? []).length === 0
              ? <div className="py-10 text-center text-sm text-gray-400">No transactions yet</div>
              : (data?.recentTransactions ?? []).slice(0, 8).map((tx) => (
                  <TxRow key={tx.id} tx={tx} />
                ))
            }
          </div>
        </div>
      </div>
    </div>
  );
}