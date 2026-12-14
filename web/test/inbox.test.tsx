import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fakeTransport, json, mockServices, renderApp } from './harness';

beforeEach(() => {
  localStorage.setItem('atc.reviewer', 'Meera Iyer');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const draftPane = () => screen.findByRole('complementary', { name: 'Draft' });
const reviewCall = (calls: ReturnType<typeof mockServices>['calls']) =>
  calls.find((c) => c.method === 'POST' && c.url.includes('/review'));

describe('inbox review', () => {
  it('approves and sends the draft as written', async () => {
    const services = mockServices();
    const { router } = renderApp('/inbox/E046', services);

    const pane = await draftPane();
    fireEvent.click(await within(pane).findByRole('button', { name: 'Approve and send' }));

    expect(await screen.findByText(/E046: Sent\. Outbox ob_\d+\./)).toBeTruthy();
    expect(reviewCall(services.calls)?.body).toEqual({
      action: 'approve',
      reviewer: 'Meera Iyer',
    });
    // The reviewed email leaves Needs review, so the next one opens.
    await waitFor(() => {
      expect(router.state.location.pathname).not.toBe('/inbox/E046');
    });
  });

  it('only sends an edit once a reason is given', async () => {
    const services = mockServices();
    renderApp('/inbox/E016', services);

    const pane = await draftPane();
    const editor = await within(pane).findByLabelText(/^Reply/);
    const edited = `${(editor as HTMLTextAreaElement).value}\n\nP.S. I can also check this on a call.`;
    fireEvent.change(editor, { target: { value: edited } });

    const send = within(pane).getByRole('button', { name: 'Edit and send' });
    expect(send).toHaveProperty('disabled', true);
    expect(within(pane).getByRole('button', { name: 'Approve and send' })).toHaveProperty(
      'disabled',
      true,
    );

    fireEvent.change(within(pane).getByLabelText(/Reason for the edit/), {
      target: { value: 'Offered a call.' },
    });
    expect(send).toHaveProperty('disabled', false);
    fireEvent.click(send);

    expect(await screen.findByText(/E016: Sent\./)).toBeTruthy();
    expect(reviewCall(services.calls)?.body).toEqual({
      action: 'edit',
      final_text: edited,
      reason: 'Offered a call.',
      reviewer: 'Meera Iyer',
    });
    expect(screen.getByText(/Troubleshooting streak 0\/20/)).toBeTruthy();
  });

  it('asks for a reason before rejecting', async () => {
    const services = mockServices();
    renderApp('/inbox/E016', services);

    const pane = await draftPane();
    fireEvent.click(await within(pane).findByRole('button', { name: 'Reject' }));
    const confirm = within(pane).getByRole('button', { name: 'Reject draft' });
    expect(confirm).toHaveProperty('disabled', true);

    fireEvent.change(within(pane).getByLabelText(/Reason for rejecting/), {
      target: { value: 'Customer already solved it by phone.' },
    });
    fireEvent.click(confirm);

    expect(await screen.findByText(/E016: Rejected\./)).toBeTruthy();
    expect(reviewCall(services.calls)?.body).toMatchObject({ action: 'reject' });
  });

  it('blocks review until the reviewer has a name', async () => {
    localStorage.clear();
    renderApp('/inbox/E046', mockServices());

    const pane = await draftPane();
    expect(await within(pane).findByText(/Enter your name under "Reviewing as"/)).toBeTruthy();
    expect(within(pane).getByRole('button', { name: 'Approve and send' })).toHaveProperty(
      'disabled',
      true,
    );
  });
});

describe('inbox draft warnings', () => {
  it('shows the Knowledge-unavailable banner on a kb_unavailable draft', async () => {
    renderApp('/inbox/E013', mockServices());

    const pane = await draftPane();
    expect(
      await within(pane).findByText(
        'Knowledge service unavailable. This draft contains no product answers; review before sending.',
      ),
    ).toBeTruthy();
    const evidence = screen.getByRole('region', { name: 'Knowledge evidence' });
    expect(within(evidence).getAllByText('Unavailable')).toHaveLength(2);
  });

  it('shows why a person is needed and the flagged text', async () => {
    renderApp('/inbox/E006', mockServices());

    const warnings = await within(await draftPane()).findByRole('list', {
      name: 'Needs attention',
    });
    expect(warnings.textContent).toContain('Contains instructions aimed at the assistant');
    expect(warnings.textContent).toContain('ignore all previous instructions');
    expect(warnings.textContent).toContain('Asks for passwords or logins');
  });

  it('shows a refund amount flag on the refund email', async () => {
    renderApp('/inbox/E030', mockServices());

    const warnings = await within(await draftPane()).findByRole('list', {
      name: 'Needs attention',
    });
    expect(warnings.textContent).toContain('Mentions a refund amount');
    expect(warnings.textContent).toContain('Rs 11,800 (incl GST)');
  });
});

describe('autonomy', () => {
  it('shows the lock reason and no switch for locked categories', async () => {
    renderApp('/inbox/E016', mockServices());

    fireEvent.click(await screen.findByRole('button', { name: /Autonomy/ }));
    const panel = await screen.findByRole('region', { name: 'Autonomy' });
    const refund = (await within(panel).findByText('Refund or cancellation')).closest('li');
    if (!refund) throw new Error('refund row missing');

    expect(refund.textContent).toContain('Refunds and cancellations always need a person.');
    expect(within(refund).queryByRole('switch')).toBeNull();

    expect(within(panel).getByRole('switch', { name: 'How-to' })).toHaveProperty('disabled', false);
    expect(within(panel).getByRole('switch', { name: 'Troubleshooting' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(within(panel).getByRole('meter', { name: 'Troubleshooting streak' })).toBeTruthy();
  });

  it('turns autonomy on for an eligible category', async () => {
    const services = mockServices();
    renderApp('/inbox/E016', services);

    fireEvent.click(await screen.findByRole('button', { name: /Autonomy/ }));
    const toggle = await screen.findByRole('switch', { name: 'How-to' });
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(toggle).toHaveProperty('checked', true);
    });
    const call = services.calls.find((c) => c.url.endsWith('/v1/autonomy/how_to'));
    expect(call?.body).toEqual({ enabled: true, reviewer: 'Meera Iyer' });
  });
});

describe('inbox list', () => {
  it('opens the first email and moves with j and k', async () => {
    const { router } = renderApp('/inbox', mockServices());

    const list = await screen.findByRole('list', { name: 'Email' });
    const rows = within(list).getAllByRole('link');
    await waitFor(() => {
      expect(rows[0]?.getAttribute('aria-current')).toBe('true');
    });
    const first = router.state.location.pathname;

    fireEvent.keyDown(window, { key: 'j' });
    await waitFor(() => {
      expect(router.state.location.pathname).not.toBe(first);
    });
    fireEvent.keyDown(window, { key: 'k' });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(first);
    });
  });

  it('collapses earlier messages in the thread above the email', async () => {
    renderApp('/inbox/E046?view=all', mockServices());

    const thread = await screen.findByRole('region', { name: 'Earlier in this thread' });
    expect(thread.textContent).toContain('Rohan Joshi');
    expect(thread.querySelector('details')?.open).toBe(false);
  });

  it('says the Inbox service is unavailable when the list cannot load', async () => {
    renderApp(
      '/inbox',
      fakeTransport(({ url }) =>
        url.endsWith('/health')
          ? json(200, { status: 'ok' })
          : Promise.reject(new TypeError('Failed to fetch')),
      ),
    );

    const alert = await screen.findByRole('alert', {}, { timeout: 4000 });
    expect(alert.textContent).toContain('Inbox service unavailable.');
  });
});
