import { z } from 'zod';

import { KnowledgeUnavailable } from '../errors.js';

const answer = z.object({
  status: z.enum(['answered', 'insufficient_evidence']),
  answer: z.string(),
  sources: z.array(
    z.object({
      title: z.string(),
      // Expert answers have no page and arrive with an empty url.
      url: z.union([z.literal(''), z.url({ protocol: /^https?$/ })]),
      section: z.string(),
    }),
  ),
});

export type KnowledgeAnswer = z.infer<typeof answer>;

export interface KnowledgeClient {
  query(question: string): Promise<KnowledgeAnswer>;
}

export interface KnowledgeClientOptions {
  baseUrl: string;
  timeoutMs: number;
  topK: number;
  passcode: string | undefined;
}

export function createKnowledgeClient(
  options: KnowledgeClientOptions,
  send: typeof fetch = fetch,
): KnowledgeClient {
  const url = `${options.baseUrl.replace(/\/$/, '')}/v1/query`;
  return {
    async query(question) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (options.passcode) headers['X-Demo-Passcode'] = options.passcode;
      try {
        const response = await send(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({ question, top_k: options.topK }),
          signal: AbortSignal.timeout(options.timeoutMs),
        });
        if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
        const result = answer.parse(await response.json());
        return { ...result, sources: result.sources.filter((source) => source.url !== '') };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new KnowledgeUnavailable(`knowledge query failed: ${reason}`);
      }
    },
  };
}
