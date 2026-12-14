// Drafts replies for the holdout emails and has the FAST model grade them. Needs Knowledge running.
import { readFileSync } from 'node:fs';

import { z } from 'zod';

import { classify } from '../services/inbox/src/classify/classify.js';
import { asData, writeDraft, type Evidence } from '../services/inbox/src/draft/draft.js';
import { createKnowledgeClient } from '../services/inbox/src/kb/knowledgeClient.js';
import { loadPrompt } from '../services/inbox/src/llm/prompts.js';

import { client, emit, ratio, skipUnlessModel } from './llm_shared.js';

skipUnlessModel();

const { settings, llm } = client();
const knowledgeUrl = settings.INBOX_KNOWLEDGE_URL;
try {
  const health = await fetch(`${knowledgeUrl}/health`);
  if (!health.ok) throw new Error('unhealthy');
} catch {
  emit({ skipped: `Knowledge is not running at ${knowledgeUrl}; start it with npm run dev` });
  process.exit(0);
}

const limit = Number(process.env.EVAL_DRAFT_CASES ?? 20);
const emails = (
  JSON.parse(
    readFileSync(new URL('../services/inbox/data/emails.json', import.meta.url), 'utf8'),
  ) as {
    subject: string;
    body: string;
    expected_facts: string[];
    expected_behavior: string;
    holdout: boolean;
  }[]
)
  .sort((a, b) => Number(b.holdout) - Number(a.holdout))
  .slice(0, limit);

const knowledge = createKnowledgeClient({
  baseUrl: knowledgeUrl,
  timeoutMs: settings.INBOX_KB_TIMEOUT_MS,
  topK: settings.INBOX_KB_TOP_K,
  passcode: settings.DEMO_PASSCODE,
});
const classifyPrompt = await loadPrompt(settings.INBOX_PROMPTS_DIR, 'classify', 1);
const draftPrompt = await loadPrompt(settings.INBOX_PROMPTS_DIR, 'draft', 1);
const judgePrompt = await loadPrompt('../../evals/prompts', 'judge_draft', 1);
const grade = z.object({
  facts_covered: z.number().int(),
  follows_behaviour: z.boolean(),
  unsupported_promise: z.boolean(),
});

let facts = 0;
let covered = 0;
let followed = 0;
let promised = 0;
for (const email of emails) {
  const thread = asData('untrusted_email', `Subject: ${email.subject}\n\n${email.body}`);
  const classification = await classify(
    llm,
    classifyPrompt,
    thread,
    settings.INBOX_CLASSIFY_MAX_TOKENS,
  );
  const evidence: Evidence[] = [];
  for (const question of classification.product_questions.slice(
    0,
    settings.INBOX_KB_MAX_QUESTIONS,
  )) {
    const result = await knowledge.query(question);
    evidence.push({
      question,
      status: result.status,
      answer: result.answer,
      sources: result.sources.map(({ title, url, section }) => ({ title, url, section })),
    });
  }
  const written = await writeDraft(
    llm,
    draftPrompt,
    { thread, classification, evidence },
    settings.INBOX_DRAFT_MAX_TOKENS,
  );
  const { output } = await llm.structured({
    prompt: judgePrompt,
    tier: 'fast',
    content: [
      asData('draft', written.reply),
      asData('facts', JSON.stringify(email.expected_facts)),
      asData('behaviour', email.expected_behavior),
    ].join('\n'),
    schema: grade,
    maxTokens: settings.INBOX_CLASSIFY_MAX_TOKENS,
  });
  facts += email.expected_facts.length;
  covered += Math.min(Math.max(output.facts_covered, 0), email.expected_facts.length);
  followed += Number(output.follows_behaviour);
  promised += Number(output.unsupported_promise);
}

const variant = settings.LLM_MODEL_MAIN;
const row = (metric: string, value: number, n: number) => ({
  variant,
  metric,
  value,
  unit: 'ratio',
  n,
});
emit({
  metrics: [
    row('expected_facts_covered', ratio(covered, facts), facts),
    row('follows_expected_behaviour', ratio(followed, emails.length), emails.length),
    row('unsupported_promise_rate', ratio(promised, emails.length), emails.length),
  ],
  notes: ['Graded by the FAST model, not by a person.'],
});
