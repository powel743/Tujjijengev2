// backend/src/routes/payment.routes.ts
import { FastifyInstance } from 'fastify';
import { authGuard } from '../middleware/auth';
import { initiateMpesaStk } from '../controllers/payment.controller';

/**
 * M-Pesa STK Push Routes
 * Registered at prefix: /api/payments/mpesa
 *
 * POST /api/payments/mpesa/stk  — initiate STK Push (auth required)
 *
 * Note: The STK callback webhook (/api/webhooks/mpesa/stk/callback)
 * is handled in mpesa.routes.ts and called by Safaricom — not the frontend.
 */
export async function mpesaPaymentRoutes(app: FastifyInstance) {
  // Initiate STK Push — member gets M-Pesa PIN prompt on their phone
  app.post('/stk', { preHandler: [authGuard] }, initiateMpesaStk);
}