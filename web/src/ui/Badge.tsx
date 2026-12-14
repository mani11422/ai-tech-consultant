import type { ReactNode } from 'react';

import styles from './Badge.module.css';
import { classNames } from './classNames';

export type Tone = 'approved' | 'review' | 'failed' | 'neutral';

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={classNames(styles.badge, styles[tone])}>{children}</span>;
}

export function StatusDot({ tone }: { tone: Tone | 'pending' }) {
  return <span className={classNames(styles.dot, styles[`dot-${tone}`])} aria-hidden="true" />;
}
