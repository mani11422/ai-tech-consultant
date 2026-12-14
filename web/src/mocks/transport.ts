import type { Escalation, QueryResult, ResolveInput } from '../api/knowledge';
import type { Transport } from '../api/http';
import { passcodeHeader } from '../api/passcode';
import type { ApiBases } from '../config';
import {
  cannedAnswers,
  escalationReason,
  insufficientAnswer,
  seedEscalations,
} from './knowledge-fixtures';

interface MockOptions {
  bases: ApiBases;
  passcode: string;
  latencyMs: { min: number; max: number };
}

// An in-memory stand-in for the three services, enabled by VITE_USE_MOCKS=true. It goes
// through the same Transport seam as window.fetch, so the typed clients and their contract
// checks run exactly as they do against the real backend.
export function createMockTransport(options: MockOptions): Transport {
  const escalations = seedEscalations(Date.now());
  let nextEscalation = 8;

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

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

  const knowledge = (path: string, init: RequestInit, startedAt: number): Response => {
    if (path === '/health') {
      return json(200, { status: 'ok', service: 'knowledge', llm_provider: 'mock' });
    }
    if (path === '/v1/query' && init.method === 'POST') {
      const body = parseBody(init) as { question?: string };
      if (!body.question?.trim()) {
        return json(422, { detail: 'question must not be empty' });
      }
      return json(200, query(body.question.trim(), startedAt));
    }
    if (path === '/v1/escalations' && init.method === 'GET') {
      return json(200, escalations);
    }
    const resolve = /^\/v1\/escalations\/([^/]+)\/resolve$/.exec(path);
    if (resolve?.[1] && init.method === 'POST') {
      const target = escalations.find((e) => e.id === decodeURIComponent(resolve[1] ?? ''));
      if (!target) {
        return json(404, { detail: 'escalation not found' });
      }
      const body = parseBody(init) as Partial<ResolveInput>;
      if (!body.answer?.trim() || !body.expert?.trim()) {
        return json(422, { detail: 'answer and expert are required' });
      }
      target.status = 'resolved';
      return json(200, { id: target.id, status: target.status });
    }
    return json(404, { detail: `no mock for ${init.method ?? 'GET'} ${path}` });
  };

  return async (url, init) => {
    const startedAt = Date.now();
    const { service, path } = route(url, options.bases);
    const isMutation = init.method === 'POST';
    await delay(isMutation ? between(options.latencyMs) : options.latencyMs.min / 4, init.signal);

    if (options.passcode && isMutation && header(init, passcodeHeader) !== options.passcode) {
      return json(401, { detail: 'passcode required' });
    }
    if (service === 'knowledge') {
      return knowledge(path, init, startedAt);
    }
    if (path === '/health') {
      return json(200, { status: 'ok', service });
    }
    return json(404, { detail: `no mock for ${service} ${path}` });
  };
}

function route(url: string, bases: ApiBases): { service: keyof ApiBases; path: string } {
  for (const service of ['knowledge', 'inbox', 'scoping'] as const) {
    const base = bases[service];
    if (url.startsWith(`${base}/`)) {
      return { service, path: url.slice(base.length) };
    }
  }
  throw new TypeError(`mock transport has no service for ${url}`);
}

function parseBody(init: RequestInit): unknown {
  return JSON.parse(typeof init.body === 'string' ? init.body : '{}');
}

function header(init: RequestInit, name: string): string | null {
  return new Headers(init.headers).get(name);
}

function between({ min, max }: { min: number; max: number }): number {
  return min + Math.random() * (max - min);
}

function delay(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    });
  });
}
