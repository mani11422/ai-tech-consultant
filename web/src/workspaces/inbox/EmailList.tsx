import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import type { EmailSummary } from '../../api/inbox';
import { Badge, StatusDot } from '../../ui/Badge';
import { classNames } from '../../ui/classNames';
import { EmptyState, ErrorState, SkeletonLine } from '../../ui/states';
import { formatAge, formatTimestamp } from '../../ui/time';
import { useNow } from '../../ui/useNow';
import styles from './EmailList.module.css';
import { categoryLabels, riskLabels, riskTones, statusLabels, type InboxFilter } from './labels';

interface EmailListProps {
  emails: EmailSummary[] | undefined;
  error: unknown;
  loading: boolean;
  selectedId: string | undefined;
  filter: InboxFilter;
  hrefFor: (id: string) => string;
  onRetry: () => void;
}

const emptyText: Record<InboxFilter, string> = {
  review: 'Nothing needs review. New email appears here once it arrives.',
  sent: 'No replies sent yet.',
  escalated: 'No escalated email.',
  all: 'No email yet.',
};

// Status worth calling out in the row; the rest is implied by the filter tab.
const rowStatus = new Set(['new', 'kb_unavailable', 'needs_human', 'rejected', 'escalated']);

function Row({
  email,
  selected,
  href,
  now,
}: {
  email: EmailSummary;
  selected: boolean;
  href: string;
  now: number;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  return (
    <li>
      <Link
        ref={ref}
        to={href}
        className={classNames(styles.row, selected && styles.selected)}
        aria-current={selected ? 'true' : undefined}
      >
        <span className={styles.top}>
          <span className={styles.sender}>{email.from_name}</span>
          <span className={styles.age} title={formatTimestamp(email.received_at)}>
            {formatAge(email.received_at, now)}
          </span>
        </span>
        <span className={styles.subject}>{email.subject}</span>
        <span className={styles.preview}>{email.preview}</span>
        <span className={styles.tags}>
          {email.category ? <Badge tone="neutral">{categoryLabels[email.category]}</Badge> : null}
          {rowStatus.has(email.status) ? (
            <span className={styles.status}>{statusLabels[email.status]}</span>
          ) : null}
          {email.risk ? (
            <span className={styles.risk} title={riskLabels[email.risk]}>
              <StatusDot tone={riskTones[email.risk]} />
              <span className="visually-hidden">{riskLabels[email.risk]}</span>
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

export function EmailList(props: EmailListProps) {
  const now = useNow();

  if (props.loading) {
    return (
      <ul className={styles.list} aria-busy="true" aria-label="Loading email">
        {Array.from({ length: 7 }, (_, i) => (
          <li key={i} className={styles.skeletonRow} aria-hidden="true">
            <SkeletonLine width="45%" />
            <SkeletonLine width="80%" />
            <SkeletonLine width="95%" />
          </li>
        ))}
      </ul>
    );
  }
  if (props.error) {
    return (
      <div className={styles.message}>
        <ErrorState error={props.error} onRetry={props.onRetry} />
      </div>
    );
  }
  if (!props.emails?.length) {
    return <EmptyState>{emptyText[props.filter]}</EmptyState>;
  }
  return (
    <ul className={styles.list} aria-label="Email">
      {props.emails.map((email) => (
        <Row
          key={email.id}
          email={email}
          selected={email.id === props.selectedId}
          href={props.hrefFor(email.id)}
          now={now}
        />
      ))}
    </ul>
  );
}
