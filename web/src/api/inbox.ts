import { z } from 'zod';

import { requestJson, type Endpoint } from './http';

// Mirrors docs/api/inbox.md. Change the contract there first.

export const categories = [
  'how_to',
  'troubleshooting',
  'project_request',
  'refund_cancellation',
  'complaint',
  'quote_request',
  'follow_up',
  'other',
] as const;

export const emailStatuses = [
  'new',
  'drafted',
  'kb_unavailable',
  'needs_human',
  'approved',
  'sent',
  'rejected',
  'escalated',
] as const;

const category = z.enum(categories);
const risk = z.enum(['low', 'medium', 'high']);
const emailStatus = z.enum(emailStatuses);

const emailSummarySchema = z.object({
  id: z.string(),
  thread_id: z.string(),
  from_name: z.string(),
  from_email: z.string(),
  subject: z.string(),
  received_at: z.string(),
  preview: z.string(),
  category: category.nullable(),
  risk: risk.nullable(),
  status: emailStatus,
});

const emailSchema = emailSummarySchema.extend({ body: z.string() });

const draftSchema = z.object({
  id: z.string(),
  status: z.enum(['drafted', 'kb_unavailable', 'needs_human']),
  reply: z.string(),
  category,
  risk,
  summary: z.string(),
  requires_human: z.boolean(),
  requires_human_reasons: z.array(z.string()),
  // Kinds are open-ended so a new flag on the server never breaks the review screen.
  policy_flags: z.array(z.object({ kind: z.string(), excerpt: z.string() })),
  kb: z.array(
    z.object({
      question: z.string(),
      status: z.enum(['answered', 'insufficient_evidence', 'unavailable']),
      sources: z.array(z.object({ title: z.string(), url: z.string(), section: z.string() })),
    }),
  ),
  cited_urls: z.array(z.string()),
  next_action: z.enum(['reply', 'reply_and_follow_up', 'escalate', 'no_reply_needed']),
  follow_up_date: z.string().nullable(),
  model: z.string(),
  prompt_version: z.string(),
  latency_ms: z.number(),
  created_at: z.string(),
});

const reviewAction = z.enum(['approve', 'edit', 'reject', 'escalate']);

const reviewSchema = z.object({
  action: reviewAction,
  final_text: z.string().nullable(),
  reason: z.string().nullable(),
  reviewer: z.string(),
  at: z.string(),
});

const emailDetailSchema = z.object({
  email: emailSchema,
  thread: z.array(emailSchema),
  draft: draftSchema.nullable(),
  review: reviewSchema.nullable(),
});

const reviewResultSchema = z.object({
  status: emailStatus,
  sent: z.object({ outbox_id: z.string() }).nullable(),
  autonomy: z.object({ category, streak: z.number(), threshold: z.number() }),
});

const autonomyRowSchema = z.object({
  category,
  streak: z.number(),
  threshold: z.number(),
  eligible: z.boolean(),
  enabled: z.boolean(),
  locked: z.boolean(),
  locked_reason: z.string().nullable(),
});

const auditEntrySchema = z.object({
  at: z.string(),
  actor: z.string(),
  event: z.string(),
  detail: z.string().nullable(),
});

export type Category = z.infer<typeof category>;
export type Risk = z.infer<typeof risk>;
export type EmailStatus = z.infer<typeof emailStatus>;
export type EmailSummary = z.infer<typeof emailSummarySchema>;
export type Email = z.infer<typeof emailSchema>;
export type Draft = z.infer<typeof draftSchema>;
export type KbEvidence = Draft['kb'][number];
export type PolicyFlag = Draft['policy_flags'][number];
export type Review = z.infer<typeof reviewSchema>;
export type ReviewAction = z.infer<typeof reviewAction>;
export type EmailDetail = z.infer<typeof emailDetailSchema>;
export type ReviewResult = z.infer<typeof reviewResultSchema>;
export type AutonomyRow = z.infer<typeof autonomyRowSchema>;
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export interface ReviewInput {
  action: ReviewAction;
  final_text?: string;
  reason?: string;
  reviewer: string;
}

export interface InboxClient {
  listEmails(statuses?: readonly EmailStatus[], signal?: AbortSignal): Promise<EmailSummary[]>;
  getEmail(id: string, signal?: AbortSignal): Promise<EmailDetail>;
  processEmail(id: string): Promise<Draft>;
  reviewDraft(draftId: string, input: ReviewInput): Promise<ReviewResult>;
  listAutonomy(signal?: AbortSignal): Promise<AutonomyRow[]>;
  setAutonomy(
    category: Category,
    input: { enabled: boolean; reviewer: string },
  ): Promise<AutonomyRow>;
  getAudit(id: string, signal?: AbortSignal): Promise<AuditEntry[]>;
}

const segment = encodeURIComponent;

export function createInboxClient(endpoint: Endpoint): InboxClient {
  return {
    listEmails: (statuses, signal) =>
      requestJson(endpoint, {
        method: 'GET',
        path: statuses?.length ? `/v1/emails?status=${statuses.join(',')}` : '/v1/emails',
        schema: z.array(emailSummarySchema),
        signal,
      }),
    getEmail: (id, signal) =>
      requestJson(endpoint, {
        method: 'GET',
        path: `/v1/emails/${segment(id)}`,
        schema: emailDetailSchema,
        signal,
      }),
    processEmail: (id) =>
      requestJson(endpoint, {
        method: 'POST',
        path: `/v1/emails/${segment(id)}/process`,
        schema: draftSchema,
      }),
    reviewDraft: (draftId, input) =>
      requestJson(endpoint, {
        method: 'POST',
        path: `/v1/drafts/${segment(draftId)}/review`,
        body: input,
        schema: reviewResultSchema,
      }),
    listAutonomy: (signal) =>
      requestJson(endpoint, {
        method: 'GET',
        path: '/v1/autonomy',
        schema: z.array(autonomyRowSchema),
        signal,
      }),
    setAutonomy: (category, input) =>
      requestJson(endpoint, {
        method: 'POST',
        path: `/v1/autonomy/${segment(category)}`,
        body: input,
        schema: autonomyRowSchema,
      }),
    getAudit: (id, signal) =>
      requestJson(endpoint, {
        method: 'GET',
        path: `/v1/emails/${segment(id)}/audit`,
        schema: z.array(auditEntrySchema),
        signal,
      }),
  };
}
