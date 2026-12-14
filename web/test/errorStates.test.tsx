import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { answered, fakeTransport, json, renderApp } from './harness';

afterEach(cleanup);

const escalation = {
  id: 'esc_0004',
  question: 'Which IP ranges should be allowed so Razorpay webhooks stop returning 403?',
  reason: 'Razorpay and server firewall rules are not covered by any article.',
  status: 'open',
  created_at: '2026-12-11T09:00:00Z',
};

describe('error states', () => {
  it('says the Knowledge service is unavailable and recovers on retry', async () => {
    let up = false;
    const transport = fakeTransport(({ url }) => {
      if (url.endsWith('/health')) return json(200, { status: 'ok' });
      if (!up) return Promise.reject(new TypeError('Failed to fetch'));
      return json(200, [escalation]);
    });

    renderApp('/knowledge/escalations', transport);

    // One automatic retry runs first, hence the longer wait.
    const alert = await screen.findByRole('alert', {}, { timeout: 4000 });
    expect(alert.textContent).toContain('Knowledge service unavailable.');

    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText(escalation.question)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps a failed question in the session and answers it on retry', async () => {
    let up = false;
    const transport = fakeTransport(({ url }) => {
      if (url.endsWith('/health')) return json(200, { status: 'ok' });
      if (url.endsWith('/v1/escalations')) return json(200, []);
      return up ? json(200, answered) : json(502, { detail: 'bad gateway' });
    });

    renderApp('/knowledge', transport);
    fireEvent.change(screen.getByRole('textbox', { name: 'Question' }), {
      target: { value: 'How do I add custom CSS?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Knowledge service unavailable.');

    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Answered')).toBeTruthy();
  });

  it('shows an honest empty state when there are no escalations', async () => {
    renderApp(
      '/knowledge/escalations',
      fakeTransport(({ url }) =>
        url.endsWith('/health') ? json(200, { status: 'ok' }) : json(200, []),
      ),
    );

    expect(await screen.findByText('No open escalations.')).toBeTruthy();
  });

  it('explains a response the app cannot read instead of rendering a broken table', async () => {
    renderApp(
      '/knowledge/escalations',
      fakeTransport(({ url }) =>
        url.endsWith('/health') ? json(200, { status: 'ok' }) : json(200, [{ id: 7 }]),
      ),
    );

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('sent a response this app does not understand');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});
