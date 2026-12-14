import { z } from 'zod';

// Shapes from docs/api/inbox.md. Change the contract there first.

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

export const category = z.enum(categories);
export const risk = z.enum(['low', 'medium', 'high']);
export const nextAction = z.enum(['reply', 'reply_and_follow_up', 'escalate', 'no_reply_needed']);
export const reviewAction = z.enum(['approve', 'edit', 'reject', 'escalate']);

export type Category = z.infer<typeof category>;
export type Risk = z.infer<typeof risk>;
export type NextAction = z.infer<typeof nextAction>;
export type ReviewAction = z.infer<typeof reviewAction>;
export type EmailStatus =
  | 'new'
  | 'drafted'
  | 'kb_unavailable'
  | 'needs_human'
  | 'approved'
  | 'sent'
  | 'rejected'
  | 'escalated';

export const reviewableStatuses: readonly EmailStatus[] = [
  'new',
  'drafted',
  'kb_unavailable',
  'needs_human',
];

export interface Email {
  id: string;
  thread_id: string;
  from_name: string;
  from_email: string;
  subject: string;
  body: string;
  received_at: string;
  category: Category | null;
  risk: Risk | null;
  status: EmailStatus;
}

export interface KbSource {
  title: string;
  url: string;
  section: string;
}

export interface KbEvidence {
  question: string;
  status: 'answered' | 'insufficient_evidence' | 'unavailable';
  sources: KbSource[];
}

export interface PolicyFlag {
  kind: string;
  excerpt: string;
}

export interface Draft {
  id: string;
  status: 'drafted' | 'kb_unavailable' | 'needs_human';
  reply: string;
  category: Category;
  risk: Risk;
  summary: string;
  requires_human: boolean;
  requires_human_reasons: string[];
  policy_flags: PolicyFlag[];
  kb: KbEvidence[];
  cited_urls: string[];
  next_action: NextAction;
  follow_up_date: string | null;
  model: string;
  prompt_version: string;
  latency_ms: number;
  created_at: string;
}

export interface Review {
  action: ReviewAction;
  final_text: string | null;
  reason: string | null;
  reviewer: string;
  at: string;
}

export interface AuditEntry {
  at: string;
  actor: string;
  event: string;
  detail: string | null;
}
