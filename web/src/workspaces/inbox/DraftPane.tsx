import { useMutation } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';

import { useApi } from '../../api/context';
import type {
  Draft,
  EmailDetail,
  Review,
  ReviewAction,
  ReviewInput,
  ReviewResult,
} from '../../api/inbox';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorState, SkeletonLine } from '../../ui/states';
import { formatTimestamp } from '../../ui/time';
import { useShortcut } from '../../ui/useShortcut';
import styles from './DraftPane.module.css';
import {
  categoryLabels,
  flagLabel,
  nextActionLabels,
  riskLabels,
  riskTones,
  statusLabels,
  statusTones,
} from './labels';
import { useAudit, useInvalidateInbox } from './queries';

type Intent = 'reject' | 'escalate';

const reasonLabels: Record<Exclude<ReviewAction, 'approve'>, string> = {
  edit: 'Reason for the edit',
  reject: 'Reason for rejecting',
  escalate: 'What the expert needs to know',
};

function DraftBadges({ draft }: { draft: Draft }) {
  return (
    <div className={styles.badges}>
      <Badge tone="neutral">{categoryLabels[draft.category]}</Badge>
      <Badge tone={riskTones[draft.risk]}>{riskLabels[draft.risk]}</Badge>
    </div>
  );
}

function Warnings({ draft }: { draft: Draft }) {
  return (
    <>
      {draft.status === 'kb_unavailable' ? (
        <p className={styles.banner} role="status">
          Knowledge service unavailable. This draft contains no product answers; review before
          sending.
        </p>
      ) : null}
      {draft.requires_human_reasons.length > 0 || draft.policy_flags.length > 0 ? (
        <ul className={styles.warnings} aria-label="Needs attention">
          {draft.requires_human_reasons.map((reason) => (
            <li key={reason} className={styles.warning}>
              <span className={styles.warningLabel}>Needs a person</span>
              {reason}
            </li>
          ))}
          {draft.policy_flags.map((flag) => (
            <li key={`${flag.kind}:${flag.excerpt}`} className={styles.warning}>
              <span className={styles.warningLabel}>{flagLabel(flag.kind)}</span>
              <q className={styles.excerpt}>{flag.excerpt}</q>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function DraftMeta({ draft }: { draft: Draft }) {
  return (
    <dl className={styles.meta}>
      <div>
        <dt>next</dt>
        <dd>
          {nextActionLabels[draft.next_action]}
          {draft.follow_up_date ? ` by ${draft.follow_up_date}` : ''}
        </dd>
      </div>
      <div>
        <dt>model</dt>
        <dd>{draft.model}</dd>
      </div>
      <div>
        <dt>prompt</dt>
        <dd>{draft.prompt_version}</dd>
      </div>
      <div>
        <dt>latency</dt>
        <dd>{draft.latency_ms.toLocaleString('en-US')} ms</dd>
      </div>
    </dl>
  );
}

function ReviewEditor({
  emailId,
  draft,
  reviewer,
  onReviewed,
}: {
  emailId: string;
  draft: Draft;
  reviewer: string;
  onReviewed: (result: ReviewResult) => void;
}) {
  const api = useApi();
  const invalidate = useInvalidateInbox();
  const [text, setText] = useState(draft.reply);
  const [reason, setReason] = useState('');
  const [intent, setIntent] = useState<Intent | null>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const ids = { editor: useId(), reason: useId() };

  const review = useMutation({
    mutationFn: (input: ReviewInput) => api.inbox.reviewDraft(draft.id, input),
    onSuccess: async (result) => {
      await invalidate();
      onReviewed(result);
    },
  });

  const changed = text !== draft.reply;
  const reasonFor: Exclude<ReviewAction, 'approve'> | null = intent ?? (changed ? 'edit' : null);
  const hasReviewer = reviewer.trim() !== '';
  const hasReason = reason.trim() !== '';
  const busy = review.isPending;

  const submit = (action: ReviewAction) => {
    const base = { action, reviewer: reviewer.trim() };
    if (action === 'approve') review.mutate(base);
    else if (action === 'edit') review.mutate({ ...base, final_text: text, reason: reason.trim() });
    else review.mutate({ ...base, reason: reason.trim() });
  };

  const choose = (next: Intent) => {
    setIntent(next);
    requestAnimationFrame(() => reasonRef.current?.focus());
  };

  const canApprove = hasReviewer && !changed && intent === null && !busy;
  useShortcut(
    'a',
    () => {
      submit('approve');
    },
    canApprove,
  );
  useShortcut('e', () => editorRef.current?.focus());

  return (
    <div className={styles.editorBlock}>
      <label htmlFor={ids.editor} className={styles.label}>
        Reply <span className={styles.labelHint}>draft, not sent until approved</span>
      </label>
      <textarea
        ref={editorRef}
        id={ids.editor}
        className={styles.editor}
        value={text}
        readOnly={busy}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      {changed ? (
        <button
          type="button"
          className={styles.revert}
          onClick={() => {
            setText(draft.reply);
          }}
        >
          Undo changes
        </button>
      ) : null}

      {reasonFor ? (
        <div className={styles.reasonBlock}>
          <label htmlFor={ids.reason} className={styles.label}>
            {reasonLabels[reasonFor]} <span className={styles.required}>required</span>
          </label>
          <textarea
            ref={reasonRef}
            id={ids.reason}
            className={styles.reason}
            rows={2}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
        </div>
      ) : null}

      {review.error ? <ErrorState error={review.error} /> : null}
      {!hasReviewer ? (
        <p className={styles.hint}>Enter your name under "Reviewing as" to review.</p>
      ) : null}

      {intent ? (
        <div className={styles.actions}>
          <Button
            variant="primary"
            disabled={!hasReviewer || !hasReason || busy}
            onClick={() => {
              submit(intent);
            }}
          >
            {intent === 'reject' ? 'Reject draft' : 'Send to expert'}
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setIntent(null);
            }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <div className={styles.actions}>
          <Button
            variant={changed ? 'secondary' : 'primary'}
            disabled={!canApprove}
            title={changed ? 'The text was changed. Use Edit and send.' : undefined}
            aria-keyshortcuts="a"
            onClick={() => {
              submit('approve');
            }}
          >
            Approve and send <kbd aria-hidden="true">a</kbd>
          </Button>
          <Button
            variant={changed ? 'primary' : 'secondary'}
            disabled={!changed || !hasReason || !hasReviewer || busy}
            aria-keyshortcuts="e"
            onClick={() => {
              submit('edit');
            }}
          >
            Edit and send <kbd aria-hidden="true">e</kbd>
          </Button>
          <span className={styles.spacer} />
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              choose('reject');
            }}
          >
            Reject
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              choose('escalate');
            }}
          >
            Needs expert
          </Button>
        </div>
      )}
      <span className="visually-hidden" aria-live="polite">
        {busy ? `Sending ${emailId}` : ''}
      </span>
    </div>
  );
}

function ClosedReview({ review, draft }: { review: Review; draft: Draft | null }) {
  const verb = {
    approve: 'Approved',
    edit: 'Edited and sent',
    reject: 'Rejected',
    escalate: 'Sent to an expert',
  }[review.action];
  return (
    <div className={styles.closed}>
      <p className={styles.closedLine}>
        {verb} by {review.reviewer}
        <span className={styles.closedAt}>{formatTimestamp(review.at)}</span>
      </p>
      {review.reason ? <p className={styles.closedReason}>{review.reason}</p> : null}
      {review.final_text ? (
        <>
          <h3 className={styles.label}>Sent reply</h3>
          <p className={styles.sentText}>{review.final_text}</p>
        </>
      ) : null}
      {draft && review.action !== 'approve' ? (
        <details className={styles.original}>
          <summary>Original draft</summary>
          <p className={styles.sentText}>{draft.reply}</p>
        </details>
      ) : null}
    </div>
  );
}

function AuditLog({ emailId }: { emailId: string }) {
  const [open, setOpen] = useState(false);
  const audit = useAudit(emailId, open);
  return (
    <details
      className={styles.audit}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary className={styles.auditSummary}>History</summary>
      {audit.isPending ? (
        <div className={styles.auditSkeleton}>
          <SkeletonLine width="70%" />
          <SkeletonLine width="55%" />
        </div>
      ) : audit.error ? (
        <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />
      ) : (
        <ol className={styles.auditList}>
          {audit.data.map((entry, i) => (
            <li key={i}>
              <span className={styles.auditAt}>{formatTimestamp(entry.at)}</span>
              <span>
                <span className={styles.auditEvent}>{entry.event.replaceAll('_', ' ')}</span>
                {' by '}
                {entry.actor}
                {entry.detail ? <span className={styles.auditDetail}>{entry.detail}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

function NotDrafted({ emailId }: { emailId: string }) {
  const api = useApi();
  const invalidate = useInvalidateInbox();
  const process = useMutation({
    mutationFn: () => api.inbox.processEmail(emailId),
    onSuccess: () => invalidate(),
  });
  if (process.isPending || process.isSuccess) {
    return (
      <div className={styles.skeleton} aria-busy="true" aria-label="Drafting">
        <SkeletonLine width="40%" />
        <SkeletonLine width="95%" />
        <SkeletonLine width="90%" />
        <SkeletonLine width="70%" />
      </div>
    );
  }
  return (
    <div className={styles.notDrafted}>
      <EmptyState>Not drafted yet.</EmptyState>
      {process.error ? (
        <ErrorState
          error={process.error}
          onRetry={() => {
            process.mutate();
          }}
        />
      ) : null}
      <Button
        variant="primary"
        onClick={() => {
          process.mutate();
        }}
      >
        Draft reply
      </Button>
    </div>
  );
}

export function DraftPane({
  detail,
  reviewer,
  onReviewed,
}: {
  detail: EmailDetail;
  reviewer: string;
  onReviewed: (result: ReviewResult) => void;
}) {
  const { email, draft, review } = detail;
  return (
    <aside className={styles.pane} aria-label="Draft">
      <header className={styles.header}>
        <h2 className={styles.title}>Draft</h2>
        <Badge tone={statusTones[email.status]}>{statusLabels[email.status]}</Badge>
      </header>
      <div className={styles.content}>
        {draft ? (
          <>
            <DraftBadges draft={draft} />
            <p className={styles.summary}>{draft.summary}</p>
          </>
        ) : null}
        {review ? (
          <ClosedReview review={review} draft={draft} />
        ) : draft ? (
          <>
            <Warnings draft={draft} />
            <ReviewEditor
              key={draft.id}
              emailId={email.id}
              draft={draft}
              reviewer={reviewer}
              onReviewed={onReviewed}
            />
          </>
        ) : (
          <NotDrafted emailId={email.id} />
        )}
        {draft ? <DraftMeta draft={draft} /> : null}
        <AuditLog emailId={email.id} />
      </div>
    </aside>
  );
}

export function DraftPaneSkeleton() {
  return (
    <aside className={styles.pane} aria-label="Loading draft" aria-busy="true">
      <header className={styles.header}>
        <h2 className={styles.title}>Draft</h2>
      </header>
      <div className={styles.skeleton}>
        <SkeletonLine width="35%" />
        <SkeletonLine width="90%" />
        <SkeletonLine width="100%" style={{ height: 'var(--space-10)' }} />
        <SkeletonLine width="80%" />
      </div>
    </aside>
  );
}
