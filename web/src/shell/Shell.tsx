import type { ComponentType } from 'react';
import { NavLink, Outlet, useMatches } from 'react-router';

import { useMocks } from '../config';
import { classNames } from '../ui/classNames';
import { BookIcon, GaugeIcon, InboxIcon, ScopeIcon } from '../ui/icons';
import { HealthDots } from './HealthDots';
import styles from './Shell.module.css';

export interface RouteHandle {
  title: string;
}

const workspaces: { to: string; label: string; icon: ComponentType }[] = [
  { to: '/knowledge', label: 'Knowledge', icon: BookIcon },
  { to: '/inbox', label: 'Inbox', icon: InboxIcon },
  { to: '/scopes', label: 'Scopes', icon: ScopeIcon },
  { to: '/evals', label: 'Evals', icon: GaugeIcon },
];

function isRouteHandle(value: unknown): value is RouteHandle {
  return typeof value === 'object' && value !== null && 'title' in value;
}

function usePageTitle(): string {
  const handles = useMatches()
    .map((match) => match.handle)
    .filter(isRouteHandle);
  return handles.at(-1)?.title ?? '';
}

export function Shell() {
  const title = usePageTitle();

  return (
    <div className={styles.shell}>
      <nav className={styles.sidebar} aria-label="Workspaces">
        <div className={styles.product}>AI Tech Consultant</div>
        <ul className={styles.nav}>
          {workspaces.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                className={({ isActive }) => classNames(styles.navItem, isActive && styles.active)}
              >
                <Icon />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
        {useMocks ? (
          <p className={styles.footnote}>
            Mock data. Set <code>VITE_USE_MOCKS=false</code> to use the services.
          </p>
        ) : null}
      </nav>
      <header className={styles.topbar}>
        <h1 className={styles.title}>{title}</h1>
        <HealthDots />
      </header>
      <main className={styles.content}>
        <Outlet />
      </main>
    </div>
  );
}
