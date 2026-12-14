import { randomUUID } from 'node:crypto';

import type { Logger } from 'pino';

import { classify, type Classification } from './classify/classify.js';
import { asData, writeDraft, type Evidence, type WrittenDraft } from './draft/draft.js';
import { humanReasons, lockedReasons, policyFlags } from './draft/policy.js';
import { AlreadyReviewed, EmailNotFound, KnowledgeUnavailable } from './errors.js';
import type { KnowledgeClient } from './kb/knowledgeClient.js';
import type { LLMClient } from './llm/client.js';
import { promptRef, type Prompt } from './llm/prompts.js';
import { reviewableStatuses, type Draft, type Email } from './records.js';
import type { Settings } from './settings.js';
import type { Mailbox } from './store/mailbox.js';

export interface Pipeline {
  settings: Settings;
  mailbox: Mailbox;
  llm: LLMClient;
  knowledge: KnowledgeClient;
  prompts: { classify: Prompt; draft: Prompt };
  logger: Logger;
}

interface Lookup {
  evidence: Evidence[];
  unavailable: boolean;
}

export function threadBefore(mailbox: Mailbox, email: Email): Email[] {
  const at = Date.parse(email.received_at);
  return mailbox
    .emails()
    .filter((e) => e.thread_id === email.thread_id && Date.parse(e.received_at) < at)
    .reverse();
}

function reviewableEmail(mailbox: Mailbox, id: string): Email {
  const email = mailbox.email(id);
  if (!email) throw new EmailNotFound(`No email ${id}.`);
  if (!reviewableStatuses.includes(email.status)) {
    throw new AlreadyReviewed('This email is no longer awaiting review.');
  }
  return email;
}

function renderThread(earlier: Email[], email: Email, maxChars: number): string {
  const render = (e: Email) =>
    `From: ${e.from_name}\nDate: ${e.received_at}\nSubject: ${e.subject}\n\n${e.body.slice(0, maxChars)}`;
  const current = asData('untrusted_email', render(email));
  if (earlier.length === 0) return current;
  return `${asData('untrusted_thread', earlier.map(render).join('\n\n---\n\n'))}\n\n${current}`;
}

async function askKnowledge({ knowledge, logger }: Pipeline, questions: string[]): Promise<Lookup> {
  try {
    const evidence = await Promise.all(
      questions.map(async (question): Promise<Evidence> => {
        const result = await knowledge.query(question);
        const sources = result.sources.map(({ title, url, section }) => ({ title, url, section }));
        return { question, status: result.status, answer: result.answer, sources };
      }),
    );
    return { evidence, unavailable: false };
  } catch (error) {
    if (!(error instanceof KnowledgeUnavailable)) throw error;
    logger.warn({ error: error.message }, 'knowledge_unavailable');
    const evidence = questions.map((question): Evidence => ({
      question,
      status: 'unavailable',
      answer: '',
      sources: [],
    }));
    return { evidence, unavailable: true };
  }
}

function assemble(
  pipeline: Pipeline,
  email: Email,
  classification: Classification,
  kb: Lookup,
  written: WrittenDraft,
  startedAt: number,
): Draft {
  const sourceUrls = new Set(kb.evidence.flatMap((e) => e.sources.map((s) => s.url)));
  const linked = written.reply.match(/https?:\/\/[^\s)>\]"']+/g) ?? [];
  const flags = policyFlags(`${email.subject}\n${email.body}`, written.reply);
  const risk = flags.some((f) => f.kind === 'prompt_injection') ? 'high' : classification.risk;

  const reasons = humanReasons({
    category: classification.category,
    risk,
    flags,
    classifierReason: classification.needs_person
      ? classification.needs_person_reason || 'The classifier marked this for a person.'
      : null,
  });
  if (linked.some((url) => !sourceUrls.has(url.replace(/[.,;:]+$/, '')))) {
    reasons.push('The draft links to a page Knowledge did not return.');
  }
  if (kb.evidence.some((e) => e.status === 'insufficient_evidence')) {
    reasons.push('Knowledge had no evidence for a product question.');
  }

  const requiresHuman = reasons.length > 0;
  const followUp = written.follow_up_date;
  return {
    id: `dr_${email.id.toLowerCase()}_${randomUUID().slice(0, 8)}`,
    status: kb.unavailable ? 'kb_unavailable' : requiresHuman ? 'needs_human' : 'drafted',
    reply: written.reply,
    category: classification.category,
    risk,
    summary: classification.summary,
    requires_human: requiresHuman,
    requires_human_reasons: reasons,
    policy_flags: flags,
    kb: kb.evidence.map(({ question, status, sources }) => ({ question, status, sources })),
    cited_urls: [...new Set(written.cited_urls.filter((url) => sourceUrls.has(url)))],
    next_action: written.next_action,
    follow_up_date: followUp && /^\d{4}-\d{2}-\d{2}$/.test(followUp) ? followUp : null,
    model: written.model,
    prompt_version: promptRef(pipeline.prompts.draft),
    latency_ms: Math.round(performance.now() - startedAt),
    created_at: new Date().toISOString(),
  };
}

function processedDetail(draft: Draft): string {
  const answered = draft.kb.filter((k) => k.status === 'answered').length;
  const asked =
    draft.kb.length === 0
      ? 'no Knowledge questions'
      : `${String(draft.kb.length)} Knowledge questions, ${String(answered)} answered`;
  return `Classified ${draft.category}, risk ${draft.risk}; ${asked}.`;
}

function save({ mailbox }: Pipeline, emailId: string, draft: Draft): void {
  mailbox.transaction(() => {
    // The model calls take seconds; someone may have reviewed the email meanwhile.
    const email = reviewableEmail(mailbox, emailId);
    const at = draft.created_at;
    const log = (actor: string, event: string, detail: string) => {
      mailbox.addAudit(emailId, { at, actor, event, detail });
    };
    mailbox.addDraft(emailId, draft);
    mailbox.setClassification(emailId, draft.category, draft.risk);
    log('model', 'processed', processedDetail(draft));
    if (draft.status === 'kb_unavailable') {
      log('system', 'kb_unavailable', 'Knowledge did not answer; no product answers were used.');
    }

    const autoSend =
      draft.status === 'drafted' &&
      !lockedReasons[draft.category] &&
      mailbox.autonomy(draft.category).enabled;
    if (!autoSend) {
      mailbox.setStatus(emailId, draft.status);
      return;
    }
    const outboxId = mailbox.send(draft.id, email.from_email, `Re: ${email.subject}`, draft.reply);
    mailbox.setReview(emailId, {
      action: 'approve',
      final_text: draft.reply,
      reason: null,
      reviewer: 'autonomy',
      at,
    });
    mailbox.setStatus(emailId, 'sent');
    log('autonomy', 'sent', `Outbox ${outboxId}.`);
  });
}

export async function processEmail(pipeline: Pipeline, id: string): Promise<Draft> {
  const { settings, mailbox, llm, prompts, logger } = pipeline;
  const startedAt = performance.now();
  const email = reviewableEmail(mailbox, id);
  const thread = renderThread(threadBefore(mailbox, email), email, settings.INBOX_EMAIL_MAX_CHARS);

  const classification = await classify(
    llm,
    prompts.classify,
    thread,
    settings.INBOX_CLASSIFY_MAX_TOKENS,
  );
  const questions = classification.product_questions.slice(0, settings.INBOX_KB_MAX_QUESTIONS);
  const kb = await askKnowledge(pipeline, questions);
  const written = await writeDraft(
    llm,
    prompts.draft,
    { thread, classification, evidence: kb.evidence },
    settings.INBOX_DRAFT_MAX_TOKENS,
  );

  const draft = assemble(pipeline, email, classification, kb, written, startedAt);
  save(pipeline, id, draft);
  logger.info({ emailId: id, draftId: draft.id, status: draft.status }, 'email_processed');
  return draft;
}
