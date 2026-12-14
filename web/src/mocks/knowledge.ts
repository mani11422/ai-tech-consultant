import type { Escalation, QueryResult, ResolveInput } from '../api/knowledge';
import { json, problem, type MockService } from './http';
import {
  cannedAnswers,
  escalationReason,
  insufficientAnswer,
  seedEscalations,
} from './knowledge-fixtures';

export function createKnowledgeMock(): MockService {
  const escalations = seedEscalations(Date.now());
  let nextEscalation = 8;

  const query = (question: string, startedAt: number): QueryResult => {
    const lowered = question.toLowerCase();
    const match = cannedAnswers.find((c) => c.keywords.some((k) => lowered.includes(k)));
    const base = {
      request_id: `req_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`,
      model: 'claude-sonnet-5-5',
      prompt_version: 'answer.v1',
      latency_ms: Date.now() - startedAt,
    };
    if (match) {
      return {
        ...base,
        status: 'answered',
        answer: match.answer,
        sources: match.sources,
        images: match.images,
      };
    }
    const escalation: Escalation = {
      id: `esc_${String(nextEscalation++).padStart(4, '0')}`,
      question,
      reason: escalationReason,
      status: 'open',
      created_at: new Date().toISOString(),
    };
    escalations.unshift(escalation);
    return {
      ...base,
      status: 'insufficient_evidence',
      answer: insufficientAnswer,
      sources: [],
      images: [],
      escalation_id: escalation.id,
    };
  };

  return ({ method, path, body, startedAt }) => {
    if (path === '/health') {
      return json(200, { status: 'ok', service: 'knowledge', llm_provider: 'mock' });
    }
    if (path === '/v1/query' && method === 'POST') {
      const { question } = body as { question?: string };
      if (!question?.trim()) {
        return problem(422, 'ValidationError', 'question must not be empty');
      }
      return json(200, query(question.trim(), startedAt));
    }
    if (path === '/v1/escalations' && method === 'GET') {
      return json(200, escalations);
    }
    const resolve = /^\/v1\/escalations\/([^/]+)\/resolve$/.exec(path);
    if (resolve?.[1] && method === 'POST') {
      const id = decodeURIComponent(resolve[1]);
      const target = escalations.find((e) => e.id === id);
      if (!target) {
        return problem(404, 'EscalationNotFound', `No escalation ${id}.`);
      }
      const input = body as Partial<ResolveInput>;
      if (!input.answer?.trim() || !input.expert?.trim()) {
        return problem(422, 'ValidationError', 'answer and expert are required');
      }
      target.status = 'resolved';
      return json(200, { id: target.id, status: target.status });
    }
    return problem(404, 'NotFound', `No mock for ${method} ${path}.`);
  };
}
