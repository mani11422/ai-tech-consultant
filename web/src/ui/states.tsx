import type { CSSProperties, ReactNode } from 'react';

import { errorMessage, isRetryable } from '../api/errors';
import { Button } from './Button';
import styles from './states.module.css';

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className={styles.state}>{children}</p>;
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className={styles.error} role="alert">
      <span className={styles.errorText}>{errorMessage(error)}</span>
      {onRetry && isRetryable(error) ? (
        <Button variant="secondary" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function SkeletonLine({ width = '100%', style }: { width?: string; style?: CSSProperties }) {
  return <span className={styles.skeleton} style={{ width, ...style }} aria-hidden="true" />;
}
