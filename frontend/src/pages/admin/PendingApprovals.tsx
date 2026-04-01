import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import {
  CheckCircle2, XCircle, Clock, Building2,
  User, Calendar, Banknote, Loader2, AlertCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { apiGet, apiPatch } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { formatDate } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { PendingChama } from '@/types';

const TYPE_LABEL: Record<string, { label: string; color: string }> = {
  MGR:     { label: 'Merry-Go-Round', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  WELFARE: { label: 'Welfare',        color: 'bg-blue-50 text-blue-700 border-blue-200' },
  CUSTOM:  { label: 'Custom',         color: 'bg-gray-50 text-gray-700 border-gray-200' },
};

function Sk({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} />;
}

// ─── Reject modal ─────────────────────────────────────────────────────────────
interface RejectModalProps {
  chama: PendingChama;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  loading: boolean;
}
function RejectModal({ chama, onClose, onConfirm, loading }: RejectModalProps) {
  const [reason, setReason] = useState('');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0">
            <XCircle className="h-5 w-5 text-red-500" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900">Reject chama</h2>
            <p className="text-sm text-gray-500">{chama.name}</p>
          </div>
        </div>

        <p className="text-sm text-gray-600 mb-3">
          The organiser will be notified via WhatsApp. Provide a reason (optional but recommended).
        </p>

        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          placeholder="e.g. Contribution amount below minimum threshold…"
          className="w-full px-3 py-2.5 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent resize-none placeholder:text-gray-400"
        />

        <div className="flex gap-3 mt-4">
          <button onClick={onClose} disabled={loading}
            className="flex-1 px-4 py-2.5 rounded-lg border border-gray-200 text-sm font-semibold text-gray-700 bg-white hover:bg-gray-50 transition-colors disabled:opacity-50">
            Cancel
          </button>
          <button
            onClick={() => onConfirm(reason)}
            disabled={loading}
            className="flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-red-500 hover:bg-red-600 transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            {loading ? <><Loader2 className="h-4 w-4 animate-spin" />Rejecting…</> : 'Reject chama'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Chama card ───────────────────────────────────────────────────────────────
interface ChamaCardProps {
  chama: PendingChama;
  onApprove: (id: string) => void;
  onReject: (chama: PendingChama) => void;
  approving: boolean;
}
function ChamaCard({ chama, onApprove, onReject, approving }: ChamaCardProps) {
  const tc = TYPE_LABEL[chama.type] ?? TYPE_LABEL.CUSTOM;
  const age = formatDistanceToNow(new Date(chama.createdAt), { addSuffix: true });

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden card-hover">
      {/* Top strip */}
      <div className="h-1 w-full bg-amber-400" />

      <div className="p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center flex-shrink-0">
              <Building2 className="h-5 w-5 text-amber-600" />
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-gray-900 truncate">{chama.name}</h3>
              <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full border', tc.color)}>
                {tc.label}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0 text-xs text-amber-600 bg-amber-50 px-2 py-1 rounded-full border border-amber-100">
            <Clock className="h-3 w-3" />
            <span className="font-medium">Pending</span>
          </div>
        </div>

        {/* Description */}
        {chama.description && (
          <p className="text-xs text-gray-500 mb-3 line-clamp-2">{chama.description}</p>
        )}

        {/* Meta grid */}
        <div className="grid grid-cols-2 gap-2 mb-4">
          <div className="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2">
            <Banknote className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] text-gray-400">Contribution</p>
              <p className="text-xs font-semibold font-amount text-gray-800">
                {formatMoney(chama.contributionAmount)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2">
            <Calendar className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] text-gray-400">Cycle</p>
              <p className="text-xs font-semibold text-gray-800">{chama.cycleDuration} days</p>
            </div>
          </div>
        </div>

        {/* Organiser */}
        <div className="flex items-center gap-2.5 mb-4 p-2.5 rounded-lg bg-gray-50 border border-gray-100">
          <div className="w-7 h-7 rounded-full bg-gray-200 flex items-center justify-center flex-shrink-0">
            <User className="h-3.5 w-3.5 text-gray-500" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-gray-700">
              {chama.organizer.firstName} {chama.organizer.lastName}
            </p>
            <p className="text-[10px] text-gray-400 font-mono">{chama.organizer.phone}</p>
          </div>
          <p className="text-[10px] text-gray-400 flex-shrink-0">{age}</p>
        </div>

        {/* Submitted date */}
        <p className="text-[10px] text-gray-400 mb-3">
          Submitted {formatDate(chama.createdAt)}
        </p>

        {/* Actions */}
        <div className="flex gap-2">
          <button
            onClick={() => onReject(chama)}
            className="flex-1 py-2 rounded-lg border border-red-200 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <XCircle className="h-3.5 w-3.5" />
            Reject
          </button>
          <button
            onClick={() => onApprove(chama.id)}
            disabled={approving}
            className="flex-1 py-2 rounded-lg text-xs font-semibold text-white transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            style={{ background: 'var(--primary)' }}
          >
            {approving
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Approving…</>
              : <><CheckCircle2 className="h-3.5 w-3.5" />Approve</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function PendingApprovalsPage() {
  const queryClient = useQueryClient();
  const [rejectTarget, setRejectTarget] = useState<PendingChama | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const { data: pending = [], isLoading } = useQuery<PendingChama[]>({
    queryKey: ['admin-pending-approvals'],
    queryFn: () => apiGet('/admin/pending-approvals'),
    refetchInterval: 30_000,
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiPatch('/groups/approve', { groupId: id }),
    onMutate: (id) => setApprovingId(id),
    onSuccess: () => {
      toast.success('Chama approved — organiser notified via WhatsApp');
      queryClient.invalidateQueries({ queryKey: ['admin-pending-approvals'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Approval failed'),
    onSettled: () => setApprovingId(null),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiPatch('/groups/reject', { groupId: id, reason }),
    onSuccess: () => {
      toast.success('Chama rejected — organiser notified via WhatsApp');
      queryClient.invalidateQueries({ queryKey: ['admin-pending-approvals'] });
      setRejectTarget(null);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Rejection failed'),
  });

  return (
    <div className="page-container animate-fade-in">
      <div className="page-header">
        <div className="flex items-center gap-3">
          <h1 className="page-title">Pending Approvals</h1>
          {!isLoading && pending.length > 0 && (
            <span className="inline-flex items-center justify-center h-6 min-w-6 px-1.5 rounded-full bg-amber-500 text-white text-xs font-bold">
              {pending.length}
            </span>
          )}
        </div>
        <p className="page-subtitle">Chamas submitted by organisers, awaiting your sign-off</p>
      </div>

      {/* Oldest-first notice */}
      {!isLoading && pending.length > 0 && (
        <div className="flex items-center gap-2 text-xs text-gray-500 mb-4">
          <AlertCircle className="h-3.5 w-3.5" />
          Showing oldest first — review in order to avoid delays for organisers
        </div>
      )}

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => <Sk key={i} className="h-72" />)}
        </div>
      ) : pending.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center mb-4">
            <CheckCircle2 className="h-7 w-7 text-emerald-400" />
          </div>
          <h3 className="font-semibold text-gray-700 mb-1">All caught up</h3>
          <p className="text-sm text-gray-400">No chamas waiting for approval right now</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...pending]
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
            .map((chama) => (
              <ChamaCard
                key={chama.id}
                chama={chama}
                onApprove={(id) => approveMutation.mutate(id)}
                onReject={(c) => setRejectTarget(c)}
                approving={approvingId === chama.id}
              />
            ))}
        </div>
      )}

      {rejectTarget && (
        <RejectModal
          chama={rejectTarget}
          onClose={() => setRejectTarget(null)}
          onConfirm={(reason) => rejectMutation.mutate({ id: rejectTarget.id, reason })}
          loading={rejectMutation.isPending}
        />
      )}
    </div>
  );
}