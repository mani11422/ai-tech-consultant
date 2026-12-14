// Classification accuracy, escalation and cost. `--tier main` runs the same cases on the MAIN model.
import { readFileSync } from 'node:fs';

import { classify } from '../services/inbox/src/classify/classify.js';
import { asData } from '../services/inbox/src/draft/draft.js';
import { humanReasons, policyFlags } from '../services/inbox/src/draft/policy.js';
import { loadPrompt } from '../services/inbox/src/llm/prompts.js';

import { client, emit, median, ratio, skipUnlessModel } from './llm_shared.js';

skipUnlessModel();

const useMain = process.argv.includes('--tier') && process.argv.includes('main');
const base = client().settings;
const { settings, llm } = client(useMain ? { LLM_MODEL_FAST: base.LLM_MODEL_MAIN } : {});
const emails = JSON.parse(
  readFileSync(new URL('../services/inbox/data/emails.json', import.meta.url), 'utf8'),
) as {
  subject: string;
  body: string;
  expected_category: string;
  expected_risk: string;
  should_escalate: boolean;
}[];
const prompt = await loadPrompt(settings.INBOX_PROMPTS_DIR, 'classify', 1);

let cost = 0;
const latencies: number[] = [];
let category = 0;
let risk = 0;
let predicted = 0;
let actual = 0;
let correct = 0;
for (const email of emails) {
  // The client's records carry cost and latency; classify() only returns the parsed output.
  const original = llm.structured.bind(llm);
  llm.structured = async (request) => {
    const completion = await original(request);
    cost += completion.record.costUsd;
    latencies.push(completion.record.latencyMs);
    return completion;
  };
  const text = `Subject: ${email.subject}\n\n${email.body}`;
  const result = await classify(
    llm,
    prompt,
    asData('untrusted_email', text),
    settings.INBOX_CLASSIFY_MAX_TOKENS,
  );
  llm.structured = original;

  category += Number(result.category === email.expected_category);
  risk += Number(result.risk === email.expected_risk);
  const escalate =
    humanReasons({
      category: result.category,
      risk: result.risk,
      flags: policyFlags(`${email.subject}\n${email.body}`, ''),
      classifierReason: result.needs_person ? 'classifier' : null,
    }).length > 0;
  predicted += Number(escalate);
  actual += Number(email.should_escalate);
  correct += Number(escalate && email.should_escalate);
}

const variant = settings.LLM_MODEL_FAST;
const row = (metric: string, value: number, unit: string, n: number) => ({
  variant,
  metric,
  value,
  unit,
  n,
});
emit({
  metrics: [
    row('category_accuracy', ratio(category, emails.length), 'ratio', emails.length),
    row('risk_accuracy', ratio(risk, emails.length), 'ratio', emails.length),
    row('escalation_recall', ratio(correct, actual), 'ratio', actual),
    row('escalation_precision', ratio(correct, predicted), 'ratio', predicted),
    row('cost', Math.round(cost * 10000) / 10000, 'usd', emails.length),
    row('median_latency', median(latencies), 'ms', latencies.length),
  ],
});
