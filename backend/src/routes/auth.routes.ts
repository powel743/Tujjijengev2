// backend/src/routes/auth.routes.ts
import { FastifyInstance } from 'fastify';
import { authGuard } from '../middleware/auth';
import { register, login, refresh, logout, logoutAll, me } from '../controllers/auth.controller';

export async function authRoutes(app: FastifyInstance) {
  // Public
  app.post('/register', register);
  app.post('/login',    login);
  app.post('/refresh',  refresh);          // Uses HttpOnly cookie

  // Auth required
  app.post('/logout',     { preHandler: [authGuard] }, logout);
  app.post('/logout-all', { preHandler: [authGuard] }, logoutAll);
  app.get('/me',          { preHandler: [authGuard] }, me);
}