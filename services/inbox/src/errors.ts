import type { ErrorRequestHandler } from 'express';

export class InboxError extends Error {
  override name = this.constructor.name;
}

export class LLMUnavailable extends InboxError {}
export class InvalidModelOutput extends InboxError {}
export class ModelRefused extends InboxError {}
export class SpendCapReached extends InboxError {}
export class UnpricedModel extends InboxError {}
export class PromptNotFound extends InboxError {}
export class KnowledgeUnavailable extends InboxError {}
export class PasscodeRequired extends InboxError {}
export class ValidationError extends InboxError {}
export class EmailNotFound extends InboxError {}
export class DraftNotFound extends InboxError {}
export class CategoryNotFound extends InboxError {}
export class AlreadyReviewed extends InboxError {}
export class StaleDraft extends InboxError {}
export class AutonomyLocked extends InboxError {}
export class NotEligible extends InboxError {}

const statusByError = new Map<new (message: string) => InboxError, number>([
  [LLMUnavailable, 503],
  [InvalidModelOutput, 502],
  [ModelRefused, 422],
  [SpendCapReached, 429],
  [UnpricedModel, 500],
  [PromptNotFound, 500],
  [KnowledgeUnavailable, 503],
  [PasscodeRequired, 401],
  [ValidationError, 422],
  [EmailNotFound, 404],
  [DraftNotFound, 404],
  [CategoryNotFound, 404],
  [AlreadyReviewed, 409],
  [StaleDraft, 409],
  [AutonomyLocked, 409],
  [NotEligible, 409],
]);

export function statusFor(error: unknown): number {
  for (const [errorClass, status] of statusByError) {
    if (error instanceof errorClass) return status;
  }
  return 500;
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  // express.json rejects a malformed body before any route runs.
  if (error instanceof SyntaxError && 'body' in error) {
    res.status(422).json({ error: 'ValidationError', detail: 'The body is not valid JSON.' });
    return;
  }
  if (!(error instanceof InboxError)) {
    next(error);
    return;
  }
  res.status(statusFor(error)).json({ error: error.name, detail: error.message });
};
