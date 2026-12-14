import { Link } from 'react-router';

import type { ProjectDetail } from '../../api/scoping';
import { Badge } from '../../ui/Badge';
import { formatTimestamp } from '../../ui/time';
import styles from './scopes.module.css';

export function HistoryTab({ detail }: { detail: ProjectDetail }) {
  const meetings = new Map(detail.meetings.map((m) => [m.id, m.title]));
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Version</th>
          <th>From meeting</th>
          <th>Created</th>
          <th>Status</th>
          <th>Approved</th>
        </tr>
      </thead>
      <tbody>
        {[...detail.versions].reverse().map((version) => (
          <tr key={version.number}>
            <td>
              <Link to={`/scopes/${detail.project.id}/requirements?v=${String(version.number)}`}>
                Open v{version.number}
              </Link>
            </td>
            <td>{meetings.get(version.from_meeting_id) ?? version.from_meeting_id}</td>
            <td className={styles.mono}>{formatTimestamp(version.created_at)}</td>
            <td>
              <Badge tone={version.status === 'approved' ? 'approved' : 'review'}>
                {version.status}
              </Badge>
            </td>
            <td>
              {version.approved_by && version.approved_at
                ? `${version.approved_by}, ${formatTimestamp(version.approved_at)}`
                : 'Not yet'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
