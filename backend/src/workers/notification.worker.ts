// backend/src/workers/notification.worker.ts
import { Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import AfricasTalking from 'africastalking';
import nodemailer from 'nodemailer';
import axios from 'axios';
import { env } from '../lib/env';
import { NotificationJobData } from '../lib/queue';

/**
 * PHASE 4: Notification Worker
 * Delivery strategy: WHATSAPP → fail → auto-fallback to SMS
 * Runs as a separate process, booted from index.ts
 */

// ─── Service Init ─────────────────────────────────────────────────────────────

const at = AfricasTalking({ apiKey: env.AT_API_KEY, username: env.AT_USERNAME });
const atSMS = at.SMS;

const mailer = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
});

// FIX: Use REDIS_HOST + REDIS_PORT (matches env.ts) — NOT env.REDIS_URL
const workerRedis = new IORedis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

// ─── Channel Senders ──────────────────────────────────────────────────────────

const sendWhatsApp = async (to: string, message: string): Promise<void> => {
  await axios.post(
    `https://graph.facebook.com/v21.0/${env.META_WA_PHONE_ID}/messages`,
    {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { preview_url: false, body: message },
    },
    {
      headers: {
        Authorization: `Bearer ${env.META_WA_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
    }
  );
};

const sendSMS = async (to: string, message: string): Promise<void> => {
  await atSMS.send({ to: [to], from: env.AT_SENDER_ID, message });
};

const sendEmail = async (to: string, message: string, subject?: string): Promise<void> => {
  await mailer.sendMail({
    from: `"Tujijenge" <${env.SMTP_FROM}>`,
    to,
    subject: subject ?? 'Tujijenge Notification',
    text: message,
  });
};

// ─── Worker ───────────────────────────────────────────────────────────────────

export const notificationWorker = new Worker<NotificationJobData>(
  'notifications',
  async (job: Job<NotificationJobData>) => {
    const { channel, to, message, subject } = job.data;

    job.log(`Processing [${channel}] → ${to}`);

    if (channel === 'WHATSAPP') {
      try {
        await sendWhatsApp(to, message);
        job.log(`✅ WhatsApp delivered to ${to}`);
      } catch (waError: any) {
        // WhatsApp failed — fall back to SMS automatically
        const waMsg = waError?.response?.data?.error?.message ?? waError.message;
        job.log(`⚠️ WhatsApp failed (${waMsg}). Falling back to SMS...`);

        try {
          await sendSMS(to, message);
          job.log(`✅ SMS fallback delivered to ${to}`);
        } catch (smsError: any) {
          // Both channels failed — throw so BullMQ retries with backoff
          throw new Error(`Both WhatsApp and SMS failed. Last error: ${smsError.message}`);
        }
      }
    } else if (channel === 'SMS') {
      await sendSMS(to, message);
      job.log(`✅ SMS delivered to ${to}`);
    } else if (channel === 'EMAIL') {
      await sendEmail(to, message, subject);
      job.log(`✅ Email delivered to ${to}`);
    } else {
      throw new Error(`Unknown notification channel: ${channel}`);
    }

    return { deliveredAt: new Date().toISOString(), channel, to };
  },
  {
    connection: workerRedis,
    concurrency: 10,
  }
);

// ─── Worker Events ────────────────────────────────────────────────────────────

notificationWorker.on('completed', (job) => {
  console.log(`✅ [Worker] Job ${job.id} (${job.data.channel} → ${job.data.to}) done`);
});

notificationWorker.on('failed', (job, err) => {
  console.error(`❌ [Worker] Job ${job?.id} failed after all retries: ${err.message}`);
});

notificationWorker.on('error', (err) => {
  console.error(`❌ [Worker] Worker error:`, err.message);
});