import type { Requirement, Version } from '../../api/scoping';
import { Badge } from '../../ui/Badge';
import { EmptyState } from '../../ui/states';
import { feasibilityLabels, feasibilityTones } from './labels';
import styles from './scopes.module.css';

function Source({ requirement }: { requirement: Requirement }) {
  if (!requirement.quote) return <p className={styles.note}>No source line in the transcript.</p>;
  return (
    <blockquote className={styles.quote}>
      <span className={styles.mono}>{requirement.timestamp}</span> {requirement.quote}{' '}
      {requirement.quote_verified ? null : <Badge tone="review">Quote not verified</Badge>}
    </blockquote>
  );
}

export function RequirementsTab({ version }: { version: Version }) {
  if (version.requirements.length === 0) {
    return <EmptyState>No requirements were found in this meeting.</EmptyState>;
  }
  return (
    <ul className={styles.list} aria-label="Requirements">
      {version.requirements.map((requirement) => (
        <li key={requirement.id} className={styles.item}>
          <div className={styles.row}>
            <span className={styles.mono}>{requirement.id}</span>
            <span className={styles.grow}>{requirement.description}</span>
            <Badge tone="neutral">{requirement.type}</Badge>
            {requirement.status === 'confirmed' ? null : (
              <Badge tone="review">{requirement.status}</Badge>
            )}
            <Badge tone={feasibilityTones[requirement.feasibility]}>
              {feasibilityLabels[requirement.feasibility]}
            </Badge>
          </div>
          <Source requirement={requirement} />
          <p className={styles.note}>
            {requirement.priority} priority. {requirement.feasibility_note}{' '}
            {requirement.kb_sources.map((source) => (
              <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
                {source.title}
              </a>
            ))}
          </p>
        </li>
      ))}
    </ul>
  );
}
