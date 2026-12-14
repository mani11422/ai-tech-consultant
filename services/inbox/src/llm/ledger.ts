import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// The ledger file is shared by all services so the daily cap is one total, not one per service.
// Every service creates the same table; keep this schema identical in knowledge and scoping.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS llm_calls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    service TEXT NOT NULL,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    prompt TEXT NOT NULL,
    attempt INTEGER NOT NULL,
    outcome TEXT NOT NULL,
    input_tokens INTEGER NOT NULL,
    output_tokens INTEGER NOT NULL,
    cache_read_tokens INTEGER NOT NULL,
    cache_write_tokens INTEGER NOT NULL,
    cost_usd REAL NOT NULL,
    latency_ms INTEGER NOT NULL,
    request_id TEXT
);
CREATE INDEX IF NOT EXISTS llm_calls_ts ON llm_calls (ts);
`;

export interface CallRecord {
  ts: string;
  service: string;
  provider: string;
  model: string;
  prompt: string;
  attempt: number;
  outcome: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
  latencyMs: number;
  requestId: string | null;
}

export class Ledger {
  private readonly db: DatabaseSync;

  constructor(file: string) {
    mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file, { timeout: 10_000 });
    this.db.exec('PRAGMA journal_mode=WAL');
    this.db.exec(SCHEMA);
  }

  record(call: CallRecord): void {
    this.db
      .prepare(
        `INSERT INTO llm_calls (ts, service, provider, model, prompt, attempt, outcome,
          input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd,
          latency_ms, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        call.ts,
        call.service,
        call.provider,
        call.model,
        call.prompt,
        call.attempt,
        call.outcome,
        call.inputTokens,
        call.outputTokens,
        call.cacheReadTokens,
        call.cacheWriteTokens,
        call.costUsd,
        call.latencyMs,
        call.requestId,
      );
  }

  spentOn(day: Date): number {
    const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
    // Python writes isoformat() with +00:00; compare in the same format so both sort together.
    const since = start.toISOString().replace('.000Z', '+00:00');
    const row = this.db
      .prepare('SELECT COALESCE(SUM(cost_usd), 0) AS spent FROM llm_calls WHERE ts >= ?')
      .get(since) as { spent: number } | undefined;
    return row?.spent ?? 0;
  }
}

export function isoNow(): string {
  return new Date().toISOString().replace('Z', '+00:00');
}
