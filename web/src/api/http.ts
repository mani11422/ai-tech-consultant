import type { z } from 'zod';

import {
  ContractMismatch,
  PasscodeRequired,
  RequestRejected,
  ServiceUnavailable,
  type ServiceName,
} from './errors';
import { passcodeHeader, readPasscode } from './passcode';

// The one seam between the app and the network. Real runs use window.fetch; the mock layer
// and tests provide their own.
export type Transport = (url: string, init: RequestInit) => Promise<Response>;

export interface Endpoint {
  service: ServiceName;
  base: string;
  transport: Transport;
  timeoutMs: number;
}

interface RequestOptions<T> {
  method: 'GET' | 'POST';
  path: string;
  schema: z.ZodType<T>;
  body?: unknown;
  signal?: AbortSignal;
}

export async function requestJson<T>(endpoint: Endpoint, options: RequestOptions<T>): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const passcode = readPasscode();
  if (passcode) {
    headers[passcodeHeader] = passcode;
  }

  const timeout = AbortSignal.timeout(endpoint.timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await endpoint.transport(`${endpoint.base}${options.path}`, {
      method: options.method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal,
    });
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }
    throw new ServiceUnavailable(endpoint.service);
  }

  if (response.status === 401) {
    throw new PasscodeRequired(endpoint.service);
  }
  if (response.status >= 500) {
    throw new ServiceUnavailable(endpoint.service, response.status);
  }
  if (!response.ok) {
    throw new RequestRejected(endpoint.service, response.status, await readDetail(response));
  }

  const text = await response.text();
  let payload: unknown;
  try {
    payload = text === '' ? undefined : JSON.parse(text);
  } catch {
    throw new ContractMismatch(endpoint.service, options.path, 'body is not JSON');
  }
  const parsed = options.schema.safeParse(payload);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new ContractMismatch(endpoint.service, options.path, issues);
  }
  return parsed.data;
}

// FastAPI puts the reason in `detail`; anything else is shown as the status alone.
async function readDetail(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string') {
      return body.detail;
    }
  } catch {
    // Non-JSON error bodies carry nothing we can show.
  }
  return response.statusText;
}
