import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { createApi } from '../src/api/context';
import { EvalsView } from '../src/workspaces/evals/EvalsView';
import { mockServices, renderApp } from './harness';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

async function draftFirstScope() {
  const [first] = await screen.findAllByRole('button', { name: 'Draft scope' });
  if (first) fireEvent.click(first);
  await screen.findByRole('list', { name: 'Requirements' });
}

async function approveAsArjun() {
  fireEvent.change(screen.getByPlaceholderText('Your name'), { target: { value: 'Arjun' } });
  fireEvent.click(button('Approve'));
  await screen.findByRole('button', { name: 'Approved' });
}

describe('scoping client', () => {
  it('runs a first scope and then a follow-up that matches the contract', async () => {
    const client = createApi(mockServices()).scoping;
    const submit = async (meetingId: string) =>
      client.addMeeting('P-001', await client.getMeeting('P-001', meetingId));

    const first = await submit('M-001');
    await expect(submit('M-003')).rejects.toThrow(/approve a version/);
    await client.approve('P-001', first.number, 'Arjun');
    const followUp = await submit('M-003');

    expect(first.changes).toBeNull();
    expect(followUp.changes?.baseline_version).toBe(1);
    expect(followUp.changes?.removed).toHaveLength(1);
  });
});

describe('project page', () => {
  it('keeps Approve and Send disabled until there is a name and an approval', async () => {
    const transport = mockServices();
    renderApp('/scopes/P-001', transport);
    await draftFirstScope();

    expect(button('Approve').disabled).toBe(true);
    expect(button('Send proposal').disabled).toBe(true);

    await approveAsArjun();
    fireEvent.click(button('Send proposal'));

    expect(await screen.findByText(/Written to the outbox/)).toBeTruthy();
    expect(transport.calls.find((c) => c.url.endsWith('/approve'))?.body).toEqual({
      reviewer: 'Arjun',
    });
  });

  it('shows the estimate totals and the changes after a follow-up', async () => {
    renderApp('/scopes/P-001', mockServices());
    await draftFirstScope();
    await approveAsArjun();

    fireEvent.click(screen.getByRole('link', { name: 'Estimate' }));
    expect(await screen.findByRole('rowheader', { name: 'Total hours' })).toBeTruthy();

    fireEvent.click(button('Run follow-up'));
    await screen.findByText('Version 2');
    fireEvent.click(screen.getByRole('link', { name: 'Changes' }));

    expect(await screen.findByRole('region', { name: 'Out of scope' })).toBeTruthy();
    expect(screen.getByText(/Compare tutors dropped/)).toBeTruthy();
  });
});

describe('evals screen', () => {
  it('lists metrics and the reason a suite was skipped', () => {
    const suite = { notes: [] };
    render(
      <EvalsView
        summary={{
          generated_at: '2026-12-14T10:00:00+00:00',
          commit: 'abc1234',
          suites: [
            {
              ...suite,
              name: 'retrieval',
              title: 'Retrieval',
              status: 'ran',
              metrics: [{ variant: 'hybrid', metric: 'recall@5', value: 0.5, unit: null, n: 4 }],
            },
            {
              ...suite,
              name: 'drafting',
              title: 'Drafting',
              status: 'skipped',
              reason: 'needs a model',
              metrics: [],
            },
          ],
        }}
      />,
    );

    expect(screen.getByText('recall@5')).toBeTruthy();
    expect(screen.getByText('needs a model')).toBeTruthy();
  });

  it('says so when the file is not a summary', () => {
    render(<EvalsView summary={{}} />);

    expect(screen.getByText(/not in a format/)).toBeTruthy();
  });
});
