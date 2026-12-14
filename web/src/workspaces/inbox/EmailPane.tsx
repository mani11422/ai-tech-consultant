import type { Draft, Email } from '../../api/inbox';
import { Badge } from '../../ui/Badge';
import { ExternalIcon } from '../../ui/icons';
import { EmptyState } from '../../ui/states';
import { formatTimestamp } from '../../ui/time';
import styles from './EmailPane.module.css';
import { kbStatusLabels } from './labels';

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function EarlierMessage({ email }: { email: Email }) {
  return (
    <details className={styles.earlier}>
      <summary className={styles.earlierSummary}>
        <span className={styles.earlierFrom}>{email.from_name}</span>
        <span className={styles.earlierPreview}>{email.preview}</span>
        <span className={styles.earlierDate}>{formatTimestamp(email.received_at)}</span>
      </summary>
      <p className={styles.body}>{email.body}</p>
    </details>
  );
}

function Evidence({ draft }: { draft: Draft | null }) {
  if (!draft) {
    return <EmptyState>Knowledge evidence appears once the email is drafted.</EmptyState>;
  }
  if (draft.kb.length === 0) {
    return <EmptyState>No product questions were sent to Knowledge for this email.</EmptyState>;
  }
  return (
    <ul className={styles.evidence}>
      {draft.kb.map((item) => {
        const status = kbStatusLabels[item.status];
        return (
          <li key={item.question} className={styles.evidenceItem}>
            <div className={styles.evidenceHead}>
              <span className={styles.evidenceQuestion}>{item.question}</span>
              <Badge tone={status.tone}>{status.text}</Badge>
            </div>
            {item.sources.length > 0 ? (
              <ul className={styles.sources}>
                {item.sources.map((source) => (
                  <li key={`${source.url}#${source.section}`}>
                    <a href={source.url} target="_blank" rel="noreferrer" className={styles.source}>
                      {source.title}
                      <ExternalIcon className={styles.externalIcon} />
                    </a>
                    <span className={styles.sourceMeta}>
                      {source.section ? `${source.section} · ` : ''}
                      <span className={styles.domain}>{domainOf(source.url)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function EmailPane({
  email,
  thread,
  draft,
}: {
  email: Email;
  thread: Email[];
  draft: Draft | null;
}) {
  return (
    <article className={styles.pane} aria-label="Email">
      {thread.length > 0 ? (
        <section aria-label="Earlier in this thread" className={styles.thread}>
          {thread.map((earlier) => (
            <EarlierMessage key={earlier.id} email={earlier} />
          ))}
        </section>
      ) : null}
      <header className={styles.header}>
        <h2 className={styles.subject}>{email.subject}</h2>
        <p className={styles.from}>
          <span className={styles.fromName}>{email.from_name}</span>
          <span className={styles.fromEmail}>{email.from_email}</span>
          <span className={styles.date}>{formatTimestamp(email.received_at)}</span>
        </p>
      </header>
      {/* Customer text is untrusted: rendered as plain text, never as HTML. */}
      <p className={styles.body}>{email.body}</p>
      <section aria-label="Knowledge evidence" className={styles.evidenceSection}>
        <h3 className={styles.sectionTitle}>Knowledge evidence</h3>
        <Evidence draft={draft} />
      </section>
    </article>
  );
}
