// backend/src/routes/paystack.routes.ts
import { FastifyInstance } from 'fastify';
import { authGuard } from '../middleware/auth';
import * as paystackController from '../controllers/paystack.controller';

export async function paystackRoutes(app: FastifyInstance) {
  // Member initiates card payment (auth required)
  app.post('/initialize', { preHandler: [authGuard] }, paystackController.initializeCardPayment);

  // Frontend callback after redirect from Paystack hosted page (auth required)
  app.get<{ Params: { reference: string } }>('/verify/:reference', { preHandler: [authGuard] }, paystackController.verifyCardPayment);
}

export async function paystackWebhookRoutes(app: FastifyInstance) {
  // Paystack server-to-server webhook (NO auth — validated by signature)
  app.post('/', paystackController.paystackWebhook);
}