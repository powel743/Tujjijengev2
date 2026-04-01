// backend/src/routes/mpesa.routes.ts
import { FastifyInstance } from 'fastify';
import * as mpesaController from '../controllers/mpesa.controller';

/**
 * MPESA WEBHOOK ROUTES
 */
export async function mpesaRoutes(app: FastifyInstance) {
  // Paybill Validation URL
  app.post('/c2b/validate', mpesaController.validate);
  
  // Paybill Confirmation URL
  app.post('/c2b/confirm', mpesaController.confirm);
}