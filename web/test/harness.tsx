import { render } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';

import { createApi } from '../src/api/context';
import type { Transport } from '../src/api/http';
import type { QueryResult } from '../src/api/knowledge';
import { App } from '../src/App';
import { apiBases } from '../src/config';
import { createMockTransport } from '../src/mocks/transport';
import { routes } from '../src/routes';

export interface Call {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

type Handler = (call: Call) => Response | Promise<Response>;

export function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// Records every call and answers /health with ok unless the handler says otherwise.
export function fakeTransport(handler: Handler): Transport & { calls: Call[] } {
  const calls: Call[] = [];
  const transport = async (url: string, init: RequestInit) => {
    const call: Call = {
      url,
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    return handler(call);
  };
  return Object.assign(transport, { calls });
}

// The real mock layer with no latency, recording every call: UI tests then run against the
// same contract-checked responses the demo shows.
export function mockServices(): Transport & { calls: Call[] } {
  const inner = createMockTransport({
    bases: apiBases,
    passcode: '',
    latencyMs: { min: 0, max: 0 },
  });
  return fakeTransport(({ url, method, body }) =>
    inner(url, { method, body: body === undefined ? undefined : JSON.stringify(body) }),
  );
}

export function renderApp(path: string, transport: Transport) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return { router, ...render(<App api={createApi(transport)} router={router} />) };
}

export const answered: QueryResult = {
  request_id: 'req_7c1e2a9f04b3d6e8',
  status: 'answered',
  answer:
    'Go to Settings > Design Settings and open the Custom CSS / HEAD tab [1]. A missing closing brace can break every page [2].',
  sources: [
    {
      id: 'art_5000559709#adding-custom-css',
      title: 'How to Override and Edit Default CSS stylesheets',
      url: 'https://support.brilliantdirectories.com/support/solutions/articles/5000559709-how-to-override-and-edit-default-css-stylesheets',
      section: 'Adding Custom CSS',
      snippet: 'Go to Settings >> Design Settings and open the Custom CSS / HEAD tab.',
      score: 0.91,
    },
    {
      id: 'art_5000559709#live-css-checker',
      title: 'How to Override and Edit Default CSS stylesheets',
      url: 'https://support.brilliantdirectories.com/support/solutions/articles/5000559709-how-to-override-and-edit-default-css-stylesheets',
      section: 'Live CSS Checker',
      snippet: 'A single missing closing brace can break the layout of every page.',
      score: 0.77,
    },
  ],
  images: [
    {
      url: 'https://s3.amazonaws.com/cdn.freshdesk.com/data/helpdesk/attachments/production/12186357130/original/shot.png',
      summary: 'Design Settings, Custom CSS / HEAD tab with the Additional CSS editor.',
    },
  ],
  model: 'claude-sonnet-5-5',
  prompt_version: 'answer.v1',
  latency_ms: 1184,
};

export const insufficient: QueryResult = {
  request_id: 'req_00aa11bb22cc33dd',
  status: 'insufficient_evidence',
  answer: 'No help center article answers this with enough confidence.',
  sources: [],
  images: [],
  escalation_id: 'esc_0008',
  model: 'claude-sonnet-5-5',
  prompt_version: 'answer.v1',
  latency_ms: 942,
};
