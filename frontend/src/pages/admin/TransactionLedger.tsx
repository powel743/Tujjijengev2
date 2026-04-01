import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Download, Filter, ChevronLeft, ChevronRight,
  ArrowUpRight, ArrowDownRight, TrendingUp,
} from 'lucide-react';
import api, { apiGet } from '@/lib/api';
import { formatMoney, formatMoneyCompact, parseMoney } from '@/lib/money';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import Decimal from 'decimal.js';
import type { Transaction, TransactionType, PaymentMethod, TransactionStatus } from '@/types';

const PAGE_SIZE = 50;

type SortDir = 'asc' | 'desc';

const TYPE_CFG: Record<TransactionType, { label: string; cls: string; in: boolean }> = {
  CONTRIBUTION: { label: 'Contribution', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', in: true  },
  LOAN:         { label: 'Loan',         cls: 'bg-blue-50   text-blue-700   border-blue-200',   in: true  },
  PAYOUT:       { label: 'Payout',       cls: 'bg-purple-50 text-purple-700 border-purple-200', in: false },
  WITHDRAWAL:   { label: 'Withdrawal',   cls: 'bg-amber-50  text-amber-700  border-amber-200',  in: false },
  PENALTY:      { label: 'Penalty',      cls: 'bg-red-50    text-red-700    border-red-200',    in: false },
};

const STATUS_CFG: Record<TransactionStatus, string> = {
  SUCCESS:  'bg-emerald-50 text-emerald-700',
  PENDING:  'bg-amber-50   text-amber-700',
  FAILED:   'bg-red-50     text-red-700',
  REVERSED: 'bg-gray-50    text-gray-600',
};

const METHOD_CFG: Record<PaymentMethod, string> = {
  MPESA: 'bg-green-50  text-green-700',
  CARD:  'bg-blue-50   text-blue-700',
  CASH:  'bg-amber-50  text-amber-700',
};

function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

interface Filters {
  startDate: string;
  endDate: string;
  type: TransactionType | '';
  method: PaymentMethod | '';
  status: TransactionStatus | '';
}

function Select<T extends string>({
  label, value, onChange, options,
}: { label: string; value: string; onChange: (v: T | '') => void; options: { v: T; label: string }[] }) {
  return (
    <div>
      <label className="block text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T | '')}
        className="w-full px-2.5 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--primary)] bg-white text-gray-700"
      >
        <option value="">All</option>
        {options.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
      </select>
    </div>
  );
}

export default function TransactionLedgerPage() {
  const [page, setPage]         = useState(1);
  const [sortDir, setSortDir]   = useState<SortDir>('desc');
  const [filters, setFilters]   = useState<Filters>({
    startDate: '', endDate: '', type: '', method: '', status: '',
  });

  // Build query params
  const params = useMemo(() => {
    const p: Record<string, string> = {};
    if (filters.startDate) p.startDate = filters.startDate;
    if (filters.endDate)   p.endDate   = filters.endDate;
    if (filters.type)      p.type      = filters.type;
    return p;
  }, [filters]);

  const { data, isLoading } = useQuery<Transaction[]>({
    queryKey: ['admin-transactions', params],
    queryFn: () => apiGet('/admin/transactions', { params }),
    staleTime: 30_000,
  });

  // Client-side filter by method + status (backend may not support these)
  const filtered = useMemo(() => {
    let list = data ?? [];
    if (filters.method) list = list.filter((t) => t.paymentMethod === filters.method);
    if (filters.status) list = list.filter((t) => t.status === filters.status);
    return [...list].sort((a, b) => {
      const d = new Date(a.date).getTime() - new Date(b.date).getTime();
      return sortDir === 'desc' ? -d : d;
    });
  }, [data, filters.method, filters.status, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated  = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Totals
  const totals = useMemo(() => {
    let inflow  = new Decimal(0);
    let outflow = new Decimal(0);
    for (const tx of filtered) {
      if (tx.status !== 'SUCCESS') continue;
      if (TYPE_CFG[tx.type]?.in) inflow  = inflow.plus(parseMoney(tx.amount));
      else                        outflow = outflow.plus(parseMoney(tx.amount));
    }
    return { inflow, outflow };
  }, [filtered]);

  async function downloadCsv() {
    const res = await api.get('/reports/transactions/csv', {
      params,
      responseType: 'blob',
    });
    const url = URL.createObjectURL(new Blob([res.data]));
    const a   = document.createElement('a');
    a.href = url;
    a.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function setFilter<K extends keyof Filters>(key: K, val: Filters[K]) {
    setFilters((prev) => ({ ...prev, [key]: val }));
    setPage(1);
  }

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header flex items-center justify-between">
        <div>
          <h1 className="page-title">Transaction Ledger</h1>
          <p className="page-subtitle">
            {isLoading ? 'Loading…' : `${filtered.length.toLocaleString('en-KE')} transactions`}
          </p>
        </div>
        <button
          onClick={downloadCsv}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 text-sm font-semibold text-gray-700 bg-white hover:bg-gray-50 transition-all"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Totals bar */}
      {!isLoading && (
        <div className="grid grid-cols-3 gap-3 mb-5">
          {[
            { label: 'Total inflow',  value: totals.inflow,  icon: ArrowUpRight,   color: 'text-emerald-600' },
            { label: 'Total outflow', value: totals.outflow, icon: ArrowDownRight,  color: 'text-red-500' },
            { label: 'Net',           value: totals.inflow.minus(totals.outflow), icon: TrendingUp, color: 'text-gray-900' },
          ].map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="bg-white rounded-xl border border-gray-100 shadow-sm px-4 py-3 flex items-center gap-3">
              <Icon className={cn('h-4 w-4 flex-shrink-0', color)} />
              <div className="min-w-0">
                <p className="text-[10px] text-gray-400">{label}</p>
                <p className={cn('font-amount font-bold text-sm', color)}>
                  {formatMoneyCompact(value.toFixed(2))}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 mb-4">
        <div className="flex items-center gap-2 mb-3">
          <Filter className="h-4 w-4 text-gray-400" />
          <span className="text-xs font-semibold text-gray-600">Filters</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1">From</label>
            <input type="date" value={filters.startDate}
              onChange={(e) => setFilter('startDate', e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--primary)]" />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1">To</label>
            <input type="date" value={filters.endDate}
              onChange={(e) => setFilter('endDate', e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--primary)]" />
          </div>
          <Select label="Type" value={filters.type} onChange={(v) => setFilter('type', v)}
            options={Object.entries(TYPE_CFG).map(([v, c]) => ({ v: v as TransactionType, label: c.label }))} />
          <Select label="Method" value={filters.method} onChange={(v) => setFilter('method', v)}
            options={[
              { v: 'MPESA' as PaymentMethod, label: 'M-Pesa' },
              { v: 'CARD' as PaymentMethod,  label: 'Card' },
              { v: 'CASH' as PaymentMethod,  label: 'Cash' },
            ]} />
          <Select label="Status" value={filters.status} onChange={(v) => setFilter('status', v)}
            options={[
              { v: 'SUCCESS' as TransactionStatus,  label: 'Success' },
              { v: 'PENDING' as TransactionStatus,  label: 'Pending' },
              { v: 'FAILED' as TransactionStatus,   label: 'Failed' },
              { v: 'REVERSED' as TransactionStatus, label: 'Reversed' },
            ]} />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {/* Header */}
          <div className="min-w-[700px] grid grid-cols-[1.2fr_1fr_1fr_1fr_1fr_0.8fr_0.7fr] gap-2 px-5 py-3 bg-gray-50/70 border-b border-gray-100">
            <button
              onClick={() => setSortDir((d) => d === 'desc' ? 'asc' : 'desc')}
              className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 text-left hover:text-gray-600 flex items-center gap-1"
            >
              Date {sortDir === 'desc' ? '↓' : '↑'}
            </button>
            {['Reference', 'Member', 'Type', 'Amount', 'Method', 'Status'].map((h) => (
              <span key={h} className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{h}</span>
            ))}
          </div>

          {/* Rows */}
          {isLoading ? (
            <div className="min-w-[700px] divide-y divide-gray-50">
              {[...Array(8)].map((_, i) => (
                <div key={i} className="grid grid-cols-[1.2fr_1fr_1fr_1fr_1fr_0.8fr_0.7fr] gap-2 px-5 py-3.5 items-center">
                  {[...Array(7)].map((_, j) => <Sk key={j} className="h-3.5" />)}
                </div>
              ))}
            </div>
          ) : paginated.length === 0 ? (
            <div className="py-16 text-center text-sm text-gray-400">
              No transactions match the current filters
            </div>
          ) : (
            <div className="min-w-[700px] divide-y divide-gray-50">
              {paginated.map((tx) => {
                const typeCfg = TYPE_CFG[tx.type];
                return (
                  <div key={tx.id} className="grid grid-cols-[1.2fr_1fr_1fr_1fr_1fr_0.8fr_0.7fr] gap-2 px-5 py-3 items-center hover:bg-gray-50/50 transition-colors">
                    <div>
                      <p className="text-xs text-gray-700">{formatDateTime(tx.date)}</p>
                    </div>
                    <p className="text-xs font-mono text-gray-500 truncate">{tx.reference ?? '—'}</p>
                    <p className="text-xs text-gray-700 truncate">{tx.memberName ?? '—'}</p>
                    <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full border self-start', typeCfg?.cls)}>
                      {typeCfg?.label ?? tx.type}
                    </span>
                    <div>
                      <p className={cn('font-amount text-sm font-semibold', typeCfg?.in ? 'text-emerald-600' : 'text-red-600')}>
                        {typeCfg?.in ? '+' : '-'}{formatMoney(tx.amount)}
                      </p>
                      {tx.fee && (
                        <p className="text-[10px] text-gray-400">fee {formatMoney(tx.fee)}</p>
                      )}
                    </div>
                    <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full self-start', METHOD_CFG[tx.paymentMethod])}>
                      {tx.paymentMethod}
                    </span>
                    <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full self-start', STATUS_CFG[tx.status])}>
                      {tx.status}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pagination */}
        {!isLoading && filtered.length > PAGE_SIZE && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-gray-50 bg-gray-50/30">
            <p className="text-xs text-gray-400">
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length.toLocaleString('en-KE')}
            </p>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition-all"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-xs font-semibold text-gray-600 px-2">
                {page} / {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition-all"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}