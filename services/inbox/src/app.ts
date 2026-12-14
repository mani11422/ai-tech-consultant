import cors from 'cors';
import express, { type Express, type Router } from 'express';

import { errorHandler } from './errors.js';
import type { Settings } from './settings.js';

export function createApp(settings: Settings, routes?: Router): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());
  if (settings.CORS_ORIGINS.length > 0) {
    app.use(cors({ origin: settings.CORS_ORIGINS }));
  }

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'inbox', llm_provider: settings.LLM_PROVIDER });
  });

  if (routes) app.use(routes);

  app.use(errorHandler);
  return app;
}
