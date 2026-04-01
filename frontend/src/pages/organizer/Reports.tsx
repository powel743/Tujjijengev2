import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Download, FileText, Users, CreditCard,
  BarChart3, Printer, Loader2, Calendar,
  ChevronDown,
} from 'lucide-react';
import api, { apiGet } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { Group } from '@/types';

// ─── Report type config ───────────────────────────────────────────────────────
interface ReportType {
  id: string;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  endpoint: (params: ReportParams) => string;
  printEndpoint?: (params: ReportParams) => string;
  requiresGroup?: boolean;
}

interface ReportParams {
  startDate: string;
  endDate: string;
  groupId: string;
}

const REPORTS: ReportType[] = [
  {
    id: 'transactions',
    label: 'Transaction Report',
    desc: 'All money movements across selected chamas and date range',
    icon: CreditCard,
    endpoint: ({ startDate, endDate, groupId }) => {
      const p = new URLSearchParams();
      if (startDate) p.set('startDate', startDate);
      if (endDate)   p.set('endDate',   endDate);
      if (groupId)   p.set('groupId',   groupId);
      return `/reports/transactions/csv?${p}`;
    },
    printEndpoint: ({ startDate, endDate, groupId }) => {
      const p = new URLSearchParams();
      if (startDate) p.set('startDate', startDate);
      if (endDate)   p.set('endDate',   endDate);
      if (groupId)   p.set('groupId',   groupId);
      return `/reports/transactions/pdf?${p}`;
    },
  },
  {
    id: 'contributions',
    label: 'Member Contributions',
    desc: 'Per-member contribution breakdown showing paid/unpaid per cycle',
    icon: Users,
    endpoint: ({ groupId }) => `/reports/members/${groupId || 'all'}/csv`,
    requiresGroup: false,
  },
  {
    id: 'loans',
    label: 'Loan Register',
    desc: 'All loans across all statuses — active, repaid, and defaulted',
    icon: FileText,
    endpoint: ({ startDate, endDate }) => {
      const p = new URLSearchParams();
      if (startDate) p.set('startDate', startDate);
      if (endDate)   p.set('endDate',   endDate);
      return `/reports/loans/csv?${p}`;
    },
  },
  {
    id: 'cycles',
    label: 'Cycle Summary',
    desc: 'Historical cycle data with pot amounts and completion rates',
    icon: BarChart3,
    endpoint: ({ groupId }) => `/reports/cycles/${groupId || 'all'}/csv`,
    requiresGroup: false,
  },
];

function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

// ─── Report card ──────────────────────────────────────────────────────────────
interface ReportCardProps {
  report: ReportType;
  params: ReportParams;
  disabled: boolean;
}

function ReportCard({ report, params, disabled }: ReportCardProps) {
  const [csvLoading,   setCsvLoading]   = useState(false);
  const [printLoading, setPrintLoading] = useState(false);
  const Icon = report.icon;

  async function downloadCsv() {
    if (disabled) return;
    setCsvLoading(true);
    try {
      const endpoint = report.endpoint(params);
      const res = await api.get(endpoint, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${report.id}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error('CSV download failed', err);
    } finally {
      setCsvLoading(false);
    }
  }

  async function openPdf() {
    if (!report.printEndpoint || disabled) return;
    setPrintLoading(true);
    try {
      const endpoint = report.printEndpoint(params);
      const res = await api.get(endpoint, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([res.data], { type: 'text/html' }));
      const win = window.open(url, '_blank');
      // Give the browser time to load then trigger print dialog
      setTimeout(() => {
        try { win?.print(); } catch {}
        URL.revokeObjectURL(url);
      }, 800);
    } catch (err: any) {
      console.error('Print report failed', err);
    } finally {
      setPrintLoading(false);
    }
  }

  return (
    <div className={cn(
      'bg-white rounded-xl border shadow-sm p-5 transition-all',
      disabled ? 'border-gray-100 opacity-60' : 'border-gray-100 card-hover',
    )}>
      <div className="flex items-start gap-4 mb-4">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: 'var(--primary)18' }}>
          <Icon className="h-5 w-5" style={{ color: 'var(--primary)' }} />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-gray-800 text-sm">{report.label}</h3>
          <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">{report.desc}</p>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={downloadCsv}
          disabled={disabled || csvLoading}
          className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold text-gray-700 bg-white border-gray-200 hover:bg-gray-50 transition-colors disabled:opacity-50"
        >
          {csvLoading
            ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Generating…</>
            : <><Download className="h-3.5 w-3.5" />Download CSV</>}
        </button>

        {report.printEndpoint && (
          <button
            onClick={openPdf}
            disabled={disabled || printLoading}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold border-gray-200 bg-white hover:bg-gray-50 transition-colors disabled:opacity-50 text-gray-700"
          >
            {printLoading
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Opening…</>
              : <><Printer className="h-3.5 w-3.5" />Print PDF</>}
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function ReportsPage() {
  const [startDate, setStart] = useState('');
  const [endDate,   setEnd]   = useState('');
  const [groupId,   setGroup] = useState('');

  // Load organizer's chamas for the group selector
  const { data: groups = [], isLoading: loadingGroups } = useQuery<Group[]>({
    queryKey: ['organizer-groups-simple'],
    queryFn: () => apiGet('/organizer/groups'),
    staleTime: 60_000,
  });

  const activeGroups = groups.filter((g) => g.status === 'ACTIVE');
  const params: ReportParams = { startDate, endDate, groupId };

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Reports</h1>
        <p className="page-subtitle">Export transaction history, contributions, loans, and cycle data</p>
      </div>

      {/* ── Filters ────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <Calendar className="h-4 w-4 text-gray-400" />
          <h2 className="text-sm font-semibold text-gray-700">Report filters</h2>
          <span className="text-xs text-gray-400 ml-auto">Leave blank for all-time</span>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          {/* Date range */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">From date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStart(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">To date</label>
            <input
              type="date"
              value={endDate}
              min={startDate}
              onChange={(e) => setEnd(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent"
            />
          </div>

          {/* Chama selector */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Chama</label>
            <div className="relative">
              {loadingGroups
                ? <Sk className="h-10" />
                : (
                  <>
                    <select
                      value={groupId}
                      onChange={(e) => setGroup(e.target.value)}
                      className="w-full appearance-none px-3 py-2.5 pr-8 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent text-gray-700"
                    >
                      <option value="">All chamas</option>
                      {activeGroups.map((g) => (
                        <option key={g.id} value={g.id}>{g.name}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                  </>
                )}
            </div>
          </div>
        </div>

        {/* Active filter summary */}
        {(startDate || endDate || groupId) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {startDate && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--primary)]/10 text-xs font-medium" style={{ color: 'var(--primary)' }}>
                From {startDate}
                <button onClick={() => setStart('')} className="hover:opacity-70 text-lg leading-none">×</button>
              </span>
            )}
            {endDate && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--primary)]/10 text-xs font-medium" style={{ color: 'var(--primary)' }}>
                To {endDate}
                <button onClick={() => setEnd('')} className="hover:opacity-70 text-lg leading-none">×</button>
              </span>
            )}
            {groupId && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--primary)]/10 text-xs font-medium" style={{ color: 'var(--primary)' }}>
                {activeGroups.find(g => g.id === groupId)?.name ?? 'Selected chama'}
                <button onClick={() => setGroup('')} className="hover:opacity-70 text-lg leading-none">×</button>
              </span>
            )}
            <button
              onClick={() => { setStart(''); setEnd(''); setGroup(''); }}
              className="text-xs text-gray-400 hover:text-gray-600 transition-colors px-1"
            >
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* ── Report cards grid ───────────────────────────────────────────── */}
      <div className="grid sm:grid-cols-2 gap-4">
        {REPORTS.map((report) => (
          <ReportCard
            key={report.id}
            report={report}
            params={params}
            disabled={false}
          />
        ))}
      </div>

      {/* Usage note */}
      <div className="mt-5 px-1">
        <p className="text-xs text-gray-400">
          <strong className="text-gray-500">CSV files</strong> open in Excel, Google Sheets, or any spreadsheet app.
          {' '}<strong className="text-gray-500">Print PDF</strong> opens a formatted HTML report in a new tab — use your browser's
          print dialog (<kbd className="text-[10px] font-mono bg-gray-100 px-1 py-0.5 rounded">Ctrl+P</kbd> / <kbd className="text-[10px] font-mono bg-gray-100 px-1 py-0.5 rounded">⌘P</kbd>) to save as PDF.
        </p>
      </div>
    </div>
  );
}