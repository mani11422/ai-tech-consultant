import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { z } from 'zod';

import type { AuditEntry, Category, Draft, Email, EmailStatus, Review, Risk } from '../records.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS emails (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    from_name TEXT NOT NULL,
    from_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    received_at TEXT NOT NULL,
    category TEXT,
    risk TEXT,
    status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS drafts (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    email_id TEXT NOT NULL,
    data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews (email_id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS autonomy (
    category TEXT PRIMARY KEY,
    streak INTEGER NOT NULL,
    enabled INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    email_id TEXT,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    event TEXT NOT NULL,
    detail TEXT
);
CREATE TABLE IF NOT EXISTS outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    draft_id TEXT NOT NULL UNIQUE,
    to_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
);
`;

const seedFile = z.array(
  z.object({
    id: z.string(),
    thread_id: z.string(),
    from_name: z.string(),
    from_email: z.string(),
    subject: z.string(),
    body: z.string(),
    received_at: z.string(),
    holdout: z.boolean(),
  }),
);

export interface AutonomyState {
  streak: number;
  enabled: boolean;
}

export class Mailbox {
  private readonly db: DatabaseSync;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.db = new DatabaseSync(path.join(dataDir, 'inbox.sqlite'), { timeout: 10_000 });
    this.db.exec(SCHEMA);
  }

  /** Adds any dataset email not stored yet; holdout emails are reserved for evals. */
  seed(file: string): number {
    const emails = seedFile.parse(JSON.parse(readFileSync(file, 'utf8')));
    const insert = this.db.prepare(
      `INSERT OR IGNORE INTO emails
       (id, thread_id, from_name, from_email, subject, body, received_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'new')`,
    );
    return this.transaction(() => {
      let added = 0;
      for (const e of emails) {
        if (e.holdout) continue;
        const { changes } = insert.run(
          e.id,
          e.thread_id,
          e.from_name,
          e.from_email,
          e.subject,
          e.body,
          e.received_at,
        );
        if (changes === 0) continue;
        added += 1;
        this.addAudit(e.id, {
          at: e.received_at,
          actor: 'system',
          event: 'received',
          detail: null,
        });
      }
      return added;
    });
  }

  transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  emails(): Email[] {
    const rows = this.db.prepare('SELECT * FROM emails').all() as unknown as Email[];
    // Dataset timestamps carry offsets, so compare instants rather than strings.
    return rows.sort((a, b) => Date.parse(b.received_at) - Date.parse(a.received_at));
  }

  email(id: string): Email | undefined {
    const row = this.db.prepare('SELECT * FROM emails WHERE id = ?').get(id);
    return row as unknown as Email | undefined;
  }

  setStatus(id: string, status: EmailStatus): void {
    this.db.prepare('UPDATE emails SET status = ? WHERE id = ?').run(status, id);
  }

  setClassification(id: string, category: Category, risk: Risk): void {
    this.db
      .prepare('UPDATE emails SET category = ?, risk = ? WHERE id = ?')
      .run(category, risk, id);
  }

  addDraft(emailId: string, draft: Draft): void {
    this.db
      .prepare('INSERT INTO drafts (id, email_id, data) VALUES (?, ?, ?)')
      .run(draft.id, emailId, JSON.stringify(draft));
  }

  latestDraft(emailId: string): Draft | null {
    const row = this.db
      .prepare('SELECT data FROM drafts WHERE email_id = ? ORDER BY seq DESC LIMIT 1')
      .get(emailId) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as Draft) : null;
  }

  draftEmailId(draftId: string): string | undefined {
    const row = this.db.prepare('SELECT email_id FROM drafts WHERE id = ?').get(draftId) as
      { email_id: string } | undefined;
    return row?.email_id;
  }

  setReview(emailId: string, review: Review): void {
    this.db
      .prepare('INSERT INTO reviews (email_id, data) VALUES (?, ?)')
      .run(emailId, JSON.stringify(review));
  }

  review(emailId: string): Review | null {
    const row = this.db.prepare('SELECT data FROM reviews WHERE email_id = ?').get(emailId) as
      { data: string } | undefined;
    return row ? (JSON.parse(row.data) as Review) : null;
  }

  autonomy(category: Category): AutonomyState {
    const row = this.db
      .prepare('SELECT streak, enabled FROM autonomy WHERE category = ?')
      .get(category) as { streak: number; enabled: number } | undefined;
    return { streak: row?.streak ?? 0, enabled: row?.enabled === 1 };
  }

  setAutonomy(category: Category, state: AutonomyState): void {
    this.db
      .prepare(
        `INSERT INTO autonomy (category, streak, enabled) VALUES (?, ?, ?)
         ON CONFLICT (category) DO UPDATE SET streak = excluded.streak, enabled = excluded.enabled`,
      )
      .run(category, state.streak, state.enabled ? 1 : 0);
  }

  addAudit(emailId: string | null, entry: AuditEntry): void {
    this.db
      .prepare('INSERT INTO audit (email_id, at, actor, event, detail) VALUES (?, ?, ?, ?, ?)')
      .run(emailId, entry.at, entry.actor, entry.event, entry.detail);
  }

  audit(emailId: string): AuditEntry[] {
    const rows = this.db
      .prepare('SELECT at, actor, event, detail FROM audit WHERE email_id = ? ORDER BY seq')
      .all(emailId);
    return rows as unknown as AuditEntry[];
  }

  /** Writing the same draft twice returns the first entry, so a retry never sends twice. */
  send(draftId: string, to: string, subject: string, body: string): string {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO outbox (draft_id, to_email, subject, body, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(draftId, to, subject, body, new Date().toISOString());
    const row = this.db.prepare('SELECT seq FROM outbox WHERE draft_id = ?').get(draftId) as {
      seq: number;
    };
    return `ob_${String(row.seq).padStart(4, '0')}`;
  }
}
