import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Shield, ChevronDown, ChevronUp, Filter,
  User, Search,
} from 'lucide-react';
import { useQuery as useSearchQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { AuditLogEntry, UserRole } from '@/types';

const ROLE_CFG: Record<UserRole, { label: string; cls: string }> = {
  SUPER_ADMIN: { label: 'Super Admin', cls: 'bg-red-50    text-red-700    border-red-200' },
  SACCO_ADMIN: { label: 'Admin',       cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  ORGANIZER:   { label: 'Organizer',   cls: 'bg-blue-50   text-blue-700   border-blue-200' },
  MEMBER:      { label: 'Member',      cls: 'bg-gray-50   text-gray-600   border-gray-200' },
};

// Colour-code action categories
function actionColor(action: string): string {
  if (action.startsWith('APPROVE') || action.startsWith('CREATE') || action.startsWith('LOGIN'))
    return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (action.startsWith('REJECT') || action.startsWith('SUSPEND') || action.startsWith('DELETE') || action.startsWith('DEFAULT'))
    return 'text-red-700 bg-red-50 border-red-200';
  if (action.startsWith('PATCH') || action.startsWith('UPDATE') || action.startsWith('CONFIG'))
    return 'text-blue-700 bg-blue-50 border-blue-200';
  if (action.startsWith('LOOKUP') || action.startsWith('EXPORT') || action.startsWith('VIEW'))
    return 'text-amber-700 bg-amber-50 border-amber-200';
  return 'text-gray-600 bg-gray-50 border-gray-200';
}

function humaniseAction(action: string): string {
  return action.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

// ─── Expandable log entry ─────────────────────────────────────────────────────
function LogRow({ entry }: { entry: AuditLogEntry }) {
  const [open, setOpen] = useState(false);
  const roleCfg = ROLE_CFG[entry.actorRole] ?? ROLE_CFG.MEMBER;

  return (
    <div className="border-b border-gray-50 last:border-0">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-3 px-5 py-3.5 hover:bg-gray-50/50 transition-colors text-left"
      >
        {/* Timestamp */}
        <div className="flex-shrink-0 w-36 hidden sm:block">
          <p className="text-xs text-gray-500">{formatDateTime(entry.timestamp)}</p>
        </div>

        {/* Actor */}
        <div className="flex items-center gap-2 flex-shrink-0 min-w-0 w-36 hidden md:flex">
          <div className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
            <User className="h-3 w-3 text-gray-400" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-gray-700 truncate">{entry.actorName}</p>
            <span className={cn('text-[9px] font-bold px-1 py-0.5 rounded-full border', roleCfg.cls)}>
              {roleCfg.label}
            </span>
          </div>
        </div>

        {/* Action */}
        <div className="flex-1 min-w-0 flex items-center gap-2">
          <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full border flex-shrink-0 whitespace-nowrap hidden sm:inline-flex', actionColor(entry.action))}>
            {humaniseAction(entry.action)}
          </span>
          {/* Mobile: show action as text only */}
          <div className="sm:hidden">
            <p className="text-xs font-medium text-gray-700">{humaniseAction(entry.action)}</p>
            <p className="text-[10px] text-gray-400">{formatDateTime(entry.timestamp)}</p>
          </div>
          {/* Details preview */}
          <p className="text-xs text-gray-400 truncate hidden lg:block">
            {Object.entries(entry.details).slice(0, 2).map(([k, v]) =>
              `${k}: ${String(v).slice(0, 20)}`
            ).join(' · ')}
          </p>
        </div>

        {/* Expand toggle */}
        <div className="flex-shrink-0 text-gray-300">
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </div>
      </button>

      {/* Expanded JSON */}
      {open && (
        <div className="mx-5 mb-3 rounded-lg border border-gray-100 overflow-hidden">
          <div className="px-3 py-2 bg-gray-50 border-b border-gray-100 flex items-center justify-between">
            <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">Audit details</span>
            <span className="text-[10px] text-gray-400">{entry.actorName} · {entry.actorRole}</span>
          </div>
          <pre className="px-4 py-3 text-[11px] font-mono text-gray-700 bg-white overflow-x-auto leading-relaxed max-h-64 overflow-y-auto">
            {JSON.stringify(entry.details, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function AuditLogPage() {
  const [search, setSearch]     = useState('');
  const [roleFilter, setRole]   = useState<UserRole | ''>('');
  const [actionFilter, setAction] = useState('');
  const [startDate, setStart]   = useState('');
  const [endDate, setEnd]       = useState('');

  const params = useMemo(() => {
    const p: Record<string, string> = {};
    if (startDate) p.startDate = startDate;
    if (endDate)   p.endDate   = endDate;
    return p;
  }, [startDate, endDate]);

  const { data: entries = [], isLoading } = useQuery<AuditLogEntry[]>({
    queryKey: ['admin-audit-log', params],
    queryFn: () => apiGet('/admin/audit-logs', { params }),
    staleTime: 30_000,
  });

  const filtered = useMemo(() => {
    let list = entries;
    if (search)       list = list.filter((e) =>
      e.actorName.toLowerCase().includes(search.toLowerCase()) ||
      e.action.toLowerCase().includes(search.toLowerCase()),
    );
    if (roleFilter)   list = list.filter((e) => e.actorRole === roleFilter);
    if (actionFilter) list = list.filter((e) => e.action.startsWith(actionFilter));
    return list;
  }, [entries, search, roleFilter, actionFilter]);

  // Collect unique action prefixes for filter dropdown
  const actionPrefixes = useMemo(() => {
    const prefixes = new Set<string>();
    for (const e of entries) {
      const prefix = e.action.split('_')[0];
      prefixes.add(prefix);
    }
    return Array.from(prefixes).sort();
  }, [entries]);

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="page-title">Audit Log</h1>
            {/* KDPA badge */}
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-blue-50 border border-blue-100">
              <Shield className="h-3 w-3 text-blue-500" />
              <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wide">KDPA Compliant</span>
            </div>
          </div>
          <p className="page-subtitle">
            Immutable record of every admin and organiser action
          </p>
        </div>
      </div>

      {/* Notice */}
      <div className="flex items-start gap-3 p-4 rounded-xl bg-gray-50 border border-gray-200 mb-5 text-xs text-gray-600">
        <Shield className="h-4 w-4 text-gray-400 flex-shrink-0 mt-0.5" />
        <p>
          This log is <strong>immutable</strong> — entries cannot be edited or deleted.
          All data is retained for a minimum of 7 years as required under the Kenya Data Protection Act.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 mb-4">
        <div className="flex items-center gap-2 mb-3">
          <Filter className="h-4 w-4 text-gray-400" />
          <span className="text-xs font-semibold text-gray-600">Filters</span>
          <span className="ml-auto text-xs text-gray-400">{filtered.length} entries</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {/* Search */}
          <div className="col-span-2 sm:col-span-1 relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Actor or action…"
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--primary)]" />
          </div>

          {/* Role */}
          <div>
            <select value={roleFilter} onChange={(e) => setRole(e.target.value as UserRole | '')}
              className="w-full px-2.5 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--primary)] bg-white text-gray-700">
              <option value="">All roles</option>
              <option value="SACCO_ADMIN">Admin</option>
              <option value="ORGANIZER">Organizer</option>
              <option value="SUPER_ADMIN">Super Admin</option>
            </select>
          </div>

          {/* Action prefix */}
          <div>
            <select value={actionFilter} onChange={(e) => setAction(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--primary)] bg-white text-gray-700">
              <option value="">All actions</option>
              {actionPrefixes.map((p) => (
                <option key={p} value={p}>{p.charAt(0) + p.slice(1).toLowerCase()}</option>
              ))}
            </select>
          </div>

          {/* Date range */}
          <div>
            <input type="date" value={startDate} onChange={(e) => setStart(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--primary)]" />
          </div>
          <div>
            <input type="date" value={endDate} onChange={(e) => setEnd(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--primary)]" />
          </div>
        </div>
      </div>

      {/* Log table */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        {/* Column headers (desktop) */}
        <div className="hidden sm:grid grid-cols-[9rem_10rem_1fr_1.5rem] gap-3 px-5 py-3 bg-gray-50/70 border-b border-gray-100">
          {['Timestamp', 'Actor', 'Action', ''].map((h) => (
            <span key={h} className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{h}</span>
          ))}
        </div>

        {isLoading ? (
          <div className="divide-y divide-gray-50">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-4">
                <Sk className="h-3.5 w-32" />
                <Sk className="h-3.5 w-24" />
                <Sk className="h-3.5 flex-1" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Shield className="h-8 w-8 text-gray-200 mx-auto mb-3" />
            <p className="text-sm font-medium text-gray-400">No audit entries match the current filters</p>
          </div>
        ) : (
          <div>
            {filtered.map((entry) => (
              <LogRow key={entry.id} entry={entry} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}