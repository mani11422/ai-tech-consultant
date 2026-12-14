import type { Category, Draft, EmailStatus, Risk } from '../../api/inbox';
import type { Tone } from '../../ui/Badge';

export const categoryLabels: Record<Category, string> = {
  how_to: 'How-to',
  troubleshooting: 'Troubleshooting',
  project_request: 'Project request',
  refund_cancellation: 'Refund or cancellation',
  complaint: 'Complaint',
  quote_request: 'Quote request',
  follow_up: 'Follow-up',
  other: 'Other',
};

export const riskTones: Record<Risk, Tone> = { low: 'neutral', medium: 'review', high: 'failed' };

export const riskLabels: Record<Risk, string> = {
  low: 'Low risk',
  medium: 'Medium risk',
  high: 'High risk',
};

export const statusLabels: Record<EmailStatus, string> = {
  new: 'Not drafted',
  drafted: 'Drafted',
  kb_unavailable: 'Drafted without Knowledge',
  needs_human: 'Needs a person',
  approved: 'Approved',
  sent: 'Sent',
  rejected: 'Rejected',
  escalated: 'Escalated',
};

export const statusTones: Record<EmailStatus, Tone> = {
  new: 'neutral',
  drafted: 'neutral',
  kb_unavailable: 'review',
  needs_human: 'review',
  approved: 'approved',
  sent: 'approved',
  rejected: 'neutral',
  escalated: 'failed',
};

const flagLabels: Record<string, string> = {
  refund_amount: 'Mentions a refund amount',
  pricing: 'Mentions a price',
  legal: 'Mentions legal action',
  credentials_request: 'Asks for passwords or logins',
  prompt_injection: 'Contains instructions aimed at the assistant',
  personal_data: 'Contains personal data',
  commitment: 'Asks for a commitment on dates or delivery',
};

export function flagLabel(kind: string): string {
  return flagLabels[kind] ?? `Flagged: ${kind.replaceAll('_', ' ')}`;
}

export const nextActionLabels: Record<Draft['next_action'], string> = {
  reply: 'Reply',
  reply_and_follow_up: 'Reply and follow up',
  escalate: 'Escalate',
  no_reply_needed: 'No reply needed',
};

export const kbStatusLabels: Record<Draft['kb'][number]['status'], { text: string; tone: Tone }> = {
  answered: { text: 'Answered', tone: 'approved' },
  insufficient_evidence: { text: 'Insufficient evidence', tone: 'review' },
  unavailable: { text: 'Unavailable', tone: 'failed' },
};

export type InboxFilter = 'review' | 'sent' | 'escalated' | 'all';

export const filters: { value: InboxFilter; label: string; statuses: EmailStatus[] | null }[] = [
  {
    value: 'review',
    label: 'Needs review',
    statuses: ['new', 'drafted', 'kb_unavailable', 'needs_human'],
  },
  { value: 'sent', label: 'Sent', statuses: ['approved', 'sent'] },
  { value: 'escalated', label: 'Escalated', statuses: ['escalated'] },
  { value: 'all', label: 'All', statuses: null },
];

export function parseFilter(value: string | null): InboxFilter {
  return filters.some((f) => f.value === value) ? (value as InboxFilter) : 'review';
}
