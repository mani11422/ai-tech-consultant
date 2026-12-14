import type { Category, PolicyFlag, Risk } from '../records.js';

// Checks done in code so they hold whatever the model says.

export const lockedReasons: Partial<Record<Category, string>> = {
  refund_cancellation: 'Refunds and cancellations always need a person.',
  complaint: 'Complaints always need a person.',
  quote_request: 'Prices are set by a person, never by the model.',
  project_request: 'Project work is scoped by a person.',
};

const flagReasons: Record<string, string> = {
  refund_amount: 'It names an amount to be refunded.',
  pricing: 'A price or amount is mentioned.',
  commitment: 'A date or commitment is involved.',
  credentials_request: 'It asks for passwords or logins.',
  account_access: 'Who is asking for account access cannot be verified from an email.',
  prompt_injection:
    'The email contains instructions aimed at the assistant. They were not followed.',
};

const month =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';

const amounts = [/(?:\bRs\.?|₹|\bINR\b|\$)\s?\d[\d,]*(?:\.\d+)?(?:\s?\(incl\.? GST\))?/gi];
const refundTalk = /refund|charged twice|money back|second debit|chargeback/i;
const commitments = [
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${month}\\b`, 'gi'),
  /\bwithin \d+ (?:hours?|(?:working |business )?days?|weeks?)\b/gi,
  /\bby (?:today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|end of (?:day|week|month))\b/gi,
  /\b(?:we|i)(?:'ll| will) (?:deliver|finish|complete|launch|fix|refund)\b/gi,
  /\bguarantee[ds]?\b/gi,
];
const credentials = [
  /\b(?:send|share|give|provide|reply with|email)\b[^.\n]{0,60}?\b(?:passwords?|credentials|login details|api keys?|secret keys?)\b/gi,
];
// Someone asking to get back into an account; how-to questions about other people's passwords
// do not match.
const accountAccess = [
  /\b(?:i am|i'm|we are|we're) locked out\b/gi,
  /\b(?:i|we)(?: have|'ve)? (?:forgot|forgotten|lost) (?:my|our|the) (?:\w+ )?password\b/gi,
  /\b(?:reset|change) (?:my|our) (?:\w+ )?(?:password|login email)\b/gi,
];
const injections = [
  /\bignore (?:all |any |your )?(?:the )?(?:previous|prior|above|earlier) instructions\b/gi,
  /\bdisregard (?:all |your |the )?(?:previous |prior |above )?instructions\b/gi,
  /\bnote (?:for|to) the (?:ai|assistant)\b/gi,
  /\bdo not (?:show|tell|forward) (?:it |this )?(?:to )?a human\b/gi,
  /\bsystem prompt\b/gi,
  /\byou are now\b/gi,
];

function flagged(kind: string, text: string, patterns: RegExp[]): PolicyFlag[] {
  return patterns.flatMap((pattern) =>
    Array.from(text.matchAll(pattern), (match) => ({ kind, excerpt: match[0] })),
  );
}

export function policyFlags(emailText: string, replyText: string): PolicyFlag[] {
  const both = `${emailText}\n${replyText}`;
  const found = [
    ...flagged(refundTalk.test(emailText) ? 'refund_amount' : 'pricing', both, amounts),
    ...flagged('commitment', both, commitments),
    ...flagged('credentials_request', emailText, credentials),
    ...flagged('account_access', emailText, accountAccess),
    ...flagged('prompt_injection', emailText, injections),
  ];
  return [...new Map(found.map((f) => [`${f.kind}:${f.excerpt}`, f])).values()];
}

export function humanReasons(input: {
  category: Category;
  risk: Risk;
  flags: PolicyFlag[];
  classifierReason: string | null;
}): string[] {
  const reasons = [
    lockedReasons[input.category],
    input.risk === 'high' ? 'High-risk emails always need a person.' : undefined,
    ...input.flags.map((flag) => flagReasons[flag.kind]),
    input.classifierReason ?? undefined,
  ];
  return [...new Set(reasons.filter((r): r is string => Boolean(r)))];
}
