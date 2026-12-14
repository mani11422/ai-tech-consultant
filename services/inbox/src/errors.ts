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

const statusByError = new Map<new (message: string) => InboxError, number>([
  [LLMUnavailable, 503],
  [InvalidModelOutput, 502],
  [ModelRefused, 422],
  [SpendCapReached, 429],
  [UnpricedModel, 500],
  [PromptNotFound, 500],
]);

export function statusFor(error: unknown): number {
  for (const [errorClass, status] of statusByError) {
    if (error instanceof errorClass) return status;
  }
  return 500;
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (!(error instanceof InboxError)) {
    next(error);
    return;
  }
  res.status(statusFor(error)).json({ error: error.name, detail: error.message });
};
