// backend/src/routes/whatsapp.routes.ts
import { FastifyInstance } from 'fastify';
import { verifyWhatsAppWebhook, handleWhatsAppMessage } from '../controllers/whatsapp.controller';

/**
 * HIGH 7: WhatsApp Webhook Routes
 * Both endpoints are unauthenticated — verified by:
 *   GET  → META_WA_VERIFY_TOKEN handshake
 *   POST → Meta platform signature (implicit — platform-authenticated source)
 */
export async function whatsappRoutes(app: FastifyInstance) {
  // Meta webhook verification (GET)
  app.get('/', verifyWhatsAppWebhook);

  // Incoming messages (POST)
  app.post('/', handleWhatsAppMessage);
}