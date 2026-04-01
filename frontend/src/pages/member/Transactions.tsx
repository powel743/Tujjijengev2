import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Download, Filter, ChevronLeft, ChevronRight,
  CheckCircle2, XCircle, Clock, Search,
} from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { apiGet } from '@/lib/api';
import api from '@/lib/api';
import { formatMoney, parseMoney } from '@/lib/money';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Transaction, TransactionType, PaymentMethod } from '@/types';

const TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'All types' },
  { value: 'CONTRIBUTION', label: 'Contribution' },
  { value: 'LOAN', label: 'Loan' },
  { value: 'PAYOUT', label: 'Payout' },
  { value: 'WITHDRAWAL', label: 'Withdrawal' },
  { value: 'PENALTY', label: 'Penalty' },
];

const METHOD_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'All methods' },
  { value: 'MPESA', label: 'M-Pesa' },
  { value: 'CARD', label: 'Card' },
  { value: 'CASH', label: 'Cash' },
];

const STATUS_ICONS = {
  SUCCESS:  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />,
  PENDING:  <Clock className="h-3.5 w-3.5 text-amber-500" />,
  FAILED:   <XCircle className="h-3.5 w-3.5 text-red-500" />,
  REVERSED: <XCircle className="h-3.5 w-3.5 text-gray-400" />,
};

const METHOD_PILL: Record<string, string> = {
  MPESA: 'bg-green-50 text-green-700',
  CARD:  'bg-blue-50 text-blue-700',
  CASH:  'bg-gray-100 text-gray-600',
};

const INBOUND_TYPES: TransactionType[] = ['CONTRIBUTION', 'LOAN', 'PAYOUT'];
const PAGE_SIZE = 20;

function selectCls() {
  return 'px-2.5 py-2 rounded-lg border border-gray-200 text-xs font-sans bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] appearance-none cursor-pointer';
}

export default function TransactionsPage() {
  const user = useAuthStore((s) => s.user);
  const [page, setPage] = useState(1);
  const [type, setType]   = useState('');
  const [method, setMethod] = useState('');
  const [startDate, setStart] = useState('');
  const [endDate, setEnd]     = useState('');
  const [downloading, setDownloading] = useState(false);

  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(PAGE_SIZE),
    ...(type       ? { type }       : {}),
    ...(method     ? { paymentMethod: method } : {}),
    ...(startDate  ? { startDate }  : {}),
    ...(endDate    ? { endDate }    : {}),
  });

  const { data, isLoading } = useQuery<{ data: Transaction[]; total: number; totalPages: number }>({
    queryKey: ['transactions', page, type, method, startDate, endDate],
    queryFn: () => apiGet(`/admin/transactions?${params}`),
    staleTime: 30_000,
  });

  const transactions = data?.data ?? [];
  const totalPages = data?.totalPages ?? 1;

  // Totals for filtered set
  const filteredIn  = transactions.filter((t) => INBOUND_TYPES.includes(t.type as TransactionType) && t.status === 'SUCCESS')
                                  .reduce((s, t) => s.plus(parseMoney(t.amount)), parseMoney('0'));
  const filteredOut = transactions.filter((t) => !INBOUND_TYPES.includes(t.type as TransactionType) && t.status === 'SUCCESS')
                                  .reduce((s, t) => s.plus(parseMoney(t.amount)), parseMoney('0'));

  async function downloadCsv() {
    setDownloading(true);
    try {
      const csvParams = new URLSearchParams({ ...(type ? { type } : {}), ...(method ? { paymentMethod: method } : {}), ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {}) });
      const res = await api.get(`/reports/transactions/csv?${csvParams}`, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a'); a.href = url; a.download = `transactions-${new Date().toISOString().slice(0,10)}.csv`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch { /* silent */ } finally { setDownloading(false); }
  }

  function resetFilters() { setType(''); setMethod(''); setStart(''); setEnd(''); setPage(1); }

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="page-title">Transactions</h1>
          <p className="page-subtitle">{data?.total ?? '–'} total transactions</p>
        </div>
        <button
          onClick={downloadCsv}
          disabled={downloading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 transition-all disabled:opacity-60"
        >
          <Download className="h-4 w-4" />
          {downloading ? 'Downloading…' : 'Export CSV'}
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 mb-4">
        <div className="flex flex-wrap gap-2 items-center">
          <Filter className="h-4 w-4 text-gray-400 flex-shrink-0" />
          <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className={selectCls()}>
            {TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select value={method} onChange={(e) => { setMethod(e.target.value); setPage(1); }} className={selectCls()}>
            {METHOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <input type="date" value={startDate} onChange={(e) => { setStart(e.target.value); setPage(1); }}
            className={cn(selectCls(), 'text-gray-600')} placeholder="From" />
          <input type="date" value={endDate} onChange={(e) => { setEnd(e.target.value); setPage(1); }}
            className={cn(selectCls(), 'text-gray-600')} placeholder="To" />
          {(type || method || startDate || endDate) && (
            <button onClick={resetFilters} className="text-xs text-gray-400 hover:text-gray-600 underline">Clear</button>
          )}
        </div>
      </div>

      {/* Totals bar */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        {[
          { label: 'Money in',  val: formatMoney(filteredIn),  color: 'text-emerald-600' },
          { label: 'Money out', val: formatMoney(filteredOut), color: 'text-red-600' },
        ].map(({ label, val, color }) => (
          <div key={label} className="bg-white rounded-xl border border-gray-100 shadow-sm px-4 py-3">
            <p className="text-xs text-gray-400">{label}</p>
            <p className={cn('font-amount font-semibold text-sm mt-0.5', color)}>{val}</p>
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="divide-y divide-gray-50">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-3.5">
                <div className="skeleton h-8 w-8 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <div className="skeleton h-3.5 w-32 rounded" />
                  <div className="skeleton h-2.5 w-24 rounded" />
                </div>
                <div className="skeleton h-4 w-20 rounded" />
              </div>
            ))}
          </div>
        ) : transactions.length === 0 ? (
          <div className="py-12 text-center">
            <Search className="h-8 w-8 text-gray-200 mx-auto mb-2" />
            <p className="text-sm text-gray-400">No transactions found for these filters.</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-50">
            {transactions.map((tx) => {
              const isIn = INBOUND_TYPES.includes(tx.type as TransactionType);
              return (
                <div key={tx.id} className="flex items-center gap-3 px-5 py-3.5 hover:bg-gray-50/50 transition-colors">
                  {/* Method pill */}
                  <span className={cn('text-[10px] font-bold px-1.5 py-0.5 rounded flex-shrink-0', METHOD_PILL[tx.paymentMethod] ?? METHOD_PILL.CASH)}>
                    {tx.paymentMethod}
                  </span>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 capitalize">
                      {tx.type.toLowerCase().replace('_', ' ')}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <p className="text-xs text-gray-400">{formatDateTime(tx.date)}</p>
                      {tx.reference && (
                        <span className="text-[10px] font-mono text-gray-400 truncate max-w-[120px]">{tx.reference}</span>
                      )}
                    </div>
                  </div>

                  {/* Amount + status */}
                  <div className="text-right flex-shrink-0">
                    <p className={cn('font-amount font-semibold text-sm', isIn ? 'text-emerald-600' : 'text-red-600')}>
                      {isIn ? '+' : '-'}{formatMoney(tx.amount)}
                    </p>
                    <div className="flex items-center justify-end gap-1 mt-0.5">
                      {STATUS_ICONS[tx.status]}
                      <span className="text-[10px] text-gray-400">{tx.status}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-gray-50">
            <p className="text-xs text-gray-400">Page {page} of {totalPages}</p>
            <div className="flex gap-1">
              <button disabled={page === 1} onClick={() => setPage(p => p - 1)}
                className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition-all">
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button disabled={page === totalPages} onClick={() => setPage(p => p + 1)}
                className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition-all">
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}