import { createRoutes } from './api/routes.js';
import { createApp } from './app.js';
import { createKnowledgeClient } from './kb/knowledgeClient.js';
import { createLLMClient } from './llm/client.js';
import { loadPrompt } from './llm/prompts.js';
import { createLogger } from './logger.js';
import { loadSettings } from './settings.js';
import { Mailbox } from './store/mailbox.js';

const settings = loadSettings();
const logger = createLogger(settings);

const mailbox = new Mailbox(settings.INBOX_DATA_DIR);
logger.info({ added: mailbox.seed(settings.INBOX_SEED_PATH) }, 'mailbox_seeded');

const routes = createRoutes({
  settings,
  mailbox,
  logger,
  llm: createLLMClient(settings, logger),
  knowledge: createKnowledgeClient({
    baseUrl: settings.INBOX_KNOWLEDGE_URL,
    timeoutMs: settings.INBOX_KB_TIMEOUT_MS,
    topK: settings.INBOX_KB_TOP_K,
    passcode: settings.DEMO_PASSCODE,
  }),
  prompts: {
    classify: await loadPrompt(settings.INBOX_PROMPTS_DIR, 'classify', 1),
    draft: await loadPrompt(settings.INBOX_PROMPTS_DIR, 'draft', 1),
  },
});

createApp(settings, routes).listen(settings.INBOX_PORT, settings.INBOX_HOST, () => {
  logger.info({ host: settings.INBOX_HOST, port: settings.INBOX_PORT }, 'listening');
});
