import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Building2, Users, Calendar, TrendingUp, ChevronRight, Filter } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { formatMoney, formatMoneyCompact } from '@/lib/money';
import { formatDate } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Group, GroupType, GroupStatus } from '@/types';

// Extended group type with admin-visible fields
interface AdminGroup extends Group {
  monthlyVolume?: string;
  organizerName?: string;
}

function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

const TYPE_CFG: Record<GroupType, { label: string; cls: string }> = {
  MGR:     { label: 'MGR',     cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  WELFARE: { label: 'Welfare', cls: 'bg-blue-50   text-blue-700   border-blue-200' },
  CUSTOM:  { label: 'Custom',  cls: 'bg-gray-50   text-gray-600   border-gray-200' },
};

const STATUS_CFG: Record<GroupStatus, { label: string; cls: string }> = {
  ACTIVE:    { label: 'Active',    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  PENDING:   { label: 'Pending',   cls: 'bg-amber-50   text-amber-700   border-amber-200' },
  SUSPENDED: { label: 'Suspended', cls: 'bg-red-50     text-red-700     border-red-200' },
};

function Chip({ config }: { config: { label: string; cls: string } }) {
  return (
    <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full border whitespace-nowrap', config.cls)}>
      {config.label}
    </span>
  );
}

function FilterPill<T extends string>({
  label, value, active, onClick,
}: { label: string; value: T; active: boolean; onClick: (v: T | '') => void }) {
  return (
    <button
      onClick={() => onClick(active ? '' : value)}
      className={cn(
        'px-3 py-1.5 rounded-full text-xs font-semibold border transition-all',
        active
          ? 'text-white border-transparent shadow-sm'
          : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50',
      )}
      style={active ? { background: 'var(--primary)' } : {}}
    >
      {label}
    </button>
  );
}

export default function ChamaDirectoryPage() {
  const [search, setSearch]         = useState('');
  const [statusFilter, setStatus]   = useState<GroupStatus | ''>('');
  const [typeFilter, setType]       = useState<GroupType | ''>('');
  const [selected, setSelected]     = useState<AdminGroup | null>(null);

  const { data: chamas = [], isLoading } = useQuery<AdminGroup[]>({
    queryKey: ['admin-chamas'],
    queryFn: () => apiGet('/admin/chamas'),
    staleTime: 30_000,
  });

  const filtered = useMemo(() => {
    let list = chamas;
    if (search)       list = list.filter((g) => g.name.toLowerCase().includes(search.toLowerCase()));
    if (statusFilter) list = list.filter((g) => g.status === statusFilter);
    if (typeFilter)   list = list.filter((g) => g.type === typeFilter);
    return list;
  }, [chamas, search, statusFilter, typeFilter]);

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Chama Directory</h1>
        <p className="page-subtitle">
          {isLoading ? 'Loading…' : `${chamas.length} chamas across your SACCO`}
        </p>
      </div>

      {/* Search + filters */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 mb-4">
        <div className="flex items-center gap-2 mb-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by chama name…"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent"
            />
          </div>
          <div className="flex items-center gap-1 text-xs text-gray-400">
            <Filter className="h-3.5 w-3.5" />
            {filtered.length} results
          </div>
        </div>

        {/* Status filters */}
        <div className="flex flex-wrap gap-2">
          <span className="text-xs text-gray-400 self-center mr-1">Status:</span>
          {(['ACTIVE', 'PENDING', 'SUSPENDED'] as GroupStatus[]).map((s) => (
            <FilterPill key={s} label={STATUS_CFG[s].label} value={s}
              active={statusFilter === s} onClick={setStatus} />
          ))}
          <span className="text-xs text-gray-400 self-center ml-2 mr-1">Type:</span>
          {(['MGR', 'WELFARE', 'CUSTOM'] as GroupType[]).map((t) => (
            <FilterPill key={t} label={TYPE_CFG[t].label} value={t}
              active={typeFilter === t} onClick={setType} />
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        {/* Table header */}
        <div className="hidden md:grid grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto] gap-3 px-5 py-3 border-b border-gray-50 bg-gray-50/70">
          {['Name', 'Type', 'Members', 'Cycle', 'Volume', 'Status', ''].map((h) => (
            <span key={h} className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{h}</span>
          ))}
        </div>

        {isLoading ? (
          <div className="divide-y divide-gray-50">
            {[1,2,3,4,5,6].map((i) => (
              <div key={i} className="px-5 py-4 flex gap-4">
                <Sk className="h-4 flex-1" />
                <Sk className="h-4 w-16" />
                <Sk className="h-4 w-12" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Building2 className="h-8 w-8 text-gray-200 mx-auto mb-3" />
            <p className="text-sm font-medium text-gray-400">No chamas match your filters</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-50">
            {filtered.map((group) => (
              <button
                key={group.id}
                onClick={() => setSelected(selected?.id === group.id ? null : group)}
                className="w-full text-left hover:bg-gray-50/50 transition-colors"
              >
                {/* Mobile layout */}
                <div className="md:hidden px-5 py-4">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{group.name}</p>
                      {group.organizerName && (
                        <p className="text-xs text-gray-400">{group.organizerName}</p>
                      )}
                    </div>
                    <div className="flex gap-1.5 flex-wrap justify-end">
                      <Chip config={TYPE_CFG[group.type]} />
                      <Chip config={STATUS_CFG[group.status]} />
                    </div>
                  </div>
                  <div className="flex gap-4 text-xs text-gray-500">
                    <span className="flex items-center gap-1"><Users className="h-3 w-3" />{group.memberCount}</span>
                    <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{group.cycleDuration}d</span>
                    {group.monthlyVolume && (
                      <span className="font-amount font-semibold text-gray-700">
                        {formatMoneyCompact(group.monthlyVolume)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Desktop grid */}
                <div className="hidden md:grid grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto] gap-3 items-center px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate">{group.name}</p>
                    {group.organizerName && (
                      <p className="text-xs text-gray-400 truncate">{group.organizerName}</p>
                    )}
                  </div>
                  <Chip config={TYPE_CFG[group.type]} />
                  <div className="flex items-center gap-1 text-sm text-gray-700">
                    <Users className="h-3.5 w-3.5 text-gray-400" />
                    {group.memberCount}
                  </div>
                  <span className="text-sm text-gray-600">{group.cycleDuration} days</span>
                  <span className="font-amount text-sm font-semibold text-gray-800">
                    {group.monthlyVolume ? formatMoneyCompact(group.monthlyVolume) : '—'}
                  </span>
                  <Chip config={STATUS_CFG[group.status]} />
                  <ChevronRight className={cn(
                    'h-4 w-4 text-gray-300 transition-transform',
                    selected?.id === group.id && 'rotate-90',
                  )} />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Expandable summary drawer */}
      {selected && (
        <div className="mt-4 bg-white rounded-xl border border-gray-100 shadow-sm p-5 animate-fade-in">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 className="font-semibold text-gray-900">{selected.name}</h3>
              <p className="text-xs text-gray-400 mt-0.5">Chama summary</p>
            </div>
            <button onClick={() => setSelected(null)}
              className="text-xs text-gray-400 hover:text-gray-600 transition-colors">
              Close
            </button>
          </div>

          {selected.description && (
            <p className="text-sm text-gray-600 mb-4 p-3 bg-gray-50 rounded-lg">{selected.description}</p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Contribution', value: formatMoney(selected.contributionAmount), icon: TrendingUp },
              { label: 'Members',      value: selected.memberCount.toString(),          icon: Users },
              { label: 'Cycle',        value: `${selected.cycleDuration} days`,        icon: Calendar },
              { label: 'Created',      value: formatDate(selected.createdAt),          icon: Calendar },
            ].map(({ label, value, icon: Icon }) => (
              <div key={label} className="bg-gray-50 rounded-lg p-3">
                <p className="text-[10px] text-gray-400 mb-1">{label}</p>
                <p className="text-sm font-semibold font-amount text-gray-800">{value}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}