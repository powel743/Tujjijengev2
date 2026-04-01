// backend/src/services/reputation.service.ts
import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../lib/prisma';

/**
 * PHASE 4: The "Carrot" — Reputation Engine
 *
 * A FICO-style credit scoring system (0–1,000) that creates portable trust
 * scores across all chamas within a SACCO.
 *
 * Score Composition:
 *   40% (400 pts) — On-time Digital Payments   (M-Pesa / Card)
 *   30% (300 pts) — Loan History               (repayment discipline)
 *   10% (100 pts) — Manual Payments            (cash; lower weight = less trust)
 *   10% (100 pts) — Membership Duration        (loyalty to the SACCO)
 *   10% (100 pts) — Participation Rate         (meeting attendance, votes)
 *
 * Badge Thresholds:
 *   0–249   → BRONZE   (1.5× loan multiplier)
 *   250–499 → SILVER   (2.0× loan multiplier)
 *   500–749 → GOLD     (2.5× loan multiplier)
 *   750+    → PLATINUM (4.0× loan multiplier)
 */

// ─── Types ───────────────────────────────────────────────────────────────────

export type ReputationBadge = 'BRONZE' | 'SILVER' | 'GOLD' | 'PLATINUM';

export interface ReputationBreakdown {
  /** Final composite score: 0–1,000 */
  totalScore: number;
  badge: ReputationBadge;
  /** Maximum loan multiplier against wallet balance */
  loanMultiplier: number;
  /** Breakdown by dimension for the WhatsApp "score card" */
  breakdown: {
    onTimeDigital:   { score: number; maxScore: 400; rate: number };
    loanHistory:     { score: number; maxScore: 300; perfect: boolean };
    manualPayments:  { score: number; maxScore: 100; count: number };
    membership:      { score: number; maxScore: 100; daysActive: number };
    participation:   { score: number; maxScore: 100; rate: number };
  };
  /** Actionable tips to improve the score */
  tips: string[];
}

export interface ScoreAdjustmentReason {
  memberId: string;
  delta: number;       // positive = gain, negative = penalty
  reason: string;
  triggeredBy: 'PAYMENT' | 'LOAN_REPAYMENT' | 'LOAN_DEFAULT' | 'LATE_PAYMENT' | 'MANUAL_PAYMENT' | 'STREAK_BONUS' | 'ATTENDANCE';
}

// ─── Badge Logic ─────────────────────────────────────────────────────────────

export const getBadge = (score: number): ReputationBadge => {
  if (score >= 750) return 'PLATINUM';
  if (score >= 500) return 'GOLD';
  if (score >= 250) return 'SILVER';
  return 'BRONZE';
};

export const getLoanMultiplier = (badge: ReputationBadge): number => {
  const multipliers: Record<ReputationBadge, number> = {
    BRONZE:   1.5,
    SILVER:   2.0,
    GOLD:     2.5,
    PLATINUM: 4.0,
  };
  return multipliers[badge];
};

/** Max loan a member can request = walletBalance × loanMultiplier */
export const getMaxLoanAmount = (walletBalance: Decimal, score: number): Decimal => {
  const badge = getBadge(score);
  const multiplier = getLoanMultiplier(badge);
  return walletBalance.mul(new Decimal(multiplier));
};

// ─── Score Calculation ───────────────────────────────────────────────────────

/**
 * Full recalculation of a member's reputation score.
 * Called after every financial event (payment, loan, etc).
 *
 * This is a READ-HEAVY operation intentionally — we calculate from source
 * truth rather than relying on accumulated counters to avoid drift.
 */
export const calculateMemberScore = async (
  memberId: string
): Promise<ReputationBreakdown> => {
  // ── Fetch all required data in a single query burst ──────────────────────
  const [member, allTransactions, loans, reputationLogs] = await Promise.all([
    prisma.member.findUniqueOrThrow({
      where: { id: memberId },
      include: {
        group: { select: { contributionAmount: true, cycleDurationDays: true } },
        user: { select: { createdAt: true } },
      },
    }),
    prisma.transaction.findMany({
      where: { memberId, status: 'COMPLETED' },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.loan.findMany({
      where: { memberId },
    }),
    prisma.reputationLog.findMany({
      where: { memberId, triggeredBy: 'ATTENDANCE' } as any,
    }),
  ]);

  const tips: string[] = [];

  // ── 1. ON-TIME DIGITAL PAYMENTS (max 400 pts) ────────────────────────────
  const digitalPayments = allTransactions.filter(
    (t) => t.paymentMethod === 'MPESA' || t.paymentMethod === 'CARD'
  );
  const totalExpectedCycles = Math.max(
    Math.floor(
      (Date.now() - member.joinedAt.getTime()) /
        (member.group.cycleDurationDays * 24 * 60 * 60 * 1000)
    ),
    1
  );
  const onTimeRate = Math.min(digitalPayments.length / totalExpectedCycles, 1);
  const onTimeScore = Math.round(onTimeRate * 400);

  if (onTimeRate < 0.9) {
    tips.push(
      `Pay on time for the next 3 months to gain +100 bonus points and reach the next badge.`
    );
  }

  // ── 2. LOAN HISTORY (max 300 pts) ────────────────────────────────────────
  let loanScore = 300; // Start perfect; deduct for bad behaviour
  let loanPerfect = true;

  for (const loan of loans) {
    if (loan.isDefaulted) {
      loanScore -= 200; // Default: heavy penalty
      loanPerfect = false;
      tips.push(`Repay your defaulted loan in full to remove the -200 penalty and earn a +50 recovery bonus.`);
    } else if (!loan.isFullyPaid && new Date() > loan.dueDate) {
      // Overdue but not yet defaulted
      loanScore -= 50;
      loanPerfect = false;
      tips.push(`Your loan is overdue. Repaying it will prevent a full default penalty.`);
    } else if (loan.isFullyPaid) {
      loanScore += 10; // Reward for clean repayment
    }
  }

  loanScore = Math.max(0, Math.min(loanScore, 300)); // Clamp to 0–300

  // ── 3. MANUAL PAYMENTS (max 100 pts) ─────────────────────────────────────
  const manualPayments = allTransactions.filter((t) => t.paymentMethod === 'MANUAL');
  // Manual payments earn 10 pts each but cap at 100 (10 manual payments)
  const manualScore = Math.min(manualPayments.length * 10, 100);

  if (manualPayments.length > 0 && digitalPayments.length < manualPayments.length) {
    tips.push(`Switching to M-Pesa payments earns 4× more reputation points than cash.`);
  }

  // ── 4. MEMBERSHIP DURATION (max 100 pts) ─────────────────────────────────
  const daysActive = Math.floor(
    (Date.now() - member.joinedAt.getTime()) / (24 * 60 * 60 * 1000)
  );
  // 1 pt per week active, capped at 100 (roughly 2 years)
  const membershipScore = Math.min(Math.floor(daysActive / 7), 100);

  // ── 5. PARTICIPATION RATE (max 100 pts) ──────────────────────────────────
  // Sourced from attendance/voting reputation logs
  const attendanceLogs = reputationLogs.filter(
    (l: any) => l.triggeredBy === 'ATTENDANCE'
  );
  const participationRate = Math.min(attendanceLogs.length / Math.max(totalExpectedCycles, 1), 1);
  const participationScore = Math.round(participationRate * 100);

  if (participationRate < 0.7) {
    tips.push(`Attending chama meetings earns +2 pts each and builds your participation score.`);
  }

  // ── Composite Score ───────────────────────────────────────────────────────
  const totalScore = Math.min(
    onTimeScore + loanScore + manualScore + membershipScore + participationScore,
    1000
  );

  const badge = getBadge(totalScore);
  const loanMultiplier = getLoanMultiplier(badge);

  // Add badge-specific tips
  const nextBadgeThresholds: Record<ReputationBadge, number | null> = {
    BRONZE: 250, SILVER: 500, GOLD: 750, PLATINUM: null,
  };
  const nextThreshold = nextBadgeThresholds[badge];
  if (nextThreshold) {
    const pointsNeeded = nextThreshold - totalScore;
    if (pointsNeeded <= 80) {
      tips.push(`Only ${pointsNeeded} points to reach the next badge tier!`);
    }
  }

  return {
    totalScore,
    badge,
    loanMultiplier,
    breakdown: {
      onTimeDigital:  { score: onTimeScore,      maxScore: 400, rate: Math.round(onTimeRate * 100) },
      loanHistory:    { score: loanScore,         maxScore: 300, perfect: loanPerfect },
      manualPayments: { score: manualScore,       maxScore: 100, count: manualPayments.length },
      membership:     { score: membershipScore,   maxScore: 100, daysActive },
      participation:  { score: participationScore,maxScore: 100, rate: Math.round(participationRate * 100) },
    },
    tips,
  };
};

// ─── Score Adjustment (Event-Driven) ─────────────────────────────────────────

/**
 * Apply a score adjustment and persist the log.
 * This is called by the TransactionService after every financial event.
 * The adjustment is in ADDITION to the full recalculation — instant feedback.
 */
export const applyScoreAdjustment = async (
  params: ScoreAdjustmentReason
): Promise<void> => {
  await prisma.$transaction(async (tx) => {
    // 1. Apply delta to current score (floor: 0, ceiling: 1000)
    const member = await tx.member.findUniqueOrThrow({
      where: { id: params.memberId },
      select: { reputationScore: true },
    });

    const newScore = Math.max(
      0,
      Math.min(1000, member.reputationScore + params.delta)
    );

    await tx.member.update({
      where: { id: params.memberId },
      data: { reputationScore: newScore },
    });

    // 2. Write audit log
    await tx.reputationLog.create({
      data: {
        memberId: params.memberId,
        change: params.delta,
        reason: params.reason,
      },
    });
  });
};

// ─── Predefined Score Events ──────────────────────────────────────────────────

/** Convenience constants — single source of truth for all score changes */
export const ReputationEvents = {
  ON_TIME_DIGITAL_PAYMENT:  { delta: +5,   reason: 'On-time digital payment (M-Pesa/Card)' },
  ON_TIME_MANUAL_PAYMENT:   { delta: +2,   reason: 'On-time manual/cash payment' },
  LATE_PAYMENT_PENALTY:     { delta: -20,  reason: 'Late payment penalty' },
  MISSED_PAYMENT_PENALTY:   { delta: -50,  reason: 'Missed payment — cycle skipped' },
  LOAN_REPAID_ON_TIME:      { delta: +10,  reason: 'Loan installment repaid on time' },
  LOAN_FULLY_REPAID:        { delta: +15,  reason: 'Loan fully repaid — clean close' },
  LOAN_DEFAULT:             { delta: -200, reason: 'Loan default registered' },
  LOAN_DEFAULT_RECOVERED:   { delta: +50,  reason: 'Defaulted loan repaid in full — recovery bonus' },
  STREAK_BONUS_90_DAYS:     { delta: +100, reason: '90-day on-time streak bonus' },
  NEW_CHAMA_6_MONTH_BONUS:  { delta: +30,  reason: '6-month perfect attendance in new chama' },
  MEETING_ATTENDANCE:       { delta: +2,   reason: 'Chama meeting attendance' },
} as const;

/**
 * Formats a member's score card for WhatsApp delivery.
 * Matches the wireframe in the spec.
 */
export const formatScoreCard = (
  memberName: string,
  breakdown: ReputationBreakdown
): string => {
  const { totalScore, badge, loanMultiplier, breakdown: b, tips } = breakdown;

  const badgeEmoji: Record<ReputationBadge, string> = {
    BRONZE: '🥉',
    SILVER: '🥈',
    GOLD:   '🥇',
    PLATINUM: '💎',
  };

  const tipLines = tips.slice(0, 2).map((t) => `• ${t}`).join('\n');

  return (
    `━━━━━━━━━━━━━━━━━\n` +
    `${badgeEmoji[badge]} YOUR REPUTATION SCORE\n` +
    `${memberName}: ${totalScore}/1,000 — ${badge}\n\n` +
    `Breakdown:\n` +
    `✓ On-time payments: ${b.onTimeDigital.rate}% (${b.onTimeDigital.score}/400)\n` +
    `✓ Loan history: ${b.loanHistory.perfect ? 'Perfect' : 'Has issues'} (${b.loanHistory.score}/300)\n` +
    `✓ Manual payments: ${b.manualPayments.count} (${b.manualPayments.score}/100)\n` +
    `✓ Membership: ${b.membership.daysActive} days (${b.membership.score}/100)\n` +
    `✓ Participation: ${b.participation.rate}% (${b.participation.score}/100)\n\n` +
    `Loan limit: ${loanMultiplier}× your balance\n\n` +
    (tipLines ? `💡 Tips to improve:\n${tipLines}\n` : '') +
    `━━━━━━━━━━━━━━━━━`
  );
};