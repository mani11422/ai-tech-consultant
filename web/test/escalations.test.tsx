import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { formatAge, formatAgo } from '../src/workspaces/knowledge/age';
import { fakeTransport, insufficient, json, renderApp } from './harness';

afterEach(cleanup);

describe('formatAge', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');

  it('uses the largest whole unit', () => {
    expect(formatAge('2026-12-14T11:59:40Z', now)).toBe('now');
    expect(formatAge('2026-12-14T11:15:00Z', now)).toBe('45m');
    expect(formatAge('2026-12-14T07:00:00Z', now)).toBe('5h');
    expect(formatAge('2026-12-11T12:00:00Z', now)).toBe('3d');
    expect(formatAge('not a date', now)).toBe('-');
    expect(formatAgo('2026-12-14T11:59:40Z', now)).toBe('just now');
    expect(formatAgo('2026-12-14T07:00:00Z', now)).toBe('5h ago');
  });
});

describe('escalations', () => {
  it('updates the open count as soon as an answer is escalated', async () => {
    const rows: unknown[] = [];
    const transport = fakeTransport(({ url, body }) => {
      if (url.endsWith('/health')) return json(200, { status: 'ok' });
      if (url.endsWith('/v1/escalations')) return json(200, rows);
      rows.push({
        id: 'esc_0008',
        question: (body as { question: string }).question,
        reason: 'No source passed the evidence threshold.',
        status: 'open',
        created_at: new Date().toISOString(),
      });
      return json(200, insufficient);
    });

    renderApp('/knowledge', transport);
    fireEvent.change(screen.getByRole('textbox', { name: 'Question' }), {
      target: { value: 'Does Brilliant Directories support UPI autopay?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(await screen.findByLabelText('1 open')).toBeTruthy();
  });

  it('resolves an open escalation from the side panel', async () => {
    const row = {
      id: 'esc_0005',
      question: 'Is WhatsApp OTP login on the Brilliant Directories roadmap?',
      reason: 'Roadmap and release dates are not in the help center.',
      status: 'open',
      created_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    };
    const transport = fakeTransport(({ url, method }) => {
      if (url.endsWith('/health')) return json(200, { status: 'ok' });
      if (method === 'POST') {
        row.status = 'resolved';
        return json(200, { id: row.id, status: row.status });
      }
      return json(200, [row]);
    });

    renderApp('/knowledge/escalations', transport);
    fireEvent.click(await screen.findByRole('link', { name: row.question }));

    const panel = await screen.findByRole('complementary', { name: 'Escalation esc_0005' });
    const resolve = within(panel).getByRole('button', { name: 'Resolve escalation' });
    expect(resolve).toHaveProperty('disabled', true);
    expect(within(panel).getByText(/3h ago/)).toBeTruthy();

    fireEvent.change(within(panel).getByLabelText('Expert answer'), {
      target: { value: 'Not announced. We will check with Brilliant Directories support.' },
    });
    fireEvent.change(within(panel).getByLabelText('Answered by'), {
      target: { value: 'Arjun Mehra' },
    });
    fireEvent.click(within(panel).getByRole('switch', { name: 'Applies generally' }));
    fireEvent.click(resolve);

    expect(await within(panel).findByText(/^Resolved\./)).toBeTruthy();
    const post = transport.calls.find((call) => call.method === 'POST');
    expect(post?.url).toBe('/api/knowledge/v1/escalations/esc_0005/resolve');
    expect(post?.body).toEqual({
      answer: 'Not announced. We will check with Brilliant Directories support.',
      expert: 'Arjun Mehra',
      applies_generally: false,
    });
    expect(await screen.findByText('No open escalations.')).toBeTruthy();
  });
});
