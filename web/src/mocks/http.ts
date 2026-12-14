export interface MockRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  startedAt: number;
}

export type MockService = (request: MockRequest) => Response;

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function problem(status: number, error: string, detail: string): Response {
  return json(status, { error, detail });
}
