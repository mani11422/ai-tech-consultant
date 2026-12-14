import { lockedReasons } from '../draft/policy.js';
import { AutonomyLocked, CategoryNotFound, NotEligible } from '../errors.js';
import { categories, type Category, type ReviewAction } from '../records.js';
import type { AutonomyState, Mailbox } from '../store/mailbox.js';

export function afterReview(state: AutonomyState, action: ReviewAction): AutonomyState {
  if (action === 'approve') return { ...state, streak: state.streak + 1 };
  // Escalating routes the email elsewhere; it is not a judgement on the draft.
  if (action === 'escalate') return state;
  return { streak: 0, enabled: false };
}

export interface AutonomyRow {
  category: Category;
  streak: number;
  threshold: number;
  eligible: boolean;
  enabled: boolean;
  locked: boolean;
  locked_reason: string | null;
}

export function autonomyRow(mailbox: Mailbox, category: Category, threshold: number): AutonomyRow {
  const { streak, enabled } = mailbox.autonomy(category);
  const lockedReason = lockedReasons[category] ?? null;
  return {
    category,
    streak,
    threshold,
    eligible: streak >= threshold && !lockedReason,
    enabled: enabled && !lockedReason,
    locked: lockedReason !== null,
    locked_reason: lockedReason,
  };
}

export function autonomyRows(mailbox: Mailbox, threshold: number): AutonomyRow[] {
  return categories.filter((c) => c !== 'other').map((c) => autonomyRow(mailbox, c, threshold));
}

export function setAutonomy(
  mailbox: Mailbox,
  threshold: number,
  name: string,
  input: { enabled: boolean; reviewer: string },
): AutonomyRow {
  const category = categories.find((c) => c === name && c !== 'other');
  if (!category) throw new CategoryNotFound(`No autonomy row for ${name}.`);
  return mailbox.transaction(() => {
    const row = autonomyRow(mailbox, category, threshold);
    if (row.locked_reason) throw new AutonomyLocked(row.locked_reason);
    if (input.enabled && !row.eligible) {
      throw new NotEligible(
        `Needs ${String(threshold)} approvals in a row; the streak is ${String(row.streak)}.`,
      );
    }
    mailbox.setAutonomy(category, { streak: row.streak, enabled: input.enabled });
    mailbox.addAudit(null, {
      at: new Date().toISOString(),
      actor: input.reviewer,
      event: input.enabled ? 'autonomy_enabled' : 'autonomy_disabled',
      detail: category,
    });
    return { ...row, enabled: input.enabled };
  });
}
