import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { App } from '../src/App';

afterEach(cleanup);

describe('App shell', () => {
  it('lists the four workspaces and opens Knowledge first', () => {
    render(<App />);

    const nav = screen.getByRole('navigation', { name: 'Workspaces' });
    const items = Array.from(nav.querySelectorAll('button')).map((b) => b.textContent);
    expect(items).toEqual(['Knowledge', 'Inbox', 'Scopes', 'Evals']);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Knowledge');
  });

  it('switches workspace when a sidebar item is clicked', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Scopes' }));

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scopes');
    expect(screen.getByRole('button', { name: 'Scopes' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });
});
