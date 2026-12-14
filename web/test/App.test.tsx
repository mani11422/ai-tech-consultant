import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { clearPasscode, passcodeHeader } from '../src/api/passcode';
import { answered, fakeTransport, json, renderApp } from './harness';

afterEach(() => {
  cleanup();
  clearPasscode();
});

const healthy = fakeTransport(({ url }) =>
  url.endsWith('/health') ? json(200, { status: 'ok' }) : json(200, []),
);

describe('App shell', () => {
  it('lists the four workspaces and opens Knowledge first', () => {
    renderApp('/', healthy);

    const nav = screen.getByRole('navigation', { name: 'Workspaces' });
    const items = within(nav)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(items).toEqual(['Knowledge', 'Inbox', 'Scopes', 'Evals']);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Knowledge');
  });

  it('routes to a workspace from the sidebar', async () => {
    const { router } = renderApp('/knowledge', healthy);

    fireEvent.click(screen.getByRole('link', { name: 'Scopes' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/scopes');
    });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scopes');
    expect(screen.getByRole('link', { name: 'Scopes' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByText(/Scopes is not built yet/)).toBeTruthy();
  });

  it('shows one health dot per service with its state in text', async () => {
    renderApp(
      '/knowledge',
      fakeTransport(({ url }) => {
        if (url.startsWith('/api/inbox')) return Promise.reject(new TypeError('Failed to fetch'));
        if (url.startsWith('/api/scoping')) return json(200, { status: 'starting' });
        return url.endsWith('/health') ? json(200, { status: 'ok' }) : json(200, []);
      }),
    );

    const health = screen.getByRole('list', { name: 'Service health' });
    await waitFor(() => {
      const labels = within(health)
        .getAllByRole('listitem')
        .map((item) => item.getAttribute('aria-label'));
      expect(labels).toEqual(['Knowledge up', 'Inbox down', 'Scoping degraded']);
    });
  });
});

describe('passcode gate', () => {
  it('asks for a passcode on 401, stores it for the tab and sends it on the retry', async () => {
    const transport = fakeTransport(({ url, headers }) => {
      if (url.endsWith('/health')) return json(200, { status: 'ok' });
      if (url.endsWith('/v1/escalations')) return json(200, []);
      return headers.get(passcodeHeader) === 'udaipur-7' ? json(200, answered) : json(401);
    });

    renderApp('/knowledge', transport);
    fireEvent.change(screen.getByRole('textbox', { name: 'Question' }), {
      target: { value: 'How do I add custom CSS?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    const dialog = await screen.findByRole('dialog', { name: 'Passcode required' });
    fireEvent.change(within(dialog).getByLabelText('Passcode'), {
      target: { value: 'udaipur-7' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sessionStorage.getItem('atc.passcode')).toBe('udaipur-7');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Answered')).toBeTruthy();
    expect(transport.calls.at(-1)?.headers.get(passcodeHeader)).toBe('udaipur-7');
  });

  it('says so when a stored passcode is rejected', async () => {
    sessionStorage.setItem('atc.passcode', 'old-code');
    renderApp(
      '/knowledge/escalations',
      fakeTransport(({ url }) =>
        url.endsWith('/health') ? json(200, { status: 'ok' }) : json(401),
      ),
    );

    const dialog = await screen.findByRole('dialog', { name: 'Passcode required' });
    expect(dialog.textContent).toContain('That passcode was not accepted.');
    expect(sessionStorage.getItem('atc.passcode')).toBeNull();
  });
});
