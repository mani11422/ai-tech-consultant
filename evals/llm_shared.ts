// Setup shared by the two inbox LLM suites.
import { createLogger } from '../services/inbox/src/logger.js';
import { createLLMClient } from '../services/inbox/src/llm/client.js';
import { loadSettings, type Settings } from '../services/inbox/src/settings.js';

export const dryRun = process.argv.includes('--dry-run');

export function emit(result: object): void {
  process.stdout.write(`RESULT ${JSON.stringify(result)}\n`);
}

export function skipUnlessModel(): void {
  if (process.env.LLM_PROVIDER === 'anthropic' || dryRun) return;
  emit({ skipped: 'LLM_PROVIDER is not anthropic; needs ANTHROPIC_API_KEY' });
  process.exit(0);
}

export function client(overrides: Partial<Settings> = {}) {
  const settings = { ...loadSettings(), ...overrides };
  return { settings, llm: createLLMClient(settings, createLogger(settings)) };
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

export const ratio = (hits: number, total: number): number =>
  total === 0 ? 0 : Math.round((hits / total) * 1000) / 1000;
