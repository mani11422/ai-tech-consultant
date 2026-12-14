import { z } from 'zod';

const jsonStringList = z.string().transform((raw, ctx) => {
  try {
    return z.array(z.string()).parse(JSON.parse(raw));
  } catch {
    ctx.addIssue({ code: 'custom', message: 'expected a JSON list of strings' });
    return z.NEVER;
  }
});

const effort = z.enum(['low', 'medium', 'high']);

const settingsSchema = z
  .object({
    LLM_PROVIDER: z.enum(['anthropic', 'stub']).default('stub'),
    ANTHROPIC_API_KEY: z.string().optional(),
    LLM_MODEL_MAIN: z.string().default('claude-sonnet-5-5'),
    LLM_MODEL_FAST: z.string().default('claude-haiku-5-5'),
    LLM_EFFORT_MAIN: effort.default('medium'),
    LLM_EFFORT_FAST: effort.default('low'),
    LLM_LEDGER_PATH: z.string().default('../../data/llm_ledger.sqlite'),
    DAILY_LLM_SPEND_CAP_USD: z.coerce.number().positive().default(2),
    LLM_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    DEMO_PASSCODE: z.string().optional(),
    CORS_ORIGINS: jsonStringList.default([]),

    INBOX_HOST: z.string().default('localhost'),
    INBOX_PORT: z.coerce.number().int().positive().default(8002),
    INBOX_KNOWLEDGE_URL: z.url().default('http://localhost:8001'),
    INBOX_DATA_DIR: z.string().default('../../data/inbox'),
    INBOX_PROMPTS_DIR: z.string().default('../../prompts/inbox'),
    INBOX_PRICING_PATH: z.string().default('../../config/pricing.json'),
    INBOX_LLM_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
    INBOX_LLM_BACKOFF_BASE_MS: z.coerce.number().positive().default(1000),
    INBOX_LLM_BACKOFF_MAX_MS: z.coerce.number().positive().default(20000),
    INBOX_LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
    INBOX_SEED_PATH: z.string().default('data/emails.json'),
    INBOX_KB_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),
    INBOX_KB_TOP_K: z.coerce.number().int().positive().default(6),
    INBOX_KB_MAX_QUESTIONS: z.coerce.number().int().positive().default(3),
    INBOX_AUTONOMY_THRESHOLD: z.coerce.number().int().positive().default(20),
    INBOX_PREVIEW_CHARS: z.coerce.number().int().positive().default(160),
    INBOX_EMAIL_MAX_CHARS: z.coerce.number().int().positive().default(8000),
    INBOX_CLASSIFY_MAX_TOKENS: z.coerce.number().int().positive().default(1024),
    INBOX_DRAFT_MAX_TOKENS: z.coerce.number().int().positive().default(4000),
  })
  .refine((s) => s.LLM_PROVIDER === 'stub' || s.ANTHROPIC_API_KEY !== undefined, {
    error: 'LLM_PROVIDER=anthropic requires ANTHROPIC_API_KEY',
    path: ['ANTHROPIC_API_KEY'],
  });

export type Settings = z.infer<typeof settingsSchema>;

export function loadSettings(env: NodeJS.ProcessEnv = process.env): Settings {
  const blanksRemoved = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  return settingsSchema.parse(blanksRemoved);
}
