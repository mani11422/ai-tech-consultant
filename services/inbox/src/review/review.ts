import { z } from 'zod';

import { afterReview } from '../autonomy/streak.js';
import { lockedReasons } from '../draft/policy.js';
import { AlreadyReviewed, DraftNotFound, StaleDraft, ValidationError } from '../errors.js';
import {
  reviewableStatuses,
  reviewAction,
  type Category,
  type Draft,
  type EmailStatus,
  type ReviewAction,
} from '../records.js';
import type { Mailbox } from '../store/mailbox.js';

const reviewBody = z.object({
  action: reviewAction,
  final_text: z.string().nullish(),
  reason: z.string().nullish(),
  reviewer: z.string().trim().min(1),
});

const pastTense: Record<ReviewAction, string> = {
  approve: 'approved',
  edit: 'edited',
  reject: 'rejected',
  escalate: 'escalated',
};

export interface ReviewResult {
  status: EmailStatus;
  sent: { outbox_id: string } | null;
  autonomy: { category: Category; streak: number; threshold: number };
}

export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`);
  throw new ValidationError(issues.join('; '));
}

function textToSend(draft: Draft, action: ReviewAction, finalText: string | null): string | null {
  if (action === 'approve') {
    if (finalText !== null && finalText !== draft.reply) {
      throw new ValidationError('The text changed; use edit and give a reason.');
    }
    return draft.reply;
  }
  if (action !== 'edit') return null;
  if (!finalText?.trim() || finalText === draft.reply) {
    throw new ValidationError('An edit must change the draft text.');
  }
  return finalText;
}

function updateStreak(
  mailbox: Mailbox,
  emailId: string,
  category: Category,
  action: ReviewAction,
): number {
  if (category === 'other' || lockedReasons[category]) return 0;
  const before = mailbox.autonomy(category);
  const after = afterReview(before, action);
  mailbox.setAutonomy(category, after);

  const log = (event: string, detail: string) => {
    mailbox.addAudit(emailId, { at: new Date().toISOString(), actor: 'system', event, detail });
  };
  if (before.streak > 0 && after.streak === 0) {
    log('streak_reset', `${category} streak was ${String(before.streak)}.`);
  }
  if (before.enabled && !after.enabled) log('autonomy_disabled', category);
  return after.streak;
}

export function reviewDraft(
  mailbox: Mailbox,
  threshold: number,
  draftId: string,
  body: unknown,
): ReviewResult {
  return mailbox.transaction(() => {
    const emailId = mailbox.draftEmailId(draftId);
    const email = emailId ? mailbox.email(emailId) : undefined;
    if (!email) throw new DraftNotFound(`No draft ${draftId}.`);
    if (!reviewableStatuses.includes(email.status)) {
      throw new AlreadyReviewed('This email is no longer awaiting review.');
    }
    const draft = mailbox.latestDraft(email.id);
    if (draft?.id !== draftId) throw new StaleDraft('A newer draft replaced this one.');

    const input = parseBody(reviewBody, body);
    const { action, reviewer } = input;
    const reason = input.reason?.trim() || null;
    if (action !== 'approve' && !reason) {
      throw new ValidationError(`A reason is required to ${action}.`);
    }
    const finalText = textToSend(draft, action, input.final_text ?? null);

    const at = new Date().toISOString();
    mailbox.setReview(email.id, { action, final_text: finalText, reason, reviewer, at });
    mailbox.addAudit(email.id, { at, actor: reviewer, event: pastTense[action], detail: reason });

    let status: EmailStatus = action === 'reject' ? 'rejected' : 'escalated';
    let outboxId: string | null = null;
    if (finalText !== null) {
      status = 'sent';
      outboxId = mailbox.send(draft.id, email.from_email, `Re: ${email.subject}`, finalText);
      const detail = `Outbox ${outboxId}.`;
      mailbox.addAudit(email.id, { at, actor: 'system', event: 'sent', detail });
    }
    mailbox.setStatus(email.id, status);

    const { category } = draft;
    const streak = updateStreak(mailbox, email.id, category, action);
    return {
      status,
      sent: outboxId ? { outbox_id: outboxId } : null,
      autonomy: { category, streak, threshold },
    };
  });
}
