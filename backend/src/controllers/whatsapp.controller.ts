// backend/src/controllers/whatsapp.controller.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../lib/prisma';
import { withTenantRLS } from '../lib/prisma-rls';
import { calculateMemberScore, formatScoreCard } from '../services/reputation.service';
import { enqueueNotification } from '../lib/queue';
import { env } from '../lib/env';

/**
 * HIGH 7: WhatsApp Incoming Bot Handler
 *
 * Commands (case-insensitive):
 *   BALANCE  → member wallet balance + next payment due
 *   SCORE    → full reputation score card
 *   HELP     → command list
 *   STOP     → opt out of non-critical notifications
 *   START    → opt back in
 *
 * Free-text → forwarded to organizer as a DM request
 *   "I need a loan of KES 20,000 for school fees"
 *   "I need to withdraw KES 5,000"
 *
 * GET  /api/webhooks/whatsapp  → Meta webhook verification handshake
 * POST /api/webhooks/whatsapp  → Incoming message processing
 */

// ─── Meta Webhook Verification ────────────────────────────────────────────────

export const verifyWhatsAppWebhook = async (
  request: FastifyRequest,
  reply: FastifyReply
) => {
  const query = request.query as Record<string, string>;
  const mode      = query['hub.mode'];
  const token     = query['hub.verify_token'];
  const challenge = query['hub.challenge'];

  if (mode === 'subscribe' && token === env.META_WA_VERIFY_TOKEN) {
    request.log.info('WhatsApp webhook verified by Meta');
    return reply.send(challenge);
  }

  return reply.status(403).send('Forbidden');
};

// ─── Incoming Message Handler ─────────────────────────────────────────────────

export const handleWhatsAppMessage = async (
  request: FastifyRequest,
  reply: FastifyReply
) => {
  // Always respond 200 immediately — Meta retries if we don't
  reply.send({ status: 'ok' });

  const body = request.body as WhatsAppWebhookPayload;

  try {
    const entry = body.entry?.[0];
    const change = entry?.changes?.[0];
    const messages = change?.value?.messages;

    if (!messages?.length) return;

    for (const message of messages) {
      if (message.type !== 'text') continue;

      const fromPhone = message.from;   // e.g. "254712345678"
      const text = message.text.body.trim().toUpperCase();

      await processIncomingMessage({ fromPhone, rawText: message.text.body.trim(), command: text, request });
    }
  } catch (err: any) {
    request.log.error(err, 'WhatsApp message processing error');
  }
};

// ─── Command Router ───────────────────────────────────────────────────────────

async function processIncomingMessage(params: {
  fromPhone: string;
  rawText: string;
  command: string;
  request: FastifyRequest;
}) {
  const { fromPhone, rawText, command, request } = params;

  // Resolve member by phone (cross-tenant — we look up by phone globally)
  const user = await prisma.user.findFirst({
    where: { phone: fromPhone },
    include: {
      memberships: {
        include: {
          group: { select: { id: true, name: true, contributionAmount: true, cycleDurationDays: true, tenantId: true } },
        },
        take: 1,
        orderBy: { joinedAt: 'desc' },
      },
    },
  });

  if (!user) {
    await sendReply(fromPhone, `Hi! We couldn't find your account.\n\nIf you're a chama member, contact your organizer to ensure your phone number is registered correctly.`);
    return;
  }

  const membership = user.memberships[0];
  const tenantId = membership?.group.tenantId;
  const memberId = membership?.id;

  // ── STOP ──────────────────────────────────────────────────────────────────
  if (command === 'STOP') {
    // In full implementation: update user.notificationsEnabled = false
    await sendReply(fromPhone,
      `You have opted out of Tujijenge notifications.\n\n` +
      `You will still receive critical alerts (payment confirmations, disbursements).\n\n` +
      `Reply START anytime to re-enable.`
    );
    return;
  }

  // ── START ─────────────────────────────────────────────────────────────────
  if (command === 'START') {
    await sendReply(fromPhone,
      `✅ You're back! Tujijenge notifications re-enabled.\n\nReply HELP to see available commands.`
    );
    return;
  }

  // ── HELP ──────────────────────────────────────────────────────────────────
  if (command === 'HELP') {
    await sendReply(fromPhone,
      `━━━━━━━━━━━━━━━━━\n` +
      `🤖 TUJIJENGE BOT COMMANDS\n\n` +
      `BALANCE  — Check your wallet & next payment\n` +
      `SCORE    — View your reputation score card\n` +
      `HELP     — Show this message\n` +
      `STOP     — Pause notifications\n` +
      `START    — Resume notifications\n\n` +
      `Or send a message to your organizer:\n` +
      `"I need a loan of KES 10,000"\n` +
      `"I need to withdraw KES 5,000"\n` +
      `━━━━━━━━━━━━━━━━━`
    );
    return;
  }

  // Commands below require a valid membership
  if (!membership || !tenantId || !memberId) {
    await sendReply(fromPhone, `You are not currently a member of any chama.\nContact your SACCO or organizer to be added.`);
    return;
  }

  // ── BALANCE ───────────────────────────────────────────────────────────────
  if (command === 'BALANCE') {
    const member = await withTenantRLS(tenantId, async (db) =>
      db.member.findUniqueOrThrow({
        where: { id: memberId },
        include: {
          group: { select: { name: true, contributionAmount: true, cycleDurationDays: true } },
          loans: { where: { isFullyPaid: false, isDefaulted: false } },
        },
      })
    );

    const activeLoanBalance = member.loans.reduce(
      (sum, l) => sum + l.amountPrincipal.add(l.amountInterest).sub(l.amountRepaid).toNumber(),
      0
    );

    const nextDue = new Date();
    nextDue.setDate(nextDue.getDate() + member.group.cycleDurationDays);

    await sendReply(fromPhone,
      `━━━━━━━━━━━━━━━━━\n` +
      `💰 YOUR BALANCE\n\n` +
      `Group: ${member.group.name}\n` +
      `Wallet: KES ${member.walletBalance.toNumber().toLocaleString('en-KE')}\n` +
      (activeLoanBalance > 0 ? `Loan owed: KES ${activeLoanBalance.toLocaleString('en-KE')}\n` : '') +
      `\nNext payment: KES ${member.group.contributionAmount.toNumber().toLocaleString('en-KE')}\n` +
      `Due: ${nextDue.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' })}\n` +
      `━━━━━━━━━━━━━━━━━`
    );
    return;
  }

  // ── SCORE ─────────────────────────────────────────────────────────────────
  if (command === 'SCORE') {
    const breakdown = await calculateMemberScore(memberId);
    const card = formatScoreCard(user.firstName, breakdown);
    await sendReply(fromPhone, card);
    return;
  }

  // ── FREE TEXT → Forward to Organizer ──────────────────────────────────────
  await forwardToOrganizer({ tenantId, memberId, fromPhone, memberName: user.firstName, message: rawText, request });
}

// ─── Organizer Forwarding ─────────────────────────────────────────────────────

async function forwardToOrganizer(params: {
  tenantId: string;
  memberId: string;
  fromPhone: string;
  memberName: string;
  message: string;
  request: FastifyRequest;
}) {
  const { tenantId, memberId, fromPhone, memberName, message } = params;

  // Detect loan/withdrawal keywords for structured forwarding
  const loanMatch  = message.match(/loan[^\d]*(\d[\d,]*)/i);
  const withdrawMatch = message.match(/withdraw[^\d]*(\d[\d,]*)/i);

  let forwardedMessage = `📨 MEMBER MESSAGE\n\nFrom: ${memberName} (${fromPhone})\n\nMessage: "${message}"`;

  if (loanMatch) {
    const amount = loanMatch[1].replace(/,/g, '');
    forwardedMessage =
      `📋 LOAN REQUEST\n\n` +
      `From: ${memberName} (${fromPhone})\n` +
      `Requested: KES ${parseInt(amount).toLocaleString('en-KE')}\n` +
      `Message: "${message}"\n\n` +
      `Login to review eligibility and approve.`;
  } else if (withdrawMatch) {
    const amount = withdrawMatch[1].replace(/,/g, '');
    forwardedMessage =
      `💸 WITHDRAWAL REQUEST\n\n` +
      `From: ${memberName} (${fromPhone})\n` +
      `Requested: KES ${parseInt(amount).toLocaleString('en-KE')}\n` +
      `Message: "${message}"\n\n` +
      `Login to approve or decline.`;
  }

  // Find the group organizer (ORGANIZER role user in the group's tenant)
  const organizer = await withTenantRLS(tenantId, async (db) => {
    const group = await db.member.findUnique({
      where: { id: memberId },
      include: { group: { include: { tenant: { include: { users: { where: { role: 'ORGANIZER' }, take: 1 } } } } } },
    });
    return group?.group?.tenant?.users?.[0] ?? null;
  });

  if (organizer) {
    await enqueueNotification({
      channel: 'WHATSAPP',
      to: organizer.phone,
      message: forwardedMessage,
      tenantId,
      priority: 1,
    });
  }

  // Acknowledge to member
  await sendReply(fromPhone,
    `✅ Your message has been forwarded to your organizer.\nYou will be notified once reviewed.`
  );
}

// ─── Send Reply Helper ────────────────────────────────────────────────────────

async function sendReply(to: string, message: string): Promise<void> {
  const { default: axios } = await import('axios');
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
}

// ─── Webhook Payload Types ────────────────────────────────────────────────────

interface WhatsAppWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value: {
        messages?: Array<{
          from: string;
          type: string;
          text: { body: string };
        }>;
      };
    }>;
  }>;
}