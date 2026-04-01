// backend/src/lib/queue.ts
// backend/src/lib/queue.ts
import { Queue, QueueOptions } from 'bullmq';
import IORedis from 'ioredis';
import { env } from './env';

/**
 * PHASE 4: The "Speed" Layer — BullMQ Notification Queue
 *
 * Architecture:
 *  Producer (this file) → Redis → Worker (notification.worker.ts)
 *
 * Why BullMQ over direct API calls:
 *  - Payments are synchronous; notifications are NOT. We never make a
 *    user wait for a WhatsApp API response during a financial transaction.
 *  - Guaranteed delivery: If Meta/AT is down, BullMQ retries automatically.
 *  - Priority queuing: Payment confirmations fire before reminders.
 */

// ─── Types ──────────────────────────────────────────────────────────────────

export type NotificationChannel = 'WHATSAPP' | 'SMS' | 'EMAIL';

/** Every job in the queue must conform to this shape. */
export interface NotificationJobData {
  /** The delivery channel. Worker tries WHATSAPP first, falls back to SMS on failure. */
  channel: NotificationChannel;
  /** Phone number (WHATSAPP/SMS) or email address (EMAIL). */
  to: string;
  /** The human-readable message body. */
  message: string;
  /** Email-only: subject line. */
  subject?: string;
  /** Tenant context — used for audit logging inside the worker. */
  tenantId: string;
  /** Member context — used to mark delivery status on the member record. */
  memberId?: string;
  /**
   * Job priority.
   * 1 = CRITICAL (payment confirmations, loan approvals — always fires immediately)
   * 5 = NORMAL   (reminders, announcements)
   */
  priority: 1 | 5;
}

// Convenience aliases for callers
export type CriticalNotification = Omit<NotificationJobData, 'priority'> & { priority: 1 };
export type StandardNotification = Omit<NotificationJobData, 'priority'> & { priority: 5 };

// ─── Redis Connection ────────────────────────────────────────────────────────

/**
 * Shared connection object.
 * Both the Queue (producer) and Worker (consumer) must use the SAME
 * connection configuration, but separate IORedis instances.
 * `maxRetriesPerRequest: null` is a BullMQ hard requirement.
 */
export const redisConnection = new IORedis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

redisConnection.on('connect', () => console.log('✅ [Redis] Queue connection established'));
redisConnection.on('error', (err) => console.error('❌ [Redis] Connection error:', err.message));

// ─── Queue Instance ──────────────────────────────────────────────────────────

const queueOptions: QueueOptions = {
  connection: redisConnection,
  defaultJobOptions: {
    // Retry up to 5 times with exponential backoff (5s → 10s → 20s → 40s → 80s)
    attempts: 5,
    backoff: {
      type: 'exponential',
      delay: 5_000,
    },
    // Keep last 200 completed jobs for dashboard visibility
    removeOnComplete: 200,
    // Keep all failed jobs — important for audit trail in fintech
    removeOnFail: false,
  },
};

export const notificationQueue = new Queue<NotificationJobData>(
  'notifications',
  queueOptions
);

// ─── Producer Helpers ────────────────────────────────────────────────────────

/**
 * Core enqueue function. All helpers below use this.
 */
export const enqueueNotification = async (
  data: NotificationJobData
): Promise<void> => {
  const jobName = `${data.channel}:${data.tenantId}:${Date.now()}`;
  await notificationQueue.add(jobName, data, { priority: data.priority });
};

// ─── Domain-Specific Producers ───────────────────────────────────────────────

/**
 * Fires immediately after a successful M-Pesa / card payment.
 * Priority: CRITICAL (1) — member must see this instantly.
 * Channel: WHATSAPP first; worker auto-falls back to SMS on failure.
 */
export const enqueuePaymentConfirmation = async (params: {
  phone: string;
  memberName: string;
  amount: number;
  groupName: string;
  reference: string;
  newBalance: number;
  tenantId: string;
  memberId: string;
}): Promise<void> => {
  const message =
    `━━━━━━━━━━━━━━━━━\n` +
    `💰 PAYMENT CONFIRMED\n\n` +
    `Hi ${params.memberName}!\n` +
    `Amount: KES ${params.amount.toLocaleString('en-KE')}\n` +
    `Group: ${params.groupName}\n` +
    `Ref: ${params.reference}\n` +
    `New Balance: KES ${params.newBalance.toLocaleString('en-KE')}\n` +
    `━━━━━━━━━━━━━━━━━`;

  await enqueueNotification({
    channel: 'WHATSAPP',
    to: params.phone,
    message,
    tenantId: params.tenantId,
    memberId: params.memberId,
    priority: 1,
  });
};

/**
 * Payment reminder — sent 3 days and 1 day before due date.
 * Priority: NORMAL (5) — can tolerate slight delay.
 */
export const enqueuePaymentReminder = async (params: {
  phone: string;
  memberName: string;
  amount: number;
  groupName: string;
  dueDate: string;
  daysUntilDue: number;
  tenantId: string;
  memberId: string;
}): Promise<void> => {
  const urgency = params.daysUntilDue === 1 ? '⚠️ FINAL REMINDER' : '📅 PAYMENT REMINDER';
  const message =
    `━━━━━━━━━━━━━━━━━\n` +
    `${urgency}\n\n` +
    `Hi ${params.memberName},\n` +
    `Your ${params.groupName} contribution of\n` +
    `KES ${params.amount.toLocaleString('en-KE')} is due on\n` +
    `${params.dueDate} (${params.daysUntilDue} day${params.daysUntilDue > 1 ? 's' : ''} away).\n\n` +
    `Reply BALANCE to check your status.\n` +
    `━━━━━━━━━━━━━━━━━`;

  await enqueueNotification({
    channel: 'WHATSAPP',
    to: params.phone,
    message,
    tenantId: params.tenantId,
    memberId: params.memberId,
    priority: 5,
  });
};

/**
 * Sent when an MGR pot or loan is disbursed.
 * Priority: CRITICAL (1).
 */
export const enqueueDisbursementAlert = async (params: {
  phone: string;
  memberName: string;
  amount: number;
  disbursementType: 'MGR_PAYOUT' | 'LOAN' | 'WITHDRAWAL';
  reference: string;
  tenantId: string;
  memberId: string;
}): Promise<void> => {
  const typeLabel =
    params.disbursementType === 'MGR_PAYOUT'
      ? '🎉 MGR PAYOUT RECEIVED'
      : params.disbursementType === 'LOAN'
        ? '✅ LOAN DISBURSED'
        : '✅ WITHDRAWAL PROCESSED';

  const message =
    `━━━━━━━━━━━━━━━━━\n` +
    `${typeLabel}\n\n` +
    `Hi ${params.memberName}!\n` +
    `KES ${params.amount.toLocaleString('en-KE')} has been sent\n` +
    `to your M-Pesa.\n` +
    `Ref: ${params.reference}\n\n` +
    `Check your M-Pesa balance.\n` +
    `━━━━━━━━━━━━━━━━━`;

  await enqueueNotification({
    channel: 'WHATSAPP',
    to: params.phone,
    message,
    tenantId: params.tenantId,
    memberId: params.memberId,
    priority: 1,
  });
};

/**
 * Weekly summary report to SACCO admins — sent every Monday.
 * Delivered via EMAIL for formal record-keeping.
 */
export const enqueueAdminWeeklyReport = async (params: {
  email: string;
  saccoName: string;
  weeklyVolume: number;
  newMembers: number;
  activeChamas: number;
  tenantId: string;
}): Promise<void> => {
  const message =
    `Weekly Summary for ${params.saccoName}\n\n` +
    `Week Ending: ${new Date().toLocaleDateString('en-KE')}\n` +
    `Total Contributions: KES ${params.weeklyVolume.toLocaleString('en-KE')}\n` +
    `New Members: ${params.newMembers}\n` +
    `Active Chamas: ${params.activeChamas}\n\n` +
    `Login to your dashboard for the full breakdown:\n` +
    `https://${params.tenantId}.tujijenge.app`;

  await enqueueNotification({
    channel: 'EMAIL',
    to: params.email,
    message,
    subject: `📊 Weekly Report — ${params.saccoName}`,
    tenantId: params.tenantId,
    priority: 5,
  });
};