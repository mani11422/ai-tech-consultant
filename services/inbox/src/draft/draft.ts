import { z } from 'zod';

import type { Classification } from '../classify/classify.js';
import type { LLMClient } from '../llm/client.js';
import type { Prompt } from '../llm/prompts.js';
import { nextAction, type KbEvidence } from '../records.js';

const written = z.object({
  reply: z.string(),
  cited_urls: z.array(z.string()),
  next_action: nextAction,
  follow_up_date: z.string().nullable(),
});

export type WrittenDraft = z.infer<typeof written> & { model: string };

export interface Evidence extends KbEvidence {
  answer: string;
}

export function asData(tag: string, text: string): string {
  // Stops the text from closing its own wrapper and posing as instructions.
  return `<${tag}>\n${text.replaceAll(`</${tag}`, `<\\/${tag}`)}\n</${tag}>`;
}

export async function writeDraft(
  llm: LLMClient,
  prompt: Prompt,
  input: { thread: string; classification: Classification; evidence: Evidence[] },
  maxTokens: number,
): Promise<WrittenDraft> {
  const { classification, evidence } = input;
  const knowledge = evidence
    .map((e) =>
      [
        `question: ${e.question}`,
        `status: ${e.status}`,
        `answer: ${e.answer}`,
        ...e.sources.map((s) => `source: ${s.url} (${s.title}, ${s.section})`),
      ].join('\n'),
    )
    .join('\n\n');
  const content = [
    `category: ${classification.category}`,
    `risk: ${classification.risk}`,
    input.thread,
    asData('knowledge', knowledge || 'No product questions were asked.'),
  ].join('\n\n');

  const { output, record } = await llm.structured({
    prompt,
    tier: 'main',
    content,
    schema: written,
    maxTokens,
  });
  return { ...output, model: record.model };
}
