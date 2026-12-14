import { createApp } from './app.js';
import { createLogger } from './logger.js';
import { loadSettings } from './settings.js';

const settings = loadSettings();
const logger = createLogger(settings);

createApp(settings).listen(settings.INBOX_PORT, settings.INBOX_HOST, () => {
  logger.info({ host: settings.INBOX_HOST, port: settings.INBOX_PORT }, 'listening');
});
