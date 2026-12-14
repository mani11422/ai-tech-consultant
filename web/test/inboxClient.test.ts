import { afterEach, describe, expect, it } from 'vitest';

import { ContractMismatch, RequestRejected } from '../src/api/errors';
import type { Transport } from '../src/api/http';
import { createInboxClient, type Draft } from '../src/api/inbox';
import { clearPasscode, passcodeHeader, savePasscode } from '../src/api/passcode';
import { fakeTransport, json } from './harness';

const clientWith = (transport: Transport) =>
  createInboxClient({ service: 'inbox', base: '/api/inbox', transport, timeoutMs: 1000 });

afterEach(clearPasscode);

const draft: Draft = {
  id: 'dr_013a',
  status: 'kb_unavailable',
  reply: 'Hi Sneha,',
  category: 'troubleshooting',
  risk: 'medium',
  summary: 'Signup confirmations land in spam.',
  requires_human: false,
  requires_human_reasons: [],
  policy_flags: [{ kind: 'a_kind_added_later', excerpt: 'text' }],
  kb: [{ question: 'Why do emails go to spam?', status: 'unavailable', sources: [] }],
  cited_urls: [],
  next_action: 'reply',
  follow_up_date: null,
  model: 'claude-sonnet-5-5',
  prompt_version: 'draft.v1',
  latency_ms: 4870,
  created_at: '2026-11-08T05:46:00Z',
};

describe('inbox client', () => {
  it('lists email, passing a status filter as a comma-separated list', async () => {
    const transport = fakeTransport(() => json(200, []));
    const client = clientWith(transport);

    await client.listEmails();
    await client.listEmails(['drafted', 'needs_human']);

    expect(transport.calls.map((c) => c.url)).toEqual([
      '/api/inbox/v1/emails',
      '/api/inbox/v1/emails?status=drafted,needs_human',
    ]);
  });

  it('accepts policy flag kinds it does not know', async () => {
    const client = clientWith(fakeTransport(() => json(200, draft)));

    await expect(client.processEmail('E013')).resolves.toEqual(draft);
  });

  it('posts a review with the passcode header and parses the result', async () => {
    savePasscode('pune-11');
    const result = {
      status: 'sent',
      sent: { outbox_id: 'ob_0042' },
      autonomy: { category: 'troubleshooting', streak: 0, threshold: 20 },
    };
    const transport = fakeTransport(() => json(200, result));

    const parsed = await clientWith(transport).reviewDraft('dr_013a', {
      action: 'edit',
      final_text: 'Hi Sneha, please add these DNS records.',
      reason: 'Added the records she needs.',
      reviewer: 'Arjun Mehra',
    });

    expect(parsed).toEqual(result);
    const call = transport.calls[0];
    expect(call?.url).toBe('/api/inbox/v1/drafts/dr_013a/review');
    expect(call?.method).toBe('POST');
    expect(call?.headers.get(passcodeHeader)).toBe('pune-11');
    expect(call?.body).toMatchObject({ action: 'edit', reviewer: 'Arjun Mehra' });
  });

  it('keeps the reason from a 409 so the screen can show it', async () => {
    const client = clientWith(
      fakeTransport(() =>
        json(409, {
          error: 'AutonomyLocked',
          detail: 'Refunds and cancellations always need a person.',
        }),
      ),
    );

    const error = await client
      .setAutonomy('refund_cancellation', { enabled: true, reviewer: 'Arjun Mehra' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(RequestRejected);
    expect((error as RequestRejected).detail).toBe(
      'Refunds and cancellations always need a person.',
    );
  });

  it('rejects an email detail whose draft breaks the contract', async () => {
    const client = clientWith(
      fakeTransport(() =>
        json(200, {
          email: {},
          thread: [],
          draft: { ...draft, risk: 'extreme' },
          review: null,
        }),
      ),
    );

    await expect(client.getEmail('E013')).rejects.toBeInstanceOf(ContractMismatch);
  });
});
