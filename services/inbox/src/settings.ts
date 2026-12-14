import { z } from 'zod';

const jsonStringList = z.string().transform((raw, ctx) => {
  try {
    return z.array(z.string()).parse(JSON.parse(raw));
  } catch {
    ctx.addIssue({ code: 'custom', message: 'expected a JSON list of strings' });
    return z.NEVER;
  }
});

const settingsSchema = z.object({
  ANTHROPIC_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().default('claude-opus-5-5'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  DEMO_PASSCODE: z.string().optional(),
  LLM_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
  DAILY_LLM_SPEND_CAP_USD: z.coerce.number().positive().default(5),
  CORS_ORIGINS: jsonStringList.default([]),

  INBOX_HOST: z.string().default('localhost'),
  INBOX_PORT: z.coerce.number().int().positive().default(8002),
  INBOX_KNOWLEDGE_URL: z.url().default('http://localhost:8001'),
  INBOX_DATA_DIR: z.string().default('../../data/inbox'),
  INBOX_PROMPTS_DIR: z.string().default('../../prompts/inbox'),
  INBOX_PRICING_PATH: z.string().default('../../config/pricing.json'),
});

export type Settings = z.infer<typeof settingsSchema>;

export function loadSettings(env: NodeJS.ProcessEnv = process.env): Settings {
  const blanksRemoved = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  return settingsSchema.parse(blanksRemoved);
}
