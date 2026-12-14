import { afterEach, describe, expect, it } from 'vitest';

import {
  ContractMismatch,
  PasscodeRequired,
  RequestRejected,
  ServiceUnavailable,
} from '../src/api/errors';
import type { Transport } from '../src/api/http';
import { createKnowledgeClient } from '../src/api/knowledge';
import { clearPasscode, passcodeHeader, savePasscode } from '../src/api/passcode';
import { answered, fakeTransport, json } from './harness';

const clientWith = (transport: Transport) =>
  createKnowledgeClient({
    service: 'knowledge',
    base: '/api/knowledge',
    transport,
    timeoutMs: 1000,
  });

afterEach(clearPasscode);

describe('knowledge client', () => {
  it('posts the question and returns the parsed answer', async () => {
    const transport = fakeTransport(() => json(200, answered));

    const result = await clientWith(transport).query({ question: 'How do I add CSS?', top_k: 6 });

    expect(result).toEqual(answered);
    expect(transport.calls).toHaveLength(1);
    expect(transport.calls[0]).toMatchObject({
      url: '/api/knowledge/v1/query',
      method: 'POST',
      body: { question: 'How do I add CSS?', top_k: 6 },
    });
    expect(transport.calls[0]?.headers.get('Content-Type')).toBe('application/json');
  });

  it('sends the stored passcode as a header, and none when nothing is stored', async () => {
    const transport = fakeTransport(() => json(200, []));
    const client = clientWith(transport);

    await client.listEscalations();
    savePasscode('kochi-42');
    await client.listEscalations();

    expect(transport.calls[0]?.headers.has(passcodeHeader)).toBe(false);
    expect(transport.calls[1]?.headers.get(passcodeHeader)).toBe('kochi-42');
  });

  it('maps a 401 to PasscodeRequired', async () => {
    const client = clientWith(fakeTransport(() => json(401, { detail: 'passcode required' })));

    await expect(client.query({ question: 'q' })).rejects.toBeInstanceOf(PasscodeRequired);
  });

  it('treats 5xx and network failures as the service being unavailable', async () => {
    const down = clientWith(fakeTransport(() => json(503, { detail: 'starting' })));
    const unreachable = clientWith(() => Promise.reject(new TypeError('Failed to fetch')));

    await expect(down.listEscalations()).rejects.toBeInstanceOf(ServiceUnavailable);
    await expect(unreachable.listEscalations()).rejects.toBeInstanceOf(ServiceUnavailable);
  });

  it('keeps the server detail on other 4xx responses', async () => {
    const client = clientWith(
      fakeTransport(() => json(422, { detail: 'question must not be empty' })),
    );

    const error = await client.query({ question: '' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(RequestRejected);
    expect((error as RequestRejected).status).toBe(422);
    expect((error as RequestRejected).detail).toBe('question must not be empty');
  });

  it('rejects a response that does not match the contract', async () => {
    const client = clientWith(
      fakeTransport(() => json(200, { ...answered, sources: undefined, status: 'maybe' })),
    );

    const error = await client.query({ question: 'q' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ContractMismatch);
    expect((error as ContractMismatch).issues).toMatch(/status/);
    expect((error as ContractMismatch).issues).toMatch(/sources/);
  });

  it('accepts a null escalation_id on an answered result', async () => {
    const client = clientWith(fakeTransport(() => json(200, { ...answered, escalation_id: null })));

    await expect(client.query({ question: 'q' })).resolves.toMatchObject({ status: 'answered' });
  });

  it('posts a resolution to the escalation path and accepts an empty body', async () => {
    const transport = fakeTransport(() => new Response(null, { status: 204 }));

    await clientWith(transport).resolveEscalation('esc/0007', {
      answer: 'Data is stored by the platform; confirm the region with their support.',
      expert: 'Meera Iyer',
      applies_generally: false,
    });

    expect(transport.calls[0]).toMatchObject({
      url: '/api/knowledge/v1/escalations/esc%2F0007/resolve',
      method: 'POST',
      body: {
        answer: 'Data is stored by the platform; confirm the region with their support.',
        expert: 'Meera Iyer',
        applies_generally: false,
      },
    });
  });
});
