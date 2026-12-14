import { useEffect, useId, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import type { EmailSummary, ReviewResult } from '../../api/inbox';
import { classNames } from '../../ui/classNames';
import { EmptyState, ErrorState, SkeletonLine } from '../../ui/states';
import { useShortcut } from '../../ui/useShortcut';
import { AutonomyPopover } from './AutonomyPopover';
import { DraftPane, DraftPaneSkeleton } from './DraftPane';
import { EmailList } from './EmailList';
import { EmailPane } from './EmailPane';
import styles from './InboxView.module.css';
import { categoryLabels, filters, parseFilter, statusLabels, type InboxFilter } from './labels';
import { useEmail, useEmails } from './queries';
import { useReviewer } from '../../ui/useReviewer';

function describeResult(id: string, result: ReviewResult): string {
  const parts = [`${id}: ${statusLabels[result.status]}.`];
  if (result.sent) parts.push(`Outbox ${result.sent.outbox_id}.`);
  const { category, streak, threshold } = result.autonomy;
  parts.push(`${categoryLabels[category]} streak ${String(streak)}/${String(threshold)}.`);
  return parts.join(' ');
}

function FilterTabs({
  filter,
  counts,
  hrefFor,
}: {
  filter: InboxFilter;
  counts: Record<InboxFilter, number> | null;
  hrefFor: (filter: InboxFilter) => string;
}) {
  return (
    <nav className={styles.filters} aria-label="Filter email">
      {filters.map(({ value, label }) => (
        <Link
          key={value}
          to={hrefFor(value)}
          className={classNames(styles.filter, filter === value && styles.filterActive)}
          aria-current={filter === value ? 'true' : undefined}
        >
          {label}
          {counts ? <span className={styles.count}>{counts[value]}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

function Reading({
  id,
  reviewer,
  onReviewed,
}: {
  id: string;
  reviewer: string;
  onReviewed: (result: ReviewResult) => void;
}) {
  const detail = useEmail(id);
  if (detail.isPending) {
    return (
      <>
        <div className={styles.readingSkeleton} aria-busy="true" aria-label="Loading email">
          <SkeletonLine width="60%" style={{ height: 'var(--space-4)' }} />
          <SkeletonLine width="40%" />
          <SkeletonLine width="95%" style={{ marginTop: 'var(--space-4)' }} />
          <SkeletonLine width="90%" />
          <SkeletonLine width="70%" />
        </div>
        <DraftPaneSkeleton />
      </>
    );
  }
  if (detail.error) {
    return (
      <div className={styles.readingError}>
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      </div>
    );
  }
  const { email, thread, draft } = detail.data;
  return (
    <>
      <div className={styles.reading}>
        <EmailPane email={email} thread={thread} draft={draft} />
      </div>
      <DraftPane detail={detail.data} reviewer={reviewer} onReviewed={onReviewed} />
    </>
  );
}

export function InboxView() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const filter = parseFilter(params.get('view'));
  const emails = useEmails();
  const [reviewer, setReviewer] = useReviewer();
  const [notice, setNotice] = useState('');
  const reviewerId = useId();

  const query = filter === 'review' ? '' : `?view=${filter}`;
  const hrefFor = (emailId: string) => `/inbox/${emailId}${query}`;
  const statuses = filters.find((f) => f.value === filter)?.statuses ?? null;
  const visible: EmailSummary[] | undefined = emails.data?.filter(
    (e) => !statuses || statuses.includes(e.status),
  );
  const counts = emails.data
    ? (Object.fromEntries(
        filters.map((f) => [
          f.value,
          emails.data.filter((e) => !f.statuses || f.statuses.includes(e.status)).length,
        ]),
      ) as Record<InboxFilter, number>)
    : null;

  const firstId = visible?.[0]?.id;
  useEffect(() => {
    if (!id && firstId) void navigate(hrefFor(firstId), { replace: true });
  });

  const move = (step: 1 | -1) => {
    if (!visible?.length) return;
    const index = visible.findIndex((e) => e.id === id);
    const next = visible[Math.max(0, Math.min(visible.length - 1, index + step))];
    if (next) void navigate(hrefFor(next.id));
  };
  useShortcut('j', () => {
    move(1);
  });
  useShortcut('k', () => {
    move(-1);
  });

  const onReviewed = (result: ReviewResult) => {
    if (!id) return;
    setNotice(describeResult(id, result));
    // Move on to the next email, as the reviewed one usually leaves this filter.
    const index = visible?.findIndex((e) => e.id === id) ?? -1;
    const next = visible?.[index + 1] ?? visible?.[index - 1];
    if (next && next.id !== id) void navigate(hrefFor(next.id));
  };

  return (
    <div className={styles.view}>
      <div className={styles.toolbar}>
        <FilterTabs
          filter={filter}
          counts={counts}
          hrefFor={(value) => (value === 'review' ? '/inbox' : `/inbox?view=${value}`)}
        />
        <p className={styles.notice} role="status">
          {notice}
        </p>
        <label htmlFor={reviewerId} className={styles.reviewerLabel}>
          Reviewing as
        </label>
        <input
          id={reviewerId}
          className={styles.reviewer}
          placeholder="Your name"
          autoComplete="name"
          value={reviewer}
          onChange={(event) => {
            setReviewer(event.target.value);
          }}
        />
        <AutonomyPopover reviewer={reviewer} />
      </div>
      <div className={styles.panes}>
        <section className={styles.list} aria-label="Email list">
          <EmailList
            emails={visible}
            error={emails.error}
            loading={emails.isPending}
            selectedId={id}
            filter={filter}
            hrefFor={hrefFor}
            onRetry={() => void emails.refetch()}
          />
          {visible?.length ? (
            <p className={styles.keys}>
              <kbd>j</kbd> <kbd>k</kbd> to move
            </p>
          ) : null}
        </section>
        {id ? (
          <Reading key={id} id={id} reviewer={reviewer} onReviewed={onReviewed} />
        ) : (
          <div className={styles.readingEmpty}>
            {emails.isPending || emails.error ? null : (
              <EmptyState>Select an email to read it and review its draft.</EmptyState>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
