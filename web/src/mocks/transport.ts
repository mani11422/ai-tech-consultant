import type { Transport } from '../api/http';
import { passcodeHeader } from '../api/passcode';
import type { ApiBases } from '../config';
import { json, problem, type MockService } from './http';
import { createInboxMock } from './inbox';
import { createKnowledgeMock } from './knowledge';

interface MockOptions {
  bases: ApiBases;
  passcode: string;
  latencyMs: { min: number; max: number };
}

// An in-memory stand-in for the three services, enabled by VITE_USE_MOCKS=true. It goes
// through the same Transport seam as window.fetch, so the typed clients and their contract
// checks run exactly as they do against the real backend.
export function createMockTransport(options: MockOptions): Transport {
  const services: Record<keyof ApiBases, MockService> = {
    knowledge: createKnowledgeMock(),
    inbox: createInboxMock(),
    scoping: ({ path }) =>
      path === '/health'
        ? json(200, { status: 'ok', service: 'scoping' })
        : problem(404, 'NotFound', `No mock for scoping ${path}.`),
  };

  return async (url, init) => {
    const startedAt = Date.now();
    const { service, path, query } = route(url, options.bases);
    const method = init.method ?? 'GET';
    const isMutation = method === 'POST';
    await delay(isMutation ? between(options.latencyMs) : options.latencyMs.min / 4, init.signal);

    if (options.passcode && isMutation && header(init, passcodeHeader) !== options.passcode) {
      return problem(401, 'PasscodeRequired', 'Passcode required.');
    }
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    return services[service]({ method, path, query, body, startedAt });
  };
}

function route(
  url: string,
  bases: ApiBases,
): { service: keyof ApiBases; path: string; query: URLSearchParams } {
  for (const service of ['knowledge', 'inbox', 'scoping'] as const) {
    const base = bases[service];
    if (url.startsWith(`${base}/`)) {
      const [path = '', search = ''] = url.slice(base.length).split('?');
      return { service, path, query: new URLSearchParams(search) };
    }
  }
  throw new TypeError(`mock transport has no service for ${url}`);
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
