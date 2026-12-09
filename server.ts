import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import fs from 'fs';
import helmet from 'helmet';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './server/config/database.ts';
import { sanitizeRequestBody } from './server/middleware/auth.ts';
import authRoutes from './server/routes/authRoutes.ts';
import billingRoutes from './server/routes/billingRoutes.ts';
import coreRoutes from './server/routes/coreRoutes.ts';
import { startBackgroundCallWorker } from './server/services/schedulerService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  await db.init();
  startBackgroundCallWorker();

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);

  // Security headers (frameguard disabled so AI Studio preview iframe loads smoothly)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    })
  );

  // Restricted CORS — never wildcard on authenticated endpoints
  const allowedOrigins = new Set<string>([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);
  if (process.env.APP_URL) {
    allowedOrigins.add(process.env.APP_URL.replace(/\/$/, ''));
  }
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin) || origin.endsWith('.run.app')) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS policy'));
      },
      credentials: false,
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(sanitizeRequestBody);

  // Safe local uploads serving (images + generated TTS WAV files inside /uploads/)
  const uploadsDir = path.resolve(__dirname, 'uploads');
  const ttsDir = path.resolve(uploadsDir, 'tts');
  if (!fs.existsSync(ttsDir)) {
    fs.mkdirSync(ttsDir, { recursive: true });
  }
  app.use(
    '/uploads',
    express.static(uploadsDir, {
      dotfiles: 'deny',
      index: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400');
      },
    })
  );

  // Health check
  app.get('/api/v1/health', (_req, res) => {
    res.json({ ok: true, service: 'GoldCraft API', database: db.getMode().engine });
  });

  // REST API v1
  app.use('/api/v1', authRoutes);
  app.use('/api/v1', coreRoutes);
  app.use('/api/v1', billingRoutes);

  // 404 handler for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Mount Vite dev server in development, static dist/ in production
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = err?.status || 500;
    res.status(status).json({ error: err?.message || 'Internal server error.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[GoldCraft] Server running on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('[GoldCraft] Fatal startup error:', err);
  process.exit(1);
});
