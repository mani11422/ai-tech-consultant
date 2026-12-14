import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';

import { useApi } from '../../api/context';
import type { AutonomyRow } from '../../api/inbox';
import { Button } from '../../ui/Button';
import { classNames } from '../../ui/classNames';
import { EmptyState, ErrorState, SkeletonLine } from '../../ui/states';
import { Switch } from '../../ui/Switch';
import styles from './AutonomyPopover.module.css';
import { categoryLabels } from './labels';
import { useAutonomy, useInvalidateInbox } from './queries';

function stateText(row: AutonomyRow): string {
  if (row.enabled) return 'Sending without review';
  if (row.eligible) return 'Eligible, off';
  const remaining = row.threshold - row.streak;
  return `${String(remaining)} more ${remaining === 1 ? 'approval' : 'approvals'} to qualify`;
}

function Row({ row, reviewer }: { row: AutonomyRow; reviewer: string }) {
  const api = useApi();
  const invalidate = useInvalidateInbox();
  const ids = { label: useId(), state: useId() };
  const toggle = useMutation({
    mutationFn: (enabled: boolean) =>
      api.inbox.setAutonomy(row.category, { enabled, reviewer: reviewer.trim() }),
    onSuccess: () => invalidate(),
  });
  const ratio = Math.min(1, row.threshold > 0 ? row.streak / row.threshold : 0);
  const canToggle = !row.locked && reviewer.trim() !== '' && (row.enabled || row.eligible);

  return (
    <li className={styles.row}>
      <div className={styles.rowHead}>
        <span id={ids.label} className={styles.category}>
          {categoryLabels[row.category]}
        </span>
        {row.locked ? (
          <span className={styles.lockedTag}>Locked</span>
        ) : (
          <Switch
            aria-labelledby={ids.label}
            aria-describedby={ids.state}
            checked={toggle.isPending ? toggle.variables : row.enabled}
            disabled={!canToggle || toggle.isPending}
            onChange={(event) => {
              toggle.mutate(event.target.checked);
            }}
          />
        )}
      </div>
      {row.locked ? (
        <p className={styles.lockedReason}>{row.locked_reason ?? 'Always reviewed by a person.'}</p>
      ) : (
        <>
          <div className={styles.progress}>
            <span
              className={styles.track}
              role="meter"
              aria-label={`${categoryLabels[row.category]} streak`}
              aria-valuemin={0}
              aria-valuemax={row.threshold}
              aria-valuenow={row.streak}
            >
              <span
                className={classNames(styles.fill, row.eligible && styles.fillDone)}
                style={{ width: `${String(ratio * 100)}%` }}
              />
            </span>
            <span className={styles.count}>
              {row.streak}/{row.threshold}
            </span>
          </div>
          <p id={ids.state} className={styles.state}>
            {stateText(row)}
          </p>
        </>
      )}
      {toggle.error ? <ErrorState error={toggle.error} /> : null}
    </li>
  );
}

export function AutonomyPopover({ reviewer }: { reviewer: string }) {
  const [open, setOpen] = useState(false);
  const autonomy = useAutonomy();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const enabledCount = autonomy.data?.filter((r) => r.enabled).length ?? 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  let body;
  if (autonomy.isPending) {
    body = (
      <div className={styles.skeleton} aria-busy="true">
        <SkeletonLine width="60%" />
        <SkeletonLine width="90%" />
        <SkeletonLine width="50%" />
      </div>
    );
  } else if (autonomy.error) {
    body = <ErrorState error={autonomy.error} onRetry={() => void autonomy.refetch()} />;
  } else if (autonomy.data.length === 0) {
    body = <EmptyState>No categories yet.</EmptyState>;
  } else {
    body = (
      <ul className={styles.rows}>
        {autonomy.data.map((row) => (
          <Row key={row.category} row={row} reviewer={reviewer} />
        ))}
      </ul>
    );
  }

  return (
    <div className={styles.root} ref={rootRef}>
      <Button
        variant="secondary"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((value) => !value);
        }}
      >
        Autonomy
        {enabledCount > 0 ? <span className={styles.on}>{enabledCount} on</span> : null}
      </Button>
      {open ? (
        <section id={panelId} className={styles.panel} aria-label="Autonomy">
          <p className={styles.intro}>
            A category may send without review after {autonomy.data?.[0]?.threshold ?? 'enough'}{' '}
            approvals in a row with no edits. An edit or a rejection resets the streak and switches
            it off.
          </p>
          {reviewer.trim() === '' ? (
            <p className={styles.note}>Enter your name under "Reviewing as" to change these.</p>
          ) : null}
          {body}
        </section>
      ) : null}
    </div>
  );
}
