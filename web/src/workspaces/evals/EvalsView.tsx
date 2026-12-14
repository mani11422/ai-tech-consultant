import { z } from 'zod';

import { Badge } from '../../ui/Badge';
import { EmptyState } from '../../ui/states';
import { formatTimestamp } from '../../ui/time';
import styles from '../scopes/scopes.module.css';

const metricSchema = z.object({
  variant: z.string(),
  metric: z.string(),
  value: z.union([z.number(), z.string()]).nullable(),
  unit: z.string().nullish(),
  n: z.number().nullish(),
});

const summarySchema = z.object({
  generated_at: z.string(),
  commit: z.string(),
  suites: z.array(
    z.object({
      name: z.string(),
      title: z.string(),
      status: z.enum(['ran', 'skipped', 'failed']),
      reason: z.string().nullish(),
      metrics: z.array(metricSchema),
      notes: z.array(z.string()),
    }),
  ),
});

type Suite = z.infer<typeof summarySchema>['suites'][number];

// A glob rather than an import, so the build still works before `npm run eval` has ever run.
const found = import.meta.glob('../../../../evals/summary.json', {
  eager: true,
  import: 'default',
});

function Metrics({ metrics }: { metrics: Suite['metrics'] }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Variant</th>
          <th>Metric</th>
          <th className={styles.hours}>Value</th>
          <th>Unit</th>
          <th className={styles.hours}>n</th>
        </tr>
      </thead>
      <tbody>
        {metrics.map((m) => (
          <tr key={`${m.variant}:${m.metric}`}>
            <td>{m.variant}</td>
            <td>{m.metric}</td>
            <td className={styles.hours}>{m.value ?? 'none'}</td>
            <td>{m.unit}</td>
            <td className={styles.hours}>{m.n}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function EvalsView({ summary = Object.values(found)[0] }: { summary?: unknown }) {
  if (summary === undefined) {
    return (
      <EmptyState>
        No eval results yet. Run <code>npm run eval</code> to write evals/summary.json.
      </EmptyState>
    );
  }
  const parsed = summarySchema.safeParse(summary);
  if (!parsed.success) {
    return <EmptyState>evals/summary.json is not in a format this screen understands.</EmptyState>;
  }
  const { generated_at, commit, suites } = parsed.data;

  return (
    <div className={styles.page}>
      <p className={styles.note}>
        Run {formatTimestamp(generated_at)} at commit <span className={styles.mono}>{commit}</span>.
      </p>
      {suites.map((suite) => (
        <section key={suite.name} aria-label={suite.title}>
          <div className={styles.row}>
            <h2 className={styles.heading}>{suite.title}</h2>
            {suite.status === 'ran' ? null : (
              <Badge tone={suite.status === 'failed' ? 'failed' : 'neutral'}>{suite.status}</Badge>
            )}
          </div>
          {suite.status === 'ran' ? (
            <Metrics metrics={suite.metrics} />
          ) : (
            <p className={styles.note}>{suite.reason}</p>
          )}
          {suite.notes.map((note) => (
            <p key={note} className={styles.note}>
              {note}
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}
