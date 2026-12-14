import { z } from 'zod';

import type { LLMClient } from '../llm/client.js';
import type { Prompt } from '../llm/prompts.js';
import { category, risk } from '../records.js';

// Strict tools reject array length limits, so the question cap is applied by the caller.
const classification = z.object({
  category,
  risk,
  summary: z.string(),
  product_questions: z.array(z.string()),
  needs_person: z.boolean(),
  needs_person_reason: z.string(),
});

export type Classification = z.infer<typeof classification>;

export async function classify(
  llm: LLMClient,
  prompt: Prompt,
  thread: string,
  maxTokens: number,
): Promise<Classification> {
  const { output } = await llm.structured({
    prompt,
    tier: 'fast',
    content: thread,
    schema: classification,
    maxTokens,
  });
  return output;
}
