import pino from 'pino';

import type { Settings } from './settings.js';

export function createLogger(settings: Settings): pino.Logger {
  return pino({ name: 'inbox', level: settings.LOG_LEVEL });
}
