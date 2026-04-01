// backend/src/services/loan.service.ts
import { Decimal } from '@prisma/client/runtime/library';
import { withTenantRLS } from '../lib/prisma-rls';
import { AppError } from '../lib/errors';
import { mpesaService } from './mpesa.service';
import { TransactionService } from './transaction.service';
import { applyScoreAdjustment, ReputationEvents, getMaxLoanAmount } from './reputation.service';
import { enqueueNotification } from '../lib/queue';

/**
 * CRITICAL 3: Loan Service — Full Lifecycle
 *
 * States: REQUESTED → APPROVED/REJECTED → DISBURSED → REPAYING → FULLY_PAID | DEFAULTED
 *
 * Flow:
 *  Member requests via WhatsApp DM or portal
 *  → Organizer reviews eligibility (balance × reputation multiplier)
 *  → Organizer approves → system disburses B2C immediately
 *  → Monthly installment reminders
 *  → Repayments recorded via M-Pesa (same C2B flow as contributions)
 *  → Fully paid → reputation bonus
 *  → Overdue → default → reputation penalty
 */

// ─── Types ────────────────────────────────────────────────────────────────────

interface RequestLoanParams {
  tenantId: string;
  memberId: string;
  amountRequested: number;
  durationMonths: number;
  reason: string;
  interestRatePerMonth: number; // e.g. 0.05 = 5%
}

interface ApproveLoanParams {
  tenantId: string;
  loanId: string;
  approverId: string;
  memberPhone: string;       // For B2C disbursement
  groupId: string;
}

interface RepayLoanParams {
  tenantId: string;
  loanId: string;
  memberId: string;
  amount: number;
  gatewayReference: string;
}

interface LoanEligibility {
  eligible: boolean;
  maxAmount: Decimal;
  walletBalance: Decimal;
  reputationScore: number;
  loanMultiplier: number;
  reason?: string;           // Why ineligible (if not eligible)
}

// ─── Service ──────────────────────────────────────────────────────────────────

export class LoanService {

  // ── Eligibility Check 

  static async checkEligibility(
    tenantId: string,
    memberId: string
  ): Promise<LoanEligibility> {
    return withTenantRLS(tenantId, async (db) => {
      const member = await db.member.findUniqueOrThrow({
        where: { id: memberId },
        include: {
          loans: { where: { isFullyPaid: false, isDefaulted: false } },
        },
      });

      // Rule: no outstanding unpaid loans
      const hasActiveLoan = member.loans.length > 0;
      if (hasActiveLoan) {
        return {
          eligible: false,
          maxAmount: new Decimal(0),
          walletBalance: member.walletBalance,
          reputationScore: member.reputationScore,
          loanMultiplier: 0,
          reason: 'Member has an outstanding loan. Repay it first.',
        };
      }

      const maxAmount = getMaxLoanAmount(member.walletBalance, member.reputationScore);
      const { getLoanMultiplier, getBadge } = await import('./reputation.service');
      const badge = getBadge(member.reputationScore);
      const loanMultiplier = getLoanMultiplier(badge);

      return {
        eligible: maxAmount.greaterThan(0),
        maxAmount,
        walletBalance: member.walletBalance,
        reputationScore: member.reputationScore,
        loanMultiplier,
        reason: maxAmount.equals(0) ? 'Wallet balance too low to qualify for a loan.' : undefined,
      };
    });
  }

  // ── Request Loan ───────────────────────────────────────────────────────────

  static async requestLoan(params: RequestLoanParams): Promise<{ loanId: string }> {
    const {
      tenantId, memberId, amountRequested,
      durationMonths, reason, interestRatePerMonth,
    } = params;

    const eligibility = await LoanService.checkEligibility(tenantId, memberId);

    if (!eligibility.eligible) {
      throw new AppError(eligibility.reason ?? 'Not eligible for a loan', 400, 'LOAN_INELIGIBLE');
    }

    const requestedDecimal = new Decimal(amountRequested);
    if (requestedDecimal.greaterThan(eligibility.maxAmount)) {
      throw new AppError(
        `Requested amount exceeds maximum of KES ${eligibility.maxAmount.toFixed(2)}`,
        400,
        'LOAN_EXCEEDS_LIMIT'
      );
    }

    // Calculate repayment schedule
    const totalInterest = requestedDecimal
      .mul(new Decimal(interestRatePerMonth))
      .mul(new Decimal(durationMonths));
    const totalRepayment = requestedDecimal.add(totalInterest);
    const dueDate = new Date();
    dueDate.setMonth(dueDate.getMonth() + durationMonths);

    const loan = await withTenantRLS(tenantId, async (db) => {
      // Create loan record (status: pending approval)
      return db.loan.create({
        data: {
          memberId,
          amountPrincipal: requestedDecimal,
          amountInterest: totalInterest,
          amountRepaid: new Decimal(0),
          dueDate,
          isDefaulted: false,
          isFullyPaid: false,
        },
      });
    });

    // Notify organizer
    const member = await withTenantRLS(tenantId, async (db) =>
      db.member.findUniqueOrThrow({
        where: { id: memberId },
        include: { user: { select: { firstName: true, lastName: true } } },
      })
    );

    await enqueueNotification({
      channel: 'WHATSAPP',
      to: 'ORGANIZER_PHONE_PLACEHOLDER', // Replaced when organizer routes fetch the group organizer
      message:
        `📋 LOAN REQUEST\n\n` +
        `Member: ${member.user.firstName} ${member.user.lastName}\n` +
        `Amount: KES ${amountRequested.toLocaleString('en-KE')}\n` +
        `Duration: ${durationMonths} months\n` +
        `Reason: ${reason}\n` +
        `Reputation: ${eligibility.reputationScore}/1,000\n` +
        `Max eligible: KES ${eligibility.maxAmount.toFixed(2)}\n\n` +
        `Login to approve or reject.`,
      tenantId,
      memberId,
      priority: 1,
    });

    return { loanId: loan.id };
  }

  // ── Approve & Disburse ─────────────────────────────────────────────────────

  static async approveLoan(params: ApproveLoanParams): Promise<{ mpesaConversationId: string }> {
    const { tenantId, loanId, approverId, memberPhone, groupId } = params;

    // Fetch loan
    const loan = await withTenantRLS(tenantId, async (db) =>
      db.loan.findUniqueOrThrow({ where: { id: loanId } })
    );

    if (loan.isFullyPaid || loan.isDefaulted) {
      throw new AppError('Loan is already closed', 400, 'LOAN_CLOSED');
    }

    const disbursementAmount = loan.amountPrincipal;

    // 1. Initiate B2C disbursement via M-Pesa
    const b2cResult = await mpesaService.sendB2CDisbursement({
      phone: memberPhone,
      amount: disbursementAmount.toNumber(),
      reference: `LOAN-${loanId}`,
      occasion: `Tujijenge Loan Disbursement`,
    });

    // 2. Record the disbursement in the ledger
    await TransactionService.recordDisbursement({
      tenantId,
      memberId: loan.memberId,
      groupId,
      amount: disbursementAmount,
      disbursementType: 'LOAN',
      reference: b2cResult.conversationId,
      initiatedByAdminId: approverId,
    });

    // 3. Audit log
    await withTenantRLS(tenantId, async (db) => {
      await db.auditLog.create({
        data: {
          tenantId,
          actorId: approverId,
          action: 'APPROVE_LOAN',
          details: {
            loanId,
            amount: disbursementAmount.toNumber(),
            mpesaConversationId: b2cResult.conversationId,
          },
        },
      });
    });

    return { mpesaConversationId: b2cResult.conversationId };
  }

  // ── Reject Loan ────────────────────────────────────────────────────────────

  static async rejectLoan(params: {
    tenantId: string;
    loanId: string;
    rejecterId: string;
    memberPhone: string;
    reason: string;
  }): Promise<void> {
    const { tenantId, loanId, rejecterId, memberPhone, reason } = params;

    await withTenantRLS(tenantId, async (db) => {
      // Mark as defaulted=false, fully_paid=false — delete the pending record
      // (Loan was never disbursed so we just delete it)
      await db.loan.delete({ where: { id: loanId } });

      await db.auditLog.create({
        data: {
          tenantId,
          actorId: rejecterId,
          action: 'REJECT_LOAN',
          details: { loanId, reason },
        },
      });
    });

    await enqueueNotification({
      channel: 'WHATSAPP',
      to: memberPhone,
      message:
        `📋 LOAN REQUEST UPDATE\n\n` +
        `Your loan request was reviewed.\n` +
        `Please contact your organizer for details.\n\n` +
        `Reply SCORE to see your reputation and improve your limit.`,
      tenantId,
      priority: 1,
    });
  }

  // ── Record Repayment ───────────────────────────────────────────────────────

  static async recordRepayment(params: RepayLoanParams): Promise<{
    remainingBalance: Decimal;
    isFullyPaid: boolean;
  }> {
    const { tenantId, loanId, memberId, amount, gatewayReference } = params;
    const amountDecimal = new Decimal(amount);

    const result = await withTenantRLS(tenantId, async (db) => {
      const loan = await db.loan.findUniqueOrThrow({ where: { id: loanId } });

      if (loan.isFullyPaid) {
        throw new AppError('Loan is already fully repaid', 400, 'LOAN_ALREADY_PAID');
      }
      if (loan.isDefaulted) {
        throw new AppError('Cannot repay a defaulted loan through this endpoint', 400, 'LOAN_DEFAULTED');
      }

      const totalOwed = loan.amountPrincipal.add(loan.amountInterest);
      const newAmountRepaid = loan.amountRepaid.add(amountDecimal);
      const remainingBalance = totalOwed.sub(newAmountRepaid);
      const isFullyPaid = remainingBalance.lessThanOrEqualTo(0);

      // Update loan record
      await db.loan.update({
        where: { id: loanId },
        data: {
          amountRepaid: newAmountRepaid,
          isFullyPaid,
        },
      });

      // Record as LOAN_PAYMENT transaction
      await db.transaction.create({
        data: {
          tenantId,
          groupId: (await db.member.findUniqueOrThrow({ where: { id: memberId }, select: { groupId: true } })).groupId,
          memberId,
          amount: amountDecimal,
          type: 'LOAN_PAYMENT',
          status: 'COMPLETED',
          paymentMethod: 'MPESA',
          gatewayReference,
        },
      });

      return { remainingBalance: remainingBalance.lessThan(0) ? new Decimal(0) : remainingBalance, isFullyPaid };
    });

    // Reputation events post-commit
    if (result.isFullyPaid) {
      await applyScoreAdjustment({
        memberId,
        delta: ReputationEvents.LOAN_FULLY_REPAID.delta,
        reason: ReputationEvents.LOAN_FULLY_REPAID.reason,
        triggeredBy: 'LOAN_REPAYMENT',
      });
    } else {
      await applyScoreAdjustment({
        memberId,
        delta: ReputationEvents.LOAN_REPAID_ON_TIME.delta,
        reason: ReputationEvents.LOAN_REPAID_ON_TIME.reason,
        triggeredBy: 'LOAN_REPAYMENT',
      });
    }

    return result;
  }

  // ── Mark Default ───────────────────────────────────────────────────────────

  /**
   * Called by the scheduled job when dueDate has passed and loan is unpaid.
   */
  static async markDefault(tenantId: string, loanId: string): Promise<void> {
    const loan = await withTenantRLS(tenantId, async (db) => {
      const updated = await db.loan.update({
        where: { id: loanId },
        data: { isDefaulted: true },
      });
      return updated;
    });

    await applyScoreAdjustment({
      memberId: loan.memberId,
      delta: ReputationEvents.LOAN_DEFAULT.delta,
      reason: ReputationEvents.LOAN_DEFAULT.reason,
      triggeredBy: 'LOAN_DEFAULT',
    });
  }

  // ── Get Loan Summary ───────────────────────────────────────────────────────

  static async getMemberLoans(tenantId: string, memberId: string) {
    return withTenantRLS(tenantId, async (db) =>
      db.loan.findMany({
        where: { memberId },
        orderBy: { dueDate: 'desc' },
      })
    );
  }
}