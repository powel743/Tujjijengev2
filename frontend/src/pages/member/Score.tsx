import { useQuery } from '@tanstack/react-query';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { formatDate } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { formatMoney } from '@/lib/money';
import type { ReputationScore, ReputationLogEntry } from '@/types';

const BADGE_CONFIG = {
  BRONZE:   { emoji: '🥉', label: 'Bronze',   color: 'text-amber-700',  bg: 'from-amber-50 to-orange-50',   border: 'border-amber-200', next: 250 },
  SILVER:   { emoji: '🥈', label: 'Silver',   color: 'text-gray-600',   bg: 'from-gray-50 to-slate-50',     border: 'border-gray-300',  next: 500 },
  GOLD:     { emoji: '🥇', label: 'Gold',     color: 'text-amber-500',  bg: 'from-amber-50 to-yellow-50',   border: 'border-amber-300', next: 750 },
  PLATINUM: { emoji: '💎', label: 'Platinum', color: 'text-purple-600', bg: 'from-purple-50 to-violet-50',  border: 'border-purple-200', next: null },
} as const;

// Maps API dimension keys → display labels, max scores, and tips
const DIMENSION_CONFIG: Record<string, { label: string; max: number; tip: string }> = {
  onTimePayments:     { label: 'On-time payments',   max: 400, tip: 'Pay before your cycle due date every month.' },
  loanHistory:        { label: 'Loan history',        max: 200, tip: 'Repay loans on time to earn points here.' },
  cashPayments:       { label: 'Cash payments',       max: 100, tip: 'Recorded cash payments earn fewer points than M-Pesa.' },
  membershipDuration: { label: 'Membership duration', max: 150, tip: 'Points grow automatically over time.' },
  participation:      { label: 'Participation',       max: 150, tip: 'Stay active in your chamas.' },
};

// Next tier labels in order
const TIER_ORDER = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM'];

function ScoreBar({ label, score, max, tip }: { label: string; score: number; max: number; tip: string }) {
  const pct = max > 0 ? Math.round((score / max) * 100) : 0;
  return (
    <div className="group">
      <div className="flex justify-between text-xs mb-1.5">
        <span className="font-medium text-gray-700">{label}</span>
        <span className="font-amount font-semibold text-gray-900">
          {score}<span className="text-gray-400 font-normal">/{max}</span>
        </span>
      </div>
      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${pct}%`, background: 'var(--primary)' }}
        />
      </div>
      <p className="text-[10px] text-gray-400 mt-1 opacity-0 group-hover:opacity-100 transition-opacity">
        {tip}
      </p>
    </div>
  );
}

export default function ScorePage() {
  const user   = useAuthStore((s) => s.user);
  const tenant = useAuthStore((s) => s.tenant);

  const { data: score, isLoading } = useQuery<ReputationScore>({
    queryKey: ['score', user?.id],
    queryFn: () => apiGet(`/members/${user?.id}/score`),
    enabled: !!user?.id,
    staleTime: 60_000,
  });

  // recentEvents is included in the /score response per backend docs
  const log: ReputationLogEntry[] = score?.recentEvents ?? [];

  if (isLoading) {
    return (
      <div className="page-container max-w-2xl animate-fade-in">
        <div className="page-header"><h1 className="page-title">Score Card</h1></div>
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-20 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (!score) return null;

  const badge       = score.badge;
  const badgeCfg    = BADGE_CONFIG[badge];
  const pct         = Math.round((score.score / 1000) * 100);
  const nextTierIdx = TIER_ORDER.indexOf(badge) + 1;
  const nextTier    = TIER_ORDER[nextTierIdx] ?? null;
  const pointsToNext = badgeCfg.next !== null ? badgeCfg.next - score.score : null;

  return (
    <div className="page-container max-w-2xl animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Score Card</h1>
        <p className="page-subtitle">Your Tujijenge credit reputation</p>
      </div>

      {/* ── Badge hero ──────────────────────────────────────────────────── */}
      <div className={cn(
        'rounded-2xl border bg-gradient-to-br p-6 mb-6 text-center',
        badgeCfg.bg,
        badgeCfg.border,
      )}>
        <div className="text-6xl mb-3">{badgeCfg.emoji}</div>
        <h2 className={cn('font-display text-2xl font-bold', badgeCfg.color)}>
          {badgeCfg.label}
        </h2>
        <div className="mt-2 flex items-baseline justify-center gap-1">
          <span className="font-amount text-5xl font-bold text-gray-900">{score.score}</span>
          <span className="text-gray-400 text-lg">/1000</span>
        </div>

        {/* Overall progress bar */}
        <div className="mt-4 max-w-xs mx-auto">
          <div className="h-3 bg-white/70 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{ width: `${pct}%`, background: 'var(--primary)' }}
            />
          </div>
          {pointsToNext !== null && nextTier && (
            <p className="text-xs text-gray-500 mt-1.5">
              {pointsToNext} more points to reach <strong>{nextTier}</strong>
            </p>
          )}
          {badge === 'PLATINUM' && (
            <p className="text-xs text-purple-600 mt-1.5 font-medium">
              Maximum tier reached 🎉
            </p>
          )}
        </div>

        {/* Loan limit pill */}
        <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/60 backdrop-blur-sm border border-white/80 text-sm">
          <span className="text-gray-500">Loan limit:</span>
          <span className="font-amount font-bold text-gray-900">
            {formatMoney(score.maxLoanAmount)}
          </span>
          <span className="text-gray-400 text-xs">({score.loanMultiplier}× wallet)</span>
        </div>
      </div>

      {/* ── Dimension breakdown bars ─────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 mb-6">
        <h2 className="font-semibold text-gray-800 text-sm mb-4">Score breakdown</h2>
        <div className="space-y-4">
          {Object.entries(DIMENSION_CONFIG).map(([key, cfg]) => (
            <ScoreBar
              key={key}
              label={cfg.label}
              score={score.dimensions[key as keyof typeof score.dimensions] ?? 0}
              max={cfg.max}
              tip={cfg.tip}
            />
          ))}
        </div>
        <p className="text-[10px] text-gray-400 mt-3">
          Hover each row to see how to improve that dimension.
        </p>
      </div>

      {/* ── WhatsApp shortcut ────────────────────────────────────────────── */}
      {tenant && (
        <div className="bg-gray-50 border border-gray-100 rounded-xl p-4 mb-6 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#25D366] flex items-center justify-center flex-shrink-0">
            <span className="text-white font-bold text-xs">WA</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-700">Get this on WhatsApp anytime</p>
            <p className="text-xs text-gray-400">
              Text{' '}
              <span className="font-mono font-medium text-gray-600">SCORE</span>
              {' '}to your SACCO's WhatsApp number
            </p>
          </div>
        </div>
      )}

      {/* ── Score event log ──────────────────────────────────────────────── */}
      {log.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-gray-50">
            <h2 className="font-semibold text-gray-800 text-sm">Recent score events</h2>
          </div>
          <div className="divide-y divide-gray-50 max-h-80 overflow-y-auto">
            {log.slice(0, 20).map((entry) => (
              <div key={entry.id} className="px-5 py-3 flex items-center gap-3">
                <div className={cn(
                  'w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0',
                  entry.delta > 0 ? 'bg-emerald-50' :
                  entry.delta < 0 ? 'bg-red-50' : 'bg-gray-100',
                )}>
                  {entry.delta > 0
                    ? <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                    : entry.delta < 0
                    ? <TrendingDown className="h-3.5 w-3.5 text-red-500" />
                    : <Minus className="h-3.5 w-3.5 text-gray-400" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-gray-700 truncate">{entry.reason}</p>
                  <p className="text-[10px] text-gray-400">{formatDate(entry.date)}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className={cn(
                    'text-sm font-amount font-semibold',
                    entry.delta > 0 ? 'text-emerald-600' : 'text-red-600',
                  )}>
                    {entry.delta > 0 ? '+' : ''}{entry.delta}
                  </p>
                  <p className="text-[10px] text-gray-400">{entry.scoreAfter}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}