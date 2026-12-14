import { Link } from 'react-router';

import { EmptyState, ErrorState, SkeletonLine } from '../../ui/states';
import { useProjects } from './queries';
import styles from './scopes.module.css';

const versionLabel = (number: number | null) => (number === null ? 'none' : `v${String(number)}`);

export function ProjectList() {
  const projects = useProjects();

  if (projects.isPending) {
    return (
      <div className={styles.page} aria-busy="true" aria-label="Loading projects">
        <SkeletonLine width="40%" />
        <SkeletonLine width="60%" />
      </div>
    );
  }
  if (projects.isError) {
    return (
      <div className={styles.page}>
        <ErrorState
          error={projects.error}
          onRetry={() => {
            void projects.refetch();
          }}
        />
      </div>
    );
  }
  if (projects.data.length === 0) {
    return <EmptyState>No projects yet.</EmptyState>;
  }
  return (
    <div className={styles.page}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Project</th>
            <th>Client</th>
            <th>Latest version</th>
            <th>Approved version</th>
          </tr>
        </thead>
        <tbody>
          {projects.data.map((project) => (
            <tr key={project.id}>
              <td>
                <Link to={`/scopes/${project.id}`}>{project.name}</Link>
              </td>
              <td>{project.client}</td>
              <td className={styles.mono}>{versionLabel(project.latest_version)}</td>
              <td className={styles.mono}>{versionLabel(project.approved_version)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
