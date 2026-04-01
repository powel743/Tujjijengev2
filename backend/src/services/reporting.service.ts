// backend/src/services/reporting.service.ts
import { withTenantRLS } from '../lib/prisma-rls';
import { AppError } from '../lib/errors';

/**
 * STANDARD 13: Reporting & Export Service
 *
 * Generates CSV and PDF-ready data structures for:
 *   - Transaction statement (date range, group, method filter)
 *   - Member contribution report (per-member breakdown)
 *   - Loan register (all loans with status)
 *   - Cycle summary (per-cycle pot amounts)
 *
 * CSV is generated server-side as a string and streamed.
 * PDF uses a simple HTML template — frontend renders/prints it,
 * or backend can pipe through puppeteer if added later.
 */

// ─── CSV Generator ────────────────────────────────────────────────────────────

function toCSV(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const escape = (val: string | number | null | undefined): string => {
    const str = val == null ? '' : String(val);
    // Wrap in quotes if contains comma, quote, or newline
    return str.includes(',') || str.includes('"') || str.includes('\n')
      ? `"${str.replace(/"/g, '""')}"`
      : str;
  };

  const headerLine = headers.map(escape).join(',');
  const dataLines  = rows.map((row) => row.map(escape).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

// ─── Transaction Statement ────────────────────────────────────────────────────

interface TransactionReportParams {
  tenantId:      string;
  startDate?:    Date;
  endDate?:      Date;
  groupId?:      string;
  paymentMethod?: 'MPESA' | 'CARD' | 'MANUAL';
}

export const generateTransactionCSV = async (params: TransactionReportParams): Promise<string> => {
  const { tenantId, startDate, endDate, groupId, paymentMethod } = params;

  const transactions = await withTenantRLS(tenantId, async (db) =>
    db.transaction.findMany({
      where: {
        tenantId,
        status: 'COMPLETED',
        ...(startDate     ? { createdAt: { gte: startDate } } : {}),
        ...(endDate       ? { createdAt: { lte: endDate } }   : {}),
        ...(groupId       ? { groupId }                        : {}),
        ...(paymentMethod ? { paymentMethod }                  : {}),
      },
      include: {
        group: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    })
  );

  const headers = [
    'Date', 'Reference', 'Group', 'Type', 'Amount (KES)', 'Fee (KES)', 'Payment Method', 'Status'
  ];

  const rows = transactions.map((t) => [
    t.createdAt.toISOString().split('T')[0],
    t.gatewayReference,
    t.group.name,
    t.type,
    t.amount.toNumber(),
    t.fee.toNumber(),
    t.paymentMethod,
    t.status,
  ]);

  // Summary row
  const totalAmount = transactions.reduce((s, t) => s + t.amount.toNumber(), 0);
  const totalFees   = transactions.reduce((s, t) => s + t.fee.toNumber(), 0);
  rows.push(['TOTAL', '', '', '', totalAmount, totalFees, '', '']);

  return toCSV(headers, rows);
};

// ─── Member Contribution Report ───────────────────────────────────────────────

export const generateMemberContributionCSV = async (
  tenantId: string,
  groupId:  string
): Promise<string> => {
  const data = await withTenantRLS(tenantId, async (db) => {
    const group = await db.group.findUnique({
      where: { id: groupId },
      include: {
        members: {
          include: {
            user: { select: { firstName: true, lastName: true, phone: true } },
          },
        },
        cycles: { orderBy: { startDate: 'asc' } },
      },
    });
    if (!group) throw new AppError('Group not found', 404, 'GROUP_NOT_FOUND');

    const allTxs = await db.transaction.findMany({
      where: { groupId, type: 'CONTRIBUTION', status: 'COMPLETED' },
      select: { memberId: true, amount: true, paymentMethod: true, createdAt: true },
    });

    return { group, allTxs };
  });

  const headers = [
    'Member Number', 'Name', 'Phone',
    'Total Paid (KES)', 'Payment Count', 'M-Pesa Payments', 'Card Payments', 'Cash Payments',
    'Wallet Balance (KES)', 'Reputation Score'
  ];

  const rows = data.group.members.map((member) => {
    const memberTxs = data.allTxs.filter((t) => t.memberId === member.id);
    const totalPaid = memberTxs.reduce((s, t) => s + t.amount.toNumber(), 0);
    const mpesa  = memberTxs.filter((t) => t.paymentMethod === 'MPESA').length;
    const card   = memberTxs.filter((t) => t.paymentMethod === 'CARD').length;
    const manual = memberTxs.filter((t) => t.paymentMethod === 'MANUAL').length;

    return [
      member.memberNumber,
      `${member.user.firstName} ${member.user.lastName}`,
      member.user.phone,
      totalPaid,
      memberTxs.length,
      mpesa,
      card,
      manual,
      member.walletBalance.toNumber(),
      member.reputationScore,
    ];
  });

  return toCSV(headers, rows);
};

// ─── Loan Register ────────────────────────────────────────────────────────────

export const generateLoanRegisterCSV = async (tenantId: string): Promise<string> => {
  const loans = await withTenantRLS(tenantId, async (db) =>
    db.loan.findMany({
      where: { member: { group: { tenantId } } },
      include: {
        member: {
          include: {
            user:  { select: { firstName: true, lastName: true, phone: true } },
            group: { select: { name: true } },
          },
        },
      },
      orderBy: { dueDate: 'desc' },
    })
  );

  const headers = [
    'Loan ID', 'Member', 'Phone', 'Chama',
    'Principal (KES)', 'Interest (KES)', 'Total Owed (KES)',
    'Amount Repaid (KES)', 'Outstanding (KES)',
    'Due Date', 'Status'
  ];

  const rows = loans.map((loan) => {
    const totalOwed    = loan.amountPrincipal.add(loan.amountInterest).toNumber();
    const outstanding  = Math.max(0, totalOwed - loan.amountRepaid.toNumber());
    const status =
      loan.isDefaulted ? 'DEFAULTED'
      : loan.isFullyPaid ? 'PAID'
      : new Date() > loan.dueDate ? 'OVERDUE'
      : 'ACTIVE';

    return [
      loan.id.slice(0, 8),
      `${loan.member.user.firstName} ${loan.member.user.lastName}`,
      loan.member.user.phone,
      loan.member.group.name,
      loan.amountPrincipal.toNumber(),
      loan.amountInterest.toNumber(),
      totalOwed,
      loan.amountRepaid.toNumber(),
      outstanding,
      loan.dueDate.toISOString().split('T')[0],
      status,
    ];
  });

  return toCSV(headers, rows);
};

// ─── Cycle Summary ────────────────────────────────────────────────────────────

export const generateCycleSummaryCSV = async (
  tenantId: string,
  groupId: string
): Promise<string> => {
  const cycles = await withTenantRLS(tenantId, async (db) =>
    db.paymentCycle.findMany({
      where: { groupId },
      orderBy: { startDate: 'desc' },
    })
  );

  const headers = ['Cycle #', 'Start Date', 'End Date', 'Pot Amount (KES)', 'Status'];

  const rows = cycles.map((cycle, i) => [
    cycles.length - i,
    cycle.startDate.toISOString().split('T')[0],
    cycle.endDate?.toISOString().split('T')[0] ?? 'Active',
    cycle.potAmount.toNumber(),
    cycle.isCompleted ? 'COMPLETED' : 'ACTIVE',
  ]);

  return toCSV(headers, rows);
};

// ─── HTML Report Template (for PDF printing) ──────────────────────────────────

export const generateTransactionHTMLReport = async (
  params: TransactionReportParams & { saccoName: string }
): Promise<string> => {
  const { tenantId, saccoName, startDate, endDate } = params;

  const transactions = await withTenantRLS(tenantId, async (db) =>
    db.transaction.findMany({
      where: {
        tenantId,
        status: 'COMPLETED',
        ...(startDate ? { createdAt: { gte: startDate } } : {}),
        ...(endDate   ? { createdAt: { lte: endDate } }   : {}),
        ...(params.groupId ? { groupId: params.groupId } : {}),
      },
      include: { group: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    })
  );

  const totalAmount = transactions.reduce((s, t) => s + t.amount.toNumber(), 0);
  const dateRange = [
    startDate?.toLocaleDateString('en-KE') ?? 'All time',
    endDate?.toLocaleDateString('en-KE') ?? 'Present',
  ].join(' – ');

  const rows = transactions.map((t) => `
    <tr>
      <td>${t.createdAt.toLocaleDateString('en-KE')}</td>
      <td>${t.gatewayReference}</td>
      <td>${t.group.name}</td>
      <td>${t.type}</td>
      <td>${t.paymentMethod}</td>
      <td style="text-align:right">KES ${t.amount.toNumber().toLocaleString('en-KE')}</td>
    </tr>
  `).join('');

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${saccoName} — Transaction Report</title>
  <style>
    body       { font-family: Arial, sans-serif; font-size: 12px; color: #111; margin: 40px; }
    h1         { font-size: 18px; margin-bottom: 4px; }
    .meta      { color: #555; margin-bottom: 24px; }
    table      { width: 100%; border-collapse: collapse; }
    th         { background: #1E40AF; color: white; padding: 8px; text-align: left; }
    td         { padding: 6px 8px; border-bottom: 1px solid #ddd; }
    tr:nth-child(even) { background: #f5f5f5; }
    .total     { font-weight: bold; text-align: right; padding-top: 12px; }
    @media print { body { margin: 20px; } }
  </style>
</head>
<body>
  <h1>${saccoName} — Transaction Report</h1>
  <p class="meta">Period: ${dateRange} &nbsp;|&nbsp; Generated: ${new Date().toLocaleDateString('en-KE')} &nbsp;|&nbsp; Total transactions: ${transactions.length}</p>
  <table>
    <thead>
      <tr><th>Date</th><th>Reference</th><th>Chama</th><th>Type</th><th>Method</th><th>Amount</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <p class="total">TOTAL: KES ${totalAmount.toLocaleString('en-KE')}</p>
</body>
</html>`;
};