import type {
  AuditEntry,
  AutonomyRow,
  Category,
  Draft,
  Email,
  EmailStatus,
  Review,
  ReviewInput,
  ReviewResult,
  Risk,
} from '../api/inbox';
import { json, problem, type MockService } from './http';
import {
  lockedReasons,
  mockEmails,
  seedAutonomy,
  seededDrafts,
  type DatasetEmail,
} from './inbox-fixtures';

// The Inbox service default; see docs/api/inbox.md.
const autonomyThreshold = 20;
const previewLength = 160;
const reviewable: readonly EmailStatus[] = ['new', 'drafted', 'kb_unavailable', 'needs_human'];

const pastTense = {
  approve: 'approved',
  edit: 'edited',
  reject: 'rejected',
  escalate: 'escalated',
} as const;

interface MailboxEntry {
  source: DatasetEmail;
  status: EmailStatus;
  category: Category | null;
  risk: Risk | null;
  draft: Draft | null;
  review: Review | null;
  audit: AuditEntry[];
}

const plusMinutes = (iso: string, minutes: number) =>
  new Date(Date.parse(iso) + minutes * 60_000).toISOString();

const firstName = (name: string) => name.split(' ')[0] ?? name;

function toEmail(entry: MailboxEntry): Email {
  const { source } = entry;
  return {
    id: source.id,
    thread_id: source.thread_id,
    from_name: source.from_name,
    from_email: source.from_email,
    subject: source.subject,
    received_at: source.received_at,
    preview: source.body.replace(/\s+/g, ' ').trim().slice(0, previewLength),
    category: entry.category,
    risk: entry.risk,
    status: entry.status,
    body: source.body,
  };
}

function summary(entry: MailboxEntry): Omit<Email, 'body'> {
  const email: Partial<Email> = toEmail(entry);
  delete email.body;
  return email as Omit<Email, 'body'>;
}

// What the mock writes for emails without a hand-written draft: no product claims, a holding
// reply, and the same human-review rules the service applies.
function templatedDraft(source: DatasetEmail, startedAt: number): Draft {
  const reasons: string[] = [];
  const locked = lockedReasons[source.expected_category];
  if (locked) reasons.push(locked);
  if (source.should_escalate && !locked) reasons.push('The classifier marked this for a person.');
  return {
    id: `dr_${source.id.slice(1)}${crypto.randomUUID().slice(0, 4)}`,
    status: reasons.length > 0 ? 'needs_human' : 'drafted',
    reply: `Hi ${firstName(source.from_name)},

Thanks for your email about "${source.subject}". I'm looking into it and will reply with details shortly.

Regards,
Arjun
Pixelmint Studio`,
    category: source.expected_category,
    risk: source.expected_risk,
    summary: `${source.from_name} wrote about "${source.subject}".`,
    requires_human: reasons.length > 0,
    requires_human_reasons: reasons,
    policy_flags: [],
    kb: [],
    cited_urls: [],
    next_action: reasons.length > 0 ? 'escalate' : 'reply',
    follow_up_date: null,
    model: 'claude-sonnet-5-5',
    prompt_version: 'draft.v1',
    latency_ms: Date.now() - startedAt,
    created_at: new Date().toISOString(),
  };
}

function processedDetail(draft: Draft): string {
  const answered = draft.kb.filter((k) => k.status === 'answered').length;
  const kb =
    draft.kb.length === 0
      ? 'no Knowledge questions'
      : `${String(draft.kb.length)} Knowledge questions, ${String(answered)} answered`;
  return `Classified ${draft.category}, risk ${draft.risk}; ${kb}.`;
}

function draftedAudit(draft: Draft): AuditEntry[] {
  const entries: AuditEntry[] = [
    { at: draft.created_at, actor: 'model', event: 'processed', detail: processedDetail(draft) },
  ];
  if (draft.status === 'kb_unavailable') {
    entries.push({
      at: draft.created_at,
      actor: 'system',
      event: 'kb_unavailable',
      detail: 'Knowledge did not answer in time; the draft makes no product claims.',
    });
  }
  return entries;
}

function seedMailbox(): Map<string, MailboxEntry> {
  const mailbox = new Map<string, MailboxEntry>();
  for (const source of mockEmails) {
    mailbox.set(source.id, {
      source,
      status: 'new',
      category: null,
      risk: null,
      draft: null,
      review: null,
      audit: [{ at: source.received_at, actor: 'system', event: 'received', detail: null }],
    });
  }
  for (const seed of seededDrafts) {
    const entry = mailbox.get(seed.emailId);
    if (!entry) continue;
    const draft: Draft = {
      ...seed.draft,
      created_at: plusMinutes(entry.source.received_at, seed.minutesAfterReceipt),
    };
    entry.draft = draft;
    entry.status = draft.status;
    entry.category = draft.category;
    entry.risk = draft.risk;
    entry.audit.push(...draftedAudit(draft));
    if (seed.review) {
      const { minutesAfterDraft, outboxId, ...review } = seed.review;
      const at = plusMinutes(draft.created_at, minutesAfterDraft);
      entry.review = { ...review, at };
      entry.status = outboxId ? 'sent' : review.action === 'reject' ? 'rejected' : 'escalated';
      entry.audit.push({
        at,
        actor: review.reviewer,
        event: pastTense[review.action],
        detail: review.reason,
      });
      if (outboxId) {
        entry.audit.push({ at, actor: 'system', event: 'sent', detail: `Outbox ${outboxId}.` });
      }
    }
  }
  return mailbox;
}

export function createInboxMock(): MockService {
  const mailbox = seedMailbox();
  const autonomy = seedAutonomy(autonomyThreshold);
  let nextOutbox = 42;

  const sorted = () =>
    [...mailbox.values()].sort((a, b) => b.source.received_at.localeCompare(a.source.received_at));

  const thread = (entry: MailboxEntry) =>
    sorted()
      .reverse()
      .filter(
        (e) =>
          e.source.thread_id === entry.source.thread_id &&
          e.source.received_at < entry.source.received_at,
      )
      .map(toEmail);

  const review = (draftId: string, input: Partial<ReviewInput>): Response => {
    const entry = [...mailbox.values()].find((e) => e.draft?.id === draftId);
    if (!entry?.draft) return problem(404, 'DraftNotFound', `No draft ${draftId}.`);
    if (!reviewable.includes(entry.status)) {
      return problem(409, 'AlreadyReviewed', 'This email is no longer awaiting review.');
    }
    const reviewer = input.reviewer?.trim();
    const reason = input.reason?.trim();
    if (!reviewer) return problem(422, 'ValidationError', 'reviewer is required.');
    if (!input.action || !(input.action in pastTense)) {
      return problem(422, 'ValidationError', 'action must be approve, edit, reject or escalate.');
    }
    if (input.action !== 'approve' && !reason) {
      return problem(422, 'ValidationError', `A reason is required to ${input.action}.`);
    }
    if (
      input.action === 'edit' &&
      (!input.final_text?.trim() || input.final_text === entry.draft.reply)
    ) {
      return problem(422, 'ValidationError', 'An edit must change the draft text.');
    }

    const { action } = input;
    const at = new Date().toISOString();
    const finalText =
      action === 'approve'
        ? entry.draft.reply
        : action === 'edit'
          ? (input.final_text ?? null)
          : null;
    const outboxId = finalText ? `ob_${String(nextOutbox++).padStart(4, '0')}` : null;
    entry.review = { action, final_text: finalText, reason: reason ?? null, reviewer, at };
    entry.status = outboxId ? 'sent' : action === 'reject' ? 'rejected' : 'escalated';
    entry.audit.push({ at, actor: reviewer, event: pastTense[action], detail: reason ?? null });
    if (outboxId)
      entry.audit.push({ at, actor: 'system', event: 'sent', detail: `Outbox ${outboxId}.` });

    const row = autonomy.find((r) => r.category === entry.draft?.category);
    if (row && !row.locked) {
      if (action === 'approve') {
        row.streak += 1;
      } else if (action === 'edit' || action === 'reject') {
        if (row.streak > 0) {
          entry.audit.push({
            at,
            actor: 'system',
            event: 'streak_reset',
            detail: `${row.category} streak was ${String(row.streak)}.`,
          });
        }
        row.streak = 0;
        row.enabled = false;
      }
      row.eligible = row.streak >= row.threshold;
    }

    const result: ReviewResult = {
      status: entry.status,
      sent: outboxId ? { outbox_id: outboxId } : null,
      autonomy: {
        category: entry.draft.category,
        streak: row?.streak ?? 0,
        threshold: row?.threshold ?? autonomyThreshold,
      },
    };
    return json(200, result);
  };

  const setAutonomy = (
    category: string,
    input: { enabled?: boolean; reviewer?: string },
  ): Response => {
    const row = autonomy.find((r) => r.category === category);
    if (!row) return problem(404, 'CategoryNotFound', `No autonomy row for ${category}.`);
    if (!input.reviewer?.trim()) return problem(422, 'ValidationError', 'reviewer is required.');
    if (row.locked) {
      return problem(409, 'AutonomyLocked', row.locked_reason ?? 'This category is locked.');
    }
    if (input.enabled && !row.eligible) {
      return problem(
        409,
        'NotEligible',
        `Needs ${String(row.threshold)} approvals in a row; the streak is ${String(row.streak)}.`,
      );
    }
    row.enabled = Boolean(input.enabled);
    return json(200, row satisfies AutonomyRow);
  };

  return ({ method, path, query, body, startedAt }) => {
    if (path === '/health') {
      return json(200, { status: 'ok', service: 'inbox', llm_provider: 'mock' });
    }
    if (method === 'GET' && path === '/v1/emails') {
      const wanted = query.get('status')?.split(',').filter(Boolean);
      const rows = sorted().filter((e) => !wanted?.length || wanted.includes(e.status));
      return json(200, rows.map(summary));
    }
    if (method === 'GET' && path === '/v1/autonomy') {
      return json(200, autonomy);
    }

    const email = /^\/v1\/emails\/([^/]+)(\/process|\/audit)?$/.exec(path);
    if (email?.[1]) {
      const id = decodeURIComponent(email[1]);
      const entry = mailbox.get(id);
      if (!entry) return problem(404, 'EmailNotFound', `No email ${id}.`);
      const action = email[2];
      if (method === 'GET' && !action) {
        return json(200, {
          email: toEmail(entry),
          thread: thread(entry),
          draft: entry.draft,
          review: entry.review,
        });
      }
      if (method === 'GET' && action === '/audit') {
        return json(200, entry.audit);
      }
      if (method === 'POST' && action === '/process') {
        if (!reviewable.includes(entry.status)) {
          return problem(409, 'AlreadyReviewed', 'This email is no longer awaiting review.');
        }
        const draft = templatedDraft(entry.source, startedAt);
        entry.draft = draft;
        entry.status = draft.status;
        entry.category = draft.category;
        entry.risk = draft.risk;
        entry.audit.push(...draftedAudit(draft));
        return json(200, draft);
      }
    }

    const reviewPath = /^\/v1\/drafts\/([^/]+)\/review$/.exec(path);
    if (reviewPath?.[1] && method === 'POST') {
      return review(decodeURIComponent(reviewPath[1]), body as Partial<ReviewInput>);
    }
    const autonomyPath = /^\/v1\/autonomy\/([^/]+)$/.exec(path);
    if (autonomyPath?.[1] && method === 'POST') {
      return setAutonomy(
        decodeURIComponent(autonomyPath[1]),
        body as { enabled?: boolean; reviewer?: string },
      );
    }
    return problem(404, 'NotFound', `No mock for ${method} ${path}.`);
  };
}
