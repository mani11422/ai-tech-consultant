import { cleanup, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import type { QueryResult } from '../src/api/knowledge';
import { Answer } from '../src/workspaces/knowledge/Answer';
import { parseAnswer, parseCitations } from '../src/workspaces/knowledge/citations';
import { answered, insufficient } from './harness';

afterEach(cleanup);

describe('parseCitations', () => {
  it('splits adjacent markers into separate citations', () => {
    expect(parseCitations('Use Design Settings [1][2].', 2)).toEqual([
      { kind: 'text', text: 'Use Design Settings ' },
      { kind: 'cite', index: 1 },
      { kind: 'cite', index: 2 },
      { kind: 'text', text: '.' },
    ]);
  });

  it('leaves markers that point past the sources as literal text', () => {
    expect(parseCitations('See [1] and [3].', 2)).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'cite', index: 1 },
      { kind: 'text', text: ' and [3].' },
    ]);
    expect(parseCitations('Nothing to cite [0].', 0)).toEqual([
      { kind: 'text', text: 'Nothing to cite [0].' },
    ]);
  });

  it('turns blank-line paragraphs and dash lines into blocks', () => {
    const blocks = parseAnswer('First step [1].\n\n- Open Finance\n- Click Actions [2]', 2);

    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.kind).toBe('paragraph');
    expect(blocks[1]).toMatchObject({ kind: 'list', ordered: false });
    expect(blocks[1]?.kind === 'list' && blocks[1].items[1]).toEqual([
      { kind: 'text', text: 'Click Actions ' },
      { kind: 'cite', index: 2 },
    ]);
  });
});

function renderAnswer(result: QueryResult) {
  const router = createMemoryRouter(
    [{ path: '*', element: <Answer question="How do I add custom CSS?" result={result} /> }],
    { initialEntries: ['/knowledge'] },
  );
  return render(<RouterProvider router={router} />);
}

describe('Answer', () => {
  it('links each inline marker to its numbered source', () => {
    renderAnswer(answered);

    const first = screen.getByRole('link', { name: /^Source 1:/ });
    const second = screen.getByRole('link', { name: /^Source 2:/ });
    const sources = within(screen.getByRole('region', { name: 'Sources' })).getAllByRole(
      'listitem',
    );

    expect(first.textContent).toBe('1');
    expect(first.getAttribute('href')).toBe(`#${sources[0]?.id ?? 'missing'}`);
    expect(second.getAttribute('href')).toBe(`#${sources[1]?.id ?? 'missing'}`);
    // The full stop after "[2]" is kept with the marker so it cannot wrap onto its own line.
    expect(second.parentElement?.textContent).toBe('2.');
    expect(sources[0]?.textContent).toContain('Adding Custom CSS');
    expect(sources[0]?.textContent).toContain('support.brilliantdirectories.com');
  });

  it('shows status, screenshots and call metadata', () => {
    renderAnswer(answered);

    expect(screen.getByText('Answered')).toBeTruthy();
    expect(screen.getByText(/Additional CSS editor/)).toBeTruthy();
    expect(screen.getByText('claude-sonnet-5-5')).toBeTruthy();
    expect(screen.getByText('1,184 ms')).toBeTruthy();
    expect(screen.getByText('req_7c1e2a9f04b3d6e8')).toBeTruthy();
  });

  it('marks insufficient evidence and links to the escalation', () => {
    renderAnswer(insufficient);

    expect(screen.getByText('Insufficient evidence')).toBeTruthy();
    const escalation = screen.getByRole('link', { name: 'Escalated #esc_0008' });
    expect(escalation.getAttribute('href')).toBe('/knowledge/escalations/esc_0008');
    expect(screen.getByText('No source was strong enough to cite.')).toBeTruthy();
  });
});
