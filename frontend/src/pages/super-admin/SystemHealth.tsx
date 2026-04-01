import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2, XCircle, AlertTriangle, Clock,
  Layers, Webhook, Database, Server,
  RefreshCw, ChevronDown, ChevronUp,
} from 'lucide-react';
import { useState } from 'react';
import { apiGet } from '@/lib/api';
import { formatDateTime, formatTimeAgo } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { SystemHealth } from '@/types';

// ─── Status indicator ─────────────────────────────────────────────────────────

function StatusDot({ status }: { status: 'ok' | 'degraded' | 'down' }) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-1 rounded-full border',
      status === 'ok'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : status === 'degraded'
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-red-50 text-red-700 border-red-200',
    )}>
      <span className={cn(
        'w-1.5 h-1.5 rounded-full',
        status === 'ok' ? 'bg-emerald-500' :
        status === 'degraded' ? 'bg-amber-500' : 'bg-red-500',
      )} />
      {status.toUpperCase()}
    </span>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

// ─── Queue card ───────────────────────────────────────────────────────────────

function QueueCard({ queue }: { queue: SystemHealth['queues'][number] }) {
  const total  = queue.pending + queue.active + queue.failed;
  const health = queue.failed === 0 ? 'ok' : queue.failed > 10 ? 'down' : 'degraded';
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-gray-400" />
          <span className="text-sm font-semibold text-gray-800 capitalize">{queue.name}</span>
        </div>
        <StatusDot status={health} />
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: 'Pending', val: queue.pending, color: 'text-amber-600' },
          { label: 'Active',  val: queue.active,  color: 'text-blue-600' },
          { label: 'Failed',  val: queue.failed,  color: queue.failed > 0 ? 'text-red-600' : 'text-gray-400' },
        ].map(({ label, val, color }) => (
          <div key={label} className="bg-gray-50 rounded-lg px-2 py-2">
            <p className={cn('font-amount font-bold text-lg', color)}>{val}</p>
            <p className="text-[10px] text-gray-400">{label}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-400 mt-2 text-center">{total} total jobs</p>
    </div>
  );
}

// ─── Scheduler job row ────────────────────────────────────────────────────────

function SchedulerRow({ job }: { job: SystemHealth['schedulerJobs'][number] }) {
  return (
    <div className="flex items-center gap-3 px-5 py-3.5 hover:bg-gray-50/50 transition-colors">
      <div className={cn(
        'w-2 h-2 rounded-full flex-shrink-0',
        job.lastStatus === 'ok' ? 'bg-emerald-500' :
        job.lastStatus === 'failed' ? 'bg-red-500' : 'bg-gray-300',
      )} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-800 capitalize">
          {job.name.replace(/-/g, ' ')}
        </p>
        <p className="text-xs text-gray-400 font-mono">{job.schedule}</p>
      </div>
      <div className="text-right flex-shrink-0 space-y-0.5">
        {job.lastRun && (
          <p className="text-xs text-gray-500">
            Last: <span className="text-gray-700">{formatTimeAgo(job.lastRun)}</span>
          </p>
        )}
        {job.nextRun && (
          <p className="text-xs text-gray-400">
            Next: {formatTimeAgo(job.nextRun)}
          </p>
        )}
        {!job.lastRun && (
          <p className="text-xs text-gray-400">Never run</p>
        )}
      </div>
    </div>
  );
}

// ─── Expandable webhook row ───────────────────────────────────────────────────

function WebhookRow({ webhook }: { webhook: SystemHealth['failedWebhooks'][number] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="border-b border-gray-50 last:border-0">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-3 px-5 py-3.5 hover:bg-gray-50/50 transition-colors text-left"
      >
        <span className={cn(
          'text-[10px] font-bold px-1.5 py-0.5 rounded flex-shrink-0',
          webhook.source === 'MPESA' ? 'bg-green-50 text-green-700' : 'bg-blue-50 text-blue-700',
        )}>
          {webhook.source}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-800 truncate">{webhook.endpoint}</p>
          <p className="text-xs text-gray-400 truncate">{webhook.tenantName} · {formatDateTime(webhook.failedAt)}</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <XCircle className="h-4 w-4 text-red-400" />
          {expanded
            ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" />
            : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
        </div>
      </button>
      {expanded && (
        <div className="mx-5 mb-3 bg-red-50 border border-red-100 rounded-lg px-4 py-3 text-xs font-mono text-red-700 whitespace-pre-wrap break-all">
          {webhook.errorMessage}
        </div>
      )}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function SystemHealthPage() {
  const { data, isLoading, refetch, isFetching } = useQuery<SystemHealth>({
    queryKey: ['system-health'],
    queryFn: () => apiGet('/super-admin/health'),
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const allQueuesOk = data?.queues.every((q) => q.failed === 0) ?? false;
  const failedWebhookCount = data?.failedWebhooks.length ?? 0;

  return (
    <div className="page-container animate-fade-in">
      {/* Header */}
      <div className="page-header flex items-center justify-between">
        <div>
          <h1 className="page-title">System Health</h1>
          <p className="page-subtitle">Live infrastructure status · auto-refreshes every 30s</p>
        </div>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 transition-all disabled:opacity-50"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
          Refresh
        </button>
      </div>

      {/* ── Infrastructure status ──────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4 mb-6">
        {[
          { label: 'PostgreSQL', icon: Database, status: data?.dbStatus ?? 'ok' },
          { label: 'Redis',      icon: Server,   status: data?.redisStatus ?? 'ok' },
        ].map(({ label, icon: Icon, status }) => (
          <div key={label} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 flex items-center gap-4">
            <div className={cn(
              'w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0',
              status === 'ok' ? 'bg-emerald-50' :
              status === 'degraded' ? 'bg-amber-50' : 'bg-red-50',
            )}>
              <Icon className={cn(
                'h-5 w-5',
                status === 'ok' ? 'text-emerald-600' :
                status === 'degraded' ? 'text-amber-600' : 'text-red-600',
              )} />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold text-gray-800">{label}</p>
              {isLoading ? <Sk className="h-5 w-16 mt-1" /> : <StatusDot status={status as 'ok' | 'degraded' | 'down'} />}
            </div>
          </div>
        ))}
      </div>

      {/* ── BullMQ Queues ─────────────────────────────────────────────── */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-gray-800">BullMQ Queues</h2>
          {!isLoading && (
            allQueuesOk
              ? <span className="flex items-center gap-1 text-xs text-emerald-600 font-medium"><CheckCircle2 className="h-3.5 w-3.5" />All queues healthy</span>
              : <span className="flex items-center gap-1 text-xs text-red-600 font-medium"><AlertTriangle className="h-3.5 w-3.5" />Failed jobs detected</span>
          )}
        </div>
        {isLoading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => <Sk key={i} className="h-36" />)}
          </div>
        ) : data?.queues.length ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.queues.map((q) => <QueueCard key={q.name} queue={q} />)}
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-gray-100 p-8 text-center text-sm text-gray-400">
            No queues found
          </div>
        )}
      </div>

      {/* ── Scheduler jobs ────────────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden mb-6">
        <div className="px-5 py-3.5 border-b border-gray-50 flex items-center gap-2">
          <Clock className="h-4 w-4 text-gray-400" />
          <h2 className="font-semibold text-gray-800 text-sm">Scheduled Jobs</h2>
        </div>
        {isLoading ? (
          <div className="divide-y divide-gray-50">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-4">
                <Sk className="h-2 w-2 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Sk className="h-3.5 w-40" />
                  <Sk className="h-2.5 w-24" />
                </div>
                <Sk className="h-3 w-24" />
              </div>
            ))}
          </div>
        ) : data?.schedulerJobs.length ? (
          <div className="divide-y divide-gray-50">
            {data.schedulerJobs.map((job) => (
              <SchedulerRow key={job.name} job={job} />
            ))}
          </div>
        ) : (
          <div className="py-8 text-center text-sm text-gray-400">No scheduled jobs found</div>
        )}
      </div>

      {/* ── Failed webhooks ───────────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Webhook className="h-4 w-4 text-gray-400" />
            <h2 className="font-semibold text-gray-800 text-sm">Failed Webhooks</h2>
          </div>
          {failedWebhookCount > 0 && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
              {failedWebhookCount} failed
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="divide-y divide-gray-50">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-4">
                <Sk className="h-5 w-14 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Sk className="h-3.5 w-48" />
                  <Sk className="h-2.5 w-32" />
                </div>
                <Sk className="h-4 w-4 rounded" />
              </div>
            ))}
          </div>
        ) : data?.failedWebhooks.length ? (
          <div>
            {data.failedWebhooks.map((wh) => (
              <WebhookRow key={wh.id} webhook={wh} />
            ))}
          </div>
        ) : (
          <div className="py-10 flex flex-col items-center gap-2 text-sm text-gray-400">
            <CheckCircle2 className="h-8 w-8 text-emerald-300" />
            <p>No failed webhooks — all callbacks processed successfully</p>
          </div>
        )}
      </div>
    </div>
  );
}