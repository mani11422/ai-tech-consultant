import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type SubmitEvent } from 'react';
import { Link } from 'react-router';

import { useApi } from '../../api/context';
import type { Escalation } from '../../api/knowledge';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { CloseIcon } from '../../ui/icons';
import { EmptyState, ErrorState, SkeletonLine } from '../../ui/states';
import { formatAgo, formatTimestamp } from './age';
import styles from './EscalationPanel.module.css';
import { escalationsKey } from './KnowledgeLayout';

interface PanelProps {
  id: string;
  escalation: Escalation | undefined;
  loading: boolean;
  closeTo: string;
  now: number;
}

function ResolveForm({ escalation }: { escalation: Escalation }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [answer, setAnswer] = useState('');
  const [expert, setExpert] = useState('');
  const [appliesGenerally, setAppliesGenerally] = useState(true);
  const ids = { answer: useId(), expert: useId(), general: useId(), generalHint: useId() };

  const resolve = useMutation({
    mutationFn: () =>
      api.knowledge.resolveEscalation(escalation.id, {
        answer: answer.trim(),
        expert: expert.trim(),
        applies_generally: appliesGenerally,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: escalationsKey }),
  });

  const ready = answer.trim() !== '' && expert.trim() !== '';
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (ready && !resolve.isPending) {
      resolve.mutate();
    }
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <label htmlFor={ids.answer} className={styles.label}>
        Expert answer
      </label>
      <textarea
        id={ids.answer}
        className={styles.textarea}
        rows={9}
        placeholder="Write the answer the customer should get. Plain text; name the admin menu path where it helps."
        value={answer}
        onChange={(event) => {
          setAnswer(event.target.value);
        }}
      />

      <label htmlFor={ids.expert} className={styles.label}>
        Answered by
      </label>
      <input
        id={ids.expert}
        className={styles.input}
        placeholder="Your name"
        autoComplete="name"
        value={expert}
        onChange={(event) => {
          setExpert(event.target.value);
        }}
      />

      <div className={styles.toggleRow}>
        <input
          id={ids.general}
          type="checkbox"
          role="switch"
          className={styles.switch}
          checked={appliesGenerally}
          aria-describedby={ids.generalHint}
          onChange={(event) => {
            setAppliesGenerally(event.target.checked);
          }}
        />
        <div>
          <label htmlFor={ids.general} className={styles.toggleLabel}>
            Applies generally
          </label>
          <p id={ids.generalHint} className={styles.toggleHint}>
            {appliesGenerally
              ? 'Reuse this answer for similar questions, not only this one.'
              : 'Use this answer for this question only.'}
          </p>
        </div>
      </div>

      {resolve.error ? (
        <ErrorState
          error={resolve.error}
          onRetry={() => {
            resolve.mutate();
          }}
        />
      ) : null}

      <div className={styles.actions}>
        <Button variant="primary" type="submit" disabled={!ready || resolve.isPending}>
          {resolve.isPending ? 'Resolving' : 'Resolve escalation'}
        </Button>
      </div>
    </form>
  );
}

export function EscalationPanel({ id, escalation, loading, closeTo, now }: PanelProps) {
  let content;
  if (loading) {
    content = (
      <div className={styles.skeleton} aria-busy="true">
        <SkeletonLine width="90%" />
        <SkeletonLine width="70%" />
        <SkeletonLine width="40%" style={{ marginTop: 'var(--space-3)' }} />
      </div>
    );
  } else if (!escalation) {
    content = <EmptyState>No escalation with id {id}. It may have been removed.</EmptyState>;
  } else {
    content = (
      <>
        <dl className={styles.facts}>
          <dt>Question</dt>
          <dd className={styles.question}>{escalation.question}</dd>
          <dt>Reason</dt>
          <dd>{escalation.reason}</dd>
          <dt>Created</dt>
          <dd className={styles.mono}>
            {formatTimestamp(escalation.created_at)}
            <span className={styles.age}> · {formatAgo(escalation.created_at, now)}</span>
          </dd>
        </dl>
        {escalation.status === 'open' ? (
          <ResolveForm escalation={escalation} />
        ) : (
          <p className={styles.resolvedNote}>
            Resolved. The expert answer is stored by the Knowledge service.
          </p>
        )}
      </>
    );
  }

  return (
    <aside className={styles.panel} aria-label={`Escalation ${id}`}>
      <header className={styles.header}>
        <span className={styles.id}>{id}</span>
        {escalation ? (
          <Badge tone={escalation.status === 'open' ? 'failed' : 'approved'}>
            {escalation.status === 'open' ? 'Open' : 'Resolved'}
          </Badge>
        ) : null}
        <Link to={closeTo} className={styles.close} aria-label="Close panel">
          <CloseIcon />
        </Link>
      </header>
      <div className={styles.content}>{content}</div>
    </aside>
  );
}
