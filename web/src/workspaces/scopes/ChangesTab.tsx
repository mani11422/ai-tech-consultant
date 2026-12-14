import type { Changes } from '../../api/scoping';
import { EmptyState } from '../../ui/states';
import styles from './scopes.module.css';

interface Item {
  id: string | null;
  description: string;
  reason: string;
}

function Group({ title, items }: { title: string; items: Item[] }) {
  return (
    <section aria-label={title}>
      <h3 className={styles.heading}>
        {title} <span className={styles.mono}>{items.length}</span>
      </h3>
      <ul className={styles.list}>
        {items.map((item) => (
          <li key={`${item.id ?? ''}:${item.description}`} className={styles.item}>
            <span className={styles.mono}>{item.id}</span> {item.description}
            <p className={styles.note}>{item.reason}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ChangesTab({ changes }: { changes: Changes | null }) {
  if (!changes) {
    return <EmptyState>This is a first scope, so there is nothing to compare it with.</EmptyState>;
  }
  const modified = changes.modified.map((m) => ({
    id: m.id,
    description: `Was: ${m.before} Now: ${m.after}`,
    reason: m.reason,
  }));
  return (
    <>
      <p className={styles.note}>Compared with approved version {changes.baseline_version}.</p>
      <Group title="Added" items={changes.added} />
      <Group title="Removed" items={changes.removed} />
      <Group title="Modified" items={modified} />
      <Group title="Out of scope" items={changes.out_of_scope} />
      <Group title="Unresolved" items={changes.unresolved} />
    </>
  );
}
