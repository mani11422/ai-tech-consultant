import { useQuery } from '@tanstack/react-query';

import { useApi } from '../api/context';
import { serviceLabels, type ServiceName } from '../api/errors';
import { healthServices, type HealthState } from '../api/health';
import { timing } from '../config';
import { StatusDot, type Tone } from '../ui/Badge';
import styles from './HealthDots.module.css';

const display: Record<HealthState | 'checking', { tone: Tone | 'pending'; text: string }> = {
  up: { tone: 'approved', text: 'up' },
  degraded: { tone: 'review', text: 'degraded' },
  down: { tone: 'failed', text: 'down' },
  checking: { tone: 'pending', text: 'checking' },
};

function HealthDot({ service }: { service: ServiceName }) {
  const api = useApi();
  const { data } = useQuery({
    queryKey: ['health', service],
    queryFn: ({ signal }) => api.health[service].check(signal),
    refetchInterval: timing.healthPollMs,
    retry: false,
  });
  const { tone, text } = display[data ?? 'checking'];
  const label = `${serviceLabels[service]} ${text}`;

  return (
    <li className={styles.item} tabIndex={0} aria-label={label}>
      <StatusDot tone={tone} />
      <span className={styles.name} aria-hidden="true">
        {serviceLabels[service]} <span className={styles.state}>{text}</span>
      </span>
    </li>
  );
}

export function HealthDots() {
  return (
    <ul className={styles.list} aria-label="Service health">
      {healthServices.map((service) => (
        <HealthDot key={service} service={service} />
      ))}
    </ul>
  );
}
