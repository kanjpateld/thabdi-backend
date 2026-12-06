import path from 'node:path';
import fs from 'node:fs';
import express, { Router } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { env, isProd, isTest, isVercel, SERVER_ROOT, uploadDir } from './config/env';
import { logger } from './lib/logger';
import { sequelize } from './db/sequelize';
import { requireAuth } from './middlewares/auth';
import { apiLimiter } from './middlewares/rateLimiters';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { publicRoutes } from './modules/public/routes';
import { authRoutes } from './modules/auth/routes';
import { categoryRoutes, productRoutes } from './modules/catalog/routes';
import { orderRoutes, paymentRoutes } from './modules/orders/routes';
import { dashboardRoutes, reportRoutes } from './modules/reports/routes';
import {
  expenseCategoryRoutes,
  expenseRoutes,
  partnerFinanceRoutes,
  partnerRoutes,
  settlementRoutes,
} from './modules/finance/routes';
import { settingsRoutes, uploadRoutes } from './modules/settings/routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'img-src': ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com'],
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        },
      },
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
      allowedHeaders: ['Content-Type', 'X-Requested-With', 'X-Device-Token'],
    }),
  );
  if (!isTest) {
    app.use(
      pinoHttp({
        logger,
        autoLogging: { ignore: (req) => req.url === '/api/health' },
        serializers: {
          req: (req) => ({ method: req.method, url: req.url }),
          res: (res) => ({ statusCode: res.statusCode }),
        },
      }),
    );
  }
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Uploaded images (local storage mode)
  try {
    fs.mkdirSync(uploadDir, { recursive: true });
  } catch {
    // read-only filesystem (Vercel): bundled brand images are still served, new uploads go to Cloudinary
  }
  app.use('/uploads', express.static(uploadDir, { maxAge: '7d', fallthrough: false, dotfiles: 'deny' }));

  const api = Router();
  api.use(apiLimiter);
  api.get('/health', async (_req, res) => {
    await sequelize.authenticate();
    res.json({ data: { ok: true, time: new Date().toISOString() } });
  });
  api.use('/public', publicRoutes);
  api.use('/auth', authRoutes);

  const admin = Router();
  admin.use(requireAuth);
  admin.use('/dashboard', dashboardRoutes);
  admin.use('/products', productRoutes);
  admin.use('/product-categories', categoryRoutes);
  admin.use('/orders', orderRoutes);
  admin.use('/payments', paymentRoutes);
  admin.use('/reports', reportRoutes);
  admin.use('/partners', partnerRoutes);
  admin.use('/expense-categories', expenseCategoryRoutes);
  admin.use('/expenses', expenseRoutes);
  admin.use('/settlements', settlementRoutes);
  admin.use('/partner-finance', partnerFinanceRoutes);
  admin.use('/settings', settingsRoutes);
  admin.use('/uploads', uploadRoutes);
  api.use('/admin', admin);

  app.use('/api', api);
  app.use('/api', notFoundHandler);

  // Production: serve the built frontend (single origin => same-site cookies, simple QR URL).
  // FRONTEND_DIST can point elsewhere; by default it is the sibling ../frontend/dist folder.
  // On Vercel the frontend is served by the CDN instead (see /vercel.json).
  const clientDist = process.env.FRONTEND_DIST ? path.resolve(process.env.FRONTEND_DIST) : path.resolve(SERVER_ROOT, '../frontend/dist');
  if (isProd && !isVercel && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist, { maxAge: '1h', index: false }));
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
