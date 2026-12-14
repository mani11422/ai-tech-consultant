import type { Version } from '../../api/scoping';
import { EmptyState } from '../../ui/states';
import styles from './scopes.module.css';

export function EstimateTab({ version }: { version: Version }) {
  const { tasks, totals, buffer_pct } = version.estimate;
  if (tasks.length === 0) return <EmptyState>Nothing has been estimated yet.</EmptyState>;

  return (
    <>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Task</th>
            <th className={styles.hours}>Low</th>
            <th className={styles.hours}>Likely</th>
            <th className={styles.hours}>High</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={`${task.deliverable_id}:${task.task}`}>
              <td>
                <span className={styles.mono}>{task.deliverable_id}</span> {task.task}
                <p className={styles.note}>{task.reasoning}</p>
              </td>
              <td className={styles.hours}>{task.low}</td>
              <td className={styles.hours}>{task.likely}</td>
              <td className={styles.hours}>{task.high}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total hours</th>
            <td className={styles.hours}>{totals.low}</td>
            <td className={styles.hours}>{totals.likely}</td>
            <td className={styles.hours}>{totals.high}</td>
          </tr>
        </tfoot>
      </table>
      <p className={styles.note}>
        Person-hours. A {buffer_pct}% risk buffer is applied to the price in the proposal.
      </p>
    </>
  );
}
