import cors from 'cors';
import express, { type Express } from 'express';

import type { Settings } from './settings.js';

export function createApp(settings: Settings): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());
  if (settings.CORS_ORIGINS.length > 0) {
    app.use(cors({ origin: settings.CORS_ORIGINS }));
  }

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'inbox' });
  });

  return app;
}
