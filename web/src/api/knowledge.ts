import { z } from 'zod';

import { requestJson, type Endpoint } from './http';

const sourceSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  section: z.string(),
  snippet: z.string(),
  score: z.number(),
});

const imageSchema = z.object({
  url: z.string(),
  summary: z.string(),
});

const queryResultSchema = z.object({
  request_id: z.string(),
  status: z.enum(['answered', 'insufficient_evidence']),
  answer: z.string(),
  sources: z.array(sourceSchema),
  images: z.array(imageSchema),
  escalation_id: z.string().nullish(),
  model: z.string(),
  prompt_version: z.string(),
  latency_ms: z.number(),
});

const escalationSchema = z.object({
  id: z.string(),
  question: z.string(),
  reason: z.string(),
  status: z.enum(['open', 'resolved']),
  created_at: z.string(),
});

// The resolve endpoint's body is not part of the contract yet; accept whatever comes back.
const resolveResultSchema = z.unknown();

export type Source = z.infer<typeof sourceSchema>;
export type Screenshot = z.infer<typeof imageSchema>;
export type QueryResult = z.infer<typeof queryResultSchema>;
export type Escalation = z.infer<typeof escalationSchema>;

export interface QueryInput {
  question: string;
  top_k?: number;
}

export interface ResolveInput {
  answer: string;
  expert: string;
  applies_generally: boolean;
}

export interface KnowledgeClient {
  query(input: QueryInput, signal?: AbortSignal): Promise<QueryResult>;
  listEscalations(signal?: AbortSignal): Promise<Escalation[]>;
  resolveEscalation(id: string, input: ResolveInput): Promise<void>;
}

export function createKnowledgeClient(endpoint: Endpoint): KnowledgeClient {
  return {
    query: (input, signal) =>
      requestJson(endpoint, {
        method: 'POST',
        path: '/v1/query',
        body: input,
        schema: queryResultSchema,
        signal,
      }),
    listEscalations: (signal) =>
      requestJson(endpoint, {
        method: 'GET',
        path: '/v1/escalations',
        schema: z.array(escalationSchema),
        signal,
      }),
    resolveEscalation: async (id, input) => {
      await requestJson(endpoint, {
        method: 'POST',
        path: `/v1/escalations/${encodeURIComponent(id)}/resolve`,
        body: input,
        schema: resolveResultSchema,
      });
    },
  };
}
