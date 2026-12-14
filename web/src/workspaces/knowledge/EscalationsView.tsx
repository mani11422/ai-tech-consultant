import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import type { Escalation } from '../../api/knowledge';
import { classNames } from '../../ui/classNames';
import { EmptyState, ErrorState, SkeletonLine } from '../../ui/states';
import { useNow } from '../../ui/useNow';
import { formatAge, formatTimestamp } from '../../ui/time';
import { EscalationPanel } from './EscalationPanel';
import styles from './EscalationsView.module.css';
import { useEscalations } from './KnowledgeLayout';

type Filter = 'open' | 'resolved';

function FilterTabs({ filter, counts }: { filter: Filter; counts: Record<Filter, number> | null }) {
  const options: { value: Filter; label: string }[] = [
    { value: 'open', label: 'Open' },
    { value: 'resolved', label: 'Resolved' },
  ];
  return (
    <div className={styles.segmented} role="group" aria-label="Status">
      {options.map(({ value, label }) => (
        <Link
          key={value}
          to={
            value === 'open' ? '/knowledge/escalations' : '/knowledge/escalations?status=resolved'
          }
          className={classNames(styles.segment, filter === value && styles.segmentActive)}
          aria-current={filter === value ? 'true' : undefined}
        >
          {label}
          {counts ? <span className={styles.segmentCount}>{counts[value]}</span> : null}
        </Link>
      ))}
    </div>
  );
}

function SkeletonRows() {
  return Array.from({ length: 6 }, (_, i) => (
    <tr key={i} aria-hidden="true">
      <td>
        <SkeletonLine width={`${String(70 - i * 6)}%`} />
      </td>
      <td>
        <SkeletonLine width={`${String(55 + i * 4)}%`} />
      </td>
      <td className={styles.ageCell}>
        <SkeletonLine width="24px" style={{ marginLeft: 'auto' }} />
      </td>
    </tr>
  ));
}

function Rows({
  rows,
  selectedId,
  filter,
  now,
}: {
  rows: Escalation[];
  selectedId: string | undefined;
  filter: Filter;
  now: number;
}) {
  const navigate = useNavigate();
  const suffix = filter === 'resolved' ? '?status=resolved' : '';
  return rows.map((row) => (
    <tr
      key={row.id}
      className={classNames(styles.row, row.id === selectedId && styles.rowSelected)}
      aria-selected={row.id === selectedId}
      onClick={() => {
        void navigate(`/knowledge/escalations/${row.id}${suffix}`);
      }}
    >
      <td className={styles.questionCell}>
        <Link to={`/knowledge/escalations/${row.id}${suffix}`} className={styles.rowLink}>
          {row.question}
        </Link>
      </td>
      <td className={styles.reasonCell}>{row.reason}</td>
      <td className={styles.ageCell} title={formatTimestamp(row.created_at)}>
        {formatAge(row.created_at, now)}
      </td>
    </tr>
  ));
}

export function EscalationsView() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const filter: Filter = params.get('status') === 'resolved' ? 'resolved' : 'open';
  const now = useNow();
  const { data, error, isPending, refetch } = useEscalations();

  const rows = data?.filter((e) => e.status === filter) ?? [];
  const counts = data
    ? {
        open: data.filter((e) => e.status === 'open').length,
        resolved: data.filter((e) => e.status === 'resolved').length,
      }
    : null;
  const selected = id ? data?.find((e) => e.id === id) : undefined;

  let body;
  if (isPending) {
    body = <SkeletonRows />;
  } else if (error) {
    body = null;
  } else {
    body = <Rows rows={rows} selectedId={id} filter={filter} now={now} />;
  }

  return (
    <div className={classNames(styles.view, id && styles.withPanel)}>
      <section className={styles.list} aria-label="Escalations">
        <div className={styles.toolbar}>
          <FilterTabs filter={filter} counts={counts} />
          <p className={styles.toolbarNote}>
            Questions the Knowledge service could not answer from the help center.
          </p>
        </div>
        {error ? (
          <div className={styles.message}>
            <ErrorState error={error} onRetry={() => void refetch()} />
          </div>
        ) : (
          <>
            <table className={styles.table} aria-busy={isPending}>
              <thead>
                <tr>
                  <th scope="col">Question</th>
                  <th scope="col">Reason</th>
                  <th scope="col" className={styles.ageCell}>
                    Age
                  </th>
                </tr>
              </thead>
              <tbody>{body}</tbody>
            </table>
            {!isPending && rows.length === 0 ? (
              <EmptyState>
                {filter === 'open' ? 'No open escalations.' : 'No resolved escalations yet.'}
              </EmptyState>
            ) : null}
          </>
        )}
      </section>
      {id ? (
        <EscalationPanel
          key={id}
          id={id}
          escalation={selected}
          loading={isPending}
          closeTo={
            filter === 'resolved'
              ? '/knowledge/escalations?status=resolved'
              : '/knowledge/escalations'
          }
          now={now}
        />
      ) : null}
    </div>
  );
}
