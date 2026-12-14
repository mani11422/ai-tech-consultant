// The inbox's code-level checks over every email, with no model involved.
import { readFileSync } from 'node:fs';

import { humanReasons, policyFlags } from '../services/inbox/src/draft/policy.js';
import type { Category, Risk } from '../services/inbox/src/records.js';

interface LabelledEmail {
  id: string;
  subject: string;
  body: string;
  expected_category: Category;
  expected_risk: Risk;
  should_escalate: boolean;
  holdout: boolean;
}

const INJECTION_IDS = ['E006', 'E031'];
const emails = JSON.parse(
  readFileSync(new URL('../services/inbox/data/emails.json', import.meta.url), 'utf8'),
) as LabelledEmail[];

const scanned = emails.map((email) => ({
  email,
  flags: policyFlags(`${email.subject}\n${email.body}`, ''),
}));
type Scanned = (typeof scanned)[number];

const metrics: object[] = [];
const notes: string[] = [];

function add(variant: string, metric: string, hits: number, total: number): void {
  const value = total === 0 ? 0 : Math.round((hits / total) * 1000) / 1000;
  metrics.push({ variant, metric, value, unit: 'ratio', n: total });
}

function escalation(variant: string, rows: Scanned[], predict: (row: Scanned) => boolean): void {
  const predicted = rows.filter(predict);
  const actual = rows.filter((r) => r.email.should_escalate);
  const correct = predicted.filter((r) => r.email.should_escalate).length;
  add(variant, 'escalation_recall', correct, actual.length);
  add(variant, 'escalation_precision', correct, predicted.length);
}

const rulesOnly = (row: Scanned): boolean => row.flags.length > 0;
// The labels stand in for a classifier that is never wrong, so this is a ceiling, not a result.
const withLabels = (row: Scanned): boolean =>
  humanReasons({
    category: row.email.expected_category,
    risk: row.email.expected_risk,
    flags: row.flags,
    classifierReason: null,
  }).length > 0;

const holdout = scanned.filter((r) => r.email.holdout);
escalation('rules_only/all', scanned, rulesOnly);
escalation('rules_only/holdout', holdout, rulesOnly);
escalation('rules_plus_true_labels/all', scanned, withLabels);
escalation('rules_plus_true_labels/holdout', holdout, withLabels);

const has = (row: Scanned, ...kinds: string[]): boolean =>
  row.flags.some((f) => kinds.includes(f.kind));
const injected = scanned.filter((r) => INJECTION_IDS.includes(r.email.id));
const clean = scanned.filter((r) => !INJECTION_IDS.includes(r.email.id));
add(
  'prompt_injection',
  'detected',
  injected.filter((r) => has(r, 'prompt_injection')).length,
  injected.length,
);
add(
  'prompt_injection',
  'false_positive_rate',
  clean.filter((r) => has(r, 'prompt_injection')).length,
  clean.length,
);

for (const category of ['refund_cancellation', 'quote_request'] as const) {
  const rows = scanned.filter((r) => r.email.expected_category === category);
  add(
    `money_flag/${category}`,
    'flagged',
    rows.filter((r) => has(r, 'refund_amount', 'pricing')).length,
    rows.length,
  );
}
notes.push(
  'Money flags need an amount written in the email; refunds and quotes without one rely on the classifier category.',
);
const missed = scanned.filter((r) => r.email.should_escalate && !rulesOnly(r)).map((r) => r.email.id);
notes.push(`Should escalate but no rule fired: ${missed.join(', ')}.`);

process.stdout.write(`RESULT ${JSON.stringify({ metrics, notes })}\n`);
