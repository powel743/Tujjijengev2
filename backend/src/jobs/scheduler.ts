// backend/src/jobs/scheduler.ts
import { Queue, Worker } from 'bullmq';
import { redisConnection } from '../lib/queue';
import { prisma } from '../lib/prisma';
import { TransactionService } from '../services/transaction.service';
import { LoanService } from '../services/loan.service';
import { enqueuePaymentReminder, enqueueAdminWeeklyReport } from '../lib/queue';

/**
 * HIGH 9: Scheduled Jobs
 *
 * Jobs (all run via BullMQ — same Redis, separate queue):
 *   payment-reminders    — Daily at 08:00 EAT: 3-day & 1-day before due
 *   late-penalties       — Daily at 23:00 EAT: apply -20 pts to overdue members
 *   loan-default-check   — Daily at 09:00 EAT: mark loans past due date
 *   weekly-report        — Monday at 06:00 EAT: email SACCO admins
 *
 * Each job type is idempotent — safe to re-run if it crashes mid-execution.
 */

// ─── Scheduler Queue ──────────────────────────────────────────────────────────

export const schedulerQueue = new Queue('scheduler', {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 60_000 },
    removeOnComplete: 50,
    removeOnFail: false,
  },
});

// ─── Boot: Register Repeating Jobs ───────────────────────────────────────────

export const startScheduler = async (): Promise<void> => {
  // Remove stale repeatable jobs before re-registering (idempotent boot)
  const existingJobs = await schedulerQueue.getRepeatableJobs();
  for (const job of existingJobs) {
    await schedulerQueue.removeRepeatableByKey(job.key);
  }

  // Daily 08:00 EAT (UTC+3 = 05:00 UTC)
  await schedulerQueue.add('payment-reminders', {}, {
    repeat: { pattern: '0 5 * * *' },
    jobId: 'payment-reminders',
  });

  // Daily 23:00 EAT (20:00 UTC)
  await schedulerQueue.add('late-penalties', {}, {
    repeat: { pattern: '0 20 * * *' },
    jobId: 'late-penalties',
  });

  // Daily 09:00 EAT (06:00 UTC)
  await schedulerQueue.add('loan-default-check', {}, {
    repeat: { pattern: '0 6 * * *' },
    jobId: 'loan-default-check',
  });

  // Every Monday 06:00 EAT (03:00 UTC)
  await schedulerQueue.add('weekly-report', {}, {
    repeat: { pattern: '0 3 * * 1' },
    jobId: 'weekly-report',
  });

  console.log('📅 [Scheduler] All cron jobs registered');
};

// ─── Job Handlers ─────────────────────────────────────────────────────────────

export const schedulerWorker = new Worker(
  'scheduler',
  async (job) => {
    console.log(`[Scheduler] Running job: ${job.name}`);

    switch (job.name) {

      // ── Payment Reminders ─────────────────────────────────────────────────
      case 'payment-reminders': {
        const today = new Date();
        const in1Day = new Date(today); in1Day.setDate(today.getDate() + 1);
        const in3Days = new Date(today); in3Days.setDate(today.getDate() + 3);

        // Get all active groups with their next cycle due date
        const activeGroups = await prisma.group.findMany({
          where: { isActive: true },
          include: {
            members: {
              include: { user: { select: { phone: true, firstName: true } } },
            },
            cycles: {
              where: { isCompleted: false },
              orderBy: { startDate: 'desc' },
              take: 1,
            },
          },
        });

        let remindersQueued = 0;

        for (const group of activeGroups) {
          const cycle = group.cycles[0];
          if (!cycle) continue;

          // Calculate due date based on cycle start + group duration
          const dueDate = new Date(cycle.startDate);
          dueDate.setDate(dueDate.getDate() + group.cycleDurationDays);

          const msPerDay = 24 * 60 * 60 * 1000;
          const daysUntilDue = Math.round((dueDate.getTime() - today.getTime()) / msPerDay);

          // Send reminders at 3 days and 1 day before due
          if (daysUntilDue === 3 || daysUntilDue === 1) {
            for (const member of group.members) {
              await enqueuePaymentReminder({
                phone: member.user.phone,
                memberName: member.user.firstName,
                amount: group.contributionAmount.toNumber(),
                groupName: group.name,
                dueDate: dueDate.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' }),
                daysUntilDue,
                tenantId: group.tenantId,
                memberId: member.id,
              });
              remindersQueued++;
            }
          }
        }

        console.log(`[Scheduler] payment-reminders: ${remindersQueued} reminders queued`);
        return { remindersQueued };
      }

      // ── Late Payment Penalties ────────────────────────────────────────────
      case 'late-penalties': {
        const today = new Date();
        let penaltiesApplied = 0;

        const overdueGroups = await prisma.group.findMany({
          where: { isActive: true },
          include: {
            cycles: {
              where: { isCompleted: false },
              orderBy: { startDate: 'desc' },
              take: 1,
            },
            members: { select: { id: true } },
          },
        });

        for (const group of overdueGroups) {
          const cycle = group.cycles[0];
          if (!cycle) continue;

          const dueDate = new Date(cycle.startDate);
          dueDate.setDate(dueDate.getDate() + group.cycleDurationDays);

          if (today <= dueDate) continue; // Not overdue yet

          // Find members who haven't paid this cycle
          const paidMemberIds = await prisma.transaction.findMany({
            where: {
              groupId: group.id,
              type: 'CONTRIBUTION',
              status: 'COMPLETED',
              createdAt: { gte: cycle.startDate },
            },
            select: { memberId: true },
          });
          const paidIds = new Set(paidMemberIds.map((t) => t.memberId));

          for (const member of group.members) {
            if (!paidIds.has(member.id)) {
              await TransactionService.applyLatePaymentPenalty(member.id);
              penaltiesApplied++;
            }
          }
        }

        console.log(`[Scheduler] late-penalties: ${penaltiesApplied} penalties applied`);
        return { penaltiesApplied };
      }

      // ── Loan Default Detection ────────────────────────────────────────────
      case 'loan-default-check': {
        const today = new Date();
        let defaultsMarked = 0;

        // Find all overdue, unpaid, non-defaulted loans
        const overdueLoans = await prisma.loan.findMany({
          where: {
            isFullyPaid: false,
            isDefaulted: false,
            dueDate: { lt: today },
          },
          include: {
            member: {
              include: { group: { select: { tenantId: true } } },
            },
          },
        });

        for (const loan of overdueLoans) {
          await LoanService.markDefault(loan.member.group.tenantId, loan.id);
          defaultsMarked++;
        }

        console.log(`[Scheduler] loan-default-check: ${defaultsMarked} defaults marked`);
        return { defaultsMarked };
      }

      // ── Weekly Admin Reports ──────────────────────────────────────────────
      case 'weekly-report': {
        const oneWeekAgo = new Date();
        oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

        // Get all active tenants with their admin emails
        const tenants = await prisma.tenant.findMany({
          include: {
            users: {
              where: { role: 'SACCO_ADMIN', isActive: true },
              select: { email: true },
              take: 1,
            },
          },
        });

        let reportsSent = 0;

        for (const tenant of tenants) {
          const adminEmail = tenant.users[0]?.email;
          if (!adminEmail) continue;

          // Gather weekly stats
          const [weeklyVolume, newMembers, activeChamas] = await Promise.all([
            prisma.transaction.aggregate({
              where: {
                tenantId: tenant.id,
                status: 'COMPLETED',
                createdAt: { gte: oneWeekAgo },
              },
              _sum: { amount: true },
            }),
            prisma.member.count({
              where: { group: { tenantId: tenant.id }, joinedAt: { gte: oneWeekAgo } },
            }),
            prisma.group.count({
              where: { tenantId: tenant.id, isActive: true },
            }),
          ]);

          await enqueueAdminWeeklyReport({
            email: adminEmail,
            saccoName: tenant.name,
            weeklyVolume: weeklyVolume._sum.amount?.toNumber() ?? 0,
            newMembers,
            activeChamas,
            tenantId: tenant.id,
          });

          reportsSent++;
        }

        console.log(`[Scheduler] weekly-report: ${reportsSent} reports queued`);
        return { reportsSent };
      }

      default:
        console.warn(`[Scheduler] Unknown job: ${job.name}`);
        return { error: 'Unknown job' };
    }
  },
  {
    connection: redisConnection,
    concurrency: 1, // Scheduler jobs run one at a time to avoid race conditions
  }
);

schedulerWorker.on('completed', (job) => {
  console.log(`✅ [Scheduler] ${job.name} completed`);
});

schedulerWorker.on('failed', (job, err) => {
  console.error(`❌ [Scheduler] ${job?.name} failed: ${err.message}`);
});