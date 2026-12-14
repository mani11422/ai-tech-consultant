import { NavLink, useNavigate, useParams, useSearchParams } from 'react-router';

import type { ProjectDetail } from '../../api/scoping';
import { Badge } from '../../ui/Badge';
import { classNames } from '../../ui/classNames';
import { EmptyState, ErrorState, SkeletonLine } from '../../ui/states';
import { Approval } from './Approval';
import { ChangesTab } from './ChangesTab';
import { EstimateTab } from './EstimateTab';
import { HistoryTab } from './HistoryTab';
import { tabs, type TabId } from './labels';
import { Meetings } from './Meetings';
import { ProposalTab } from './ProposalTab';
import { useProject, useVersion } from './queries';
import { RequirementsTab } from './RequirementsTab';
import styles from './scopes.module.css';

function Loading() {
  return (
    <div className={styles.page} aria-busy="true" aria-label="Loading scope">
      <SkeletonLine width="40%" />
      <SkeletonLine width="70%" />
      <SkeletonLine width="55%" />
    </div>
  );
}

interface VersionPanelProps {
  detail: ProjectDetail;
  number: number;
  tab: TabId;
}

function VersionPanel({ detail, number, tab }: VersionPanelProps) {
  const projectId = detail.project.id;
  const version = useVersion(projectId, number);

  if (version.isPending) return <Loading />;
  if (version.isError) {
    return (
      <ErrorState
        error={version.error}
        onRetry={() => {
          void version.refetch();
        }}
      />
    );
  }
  const { data } = version;
  return (
    <>
      <div className={styles.row}>
        <span className={styles.heading}>Version {data.number}</span>
        <Badge tone={data.status === 'approved' ? 'approved' : 'review'}>{data.status}</Badge>
      </div>
      <Approval key={data.number} projectId={projectId} version={data} />
      {data.consistency_issues.length > 0 ? (
        <ul className={styles.issues} aria-label="Consistency issues">
          {data.consistency_issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      ) : null}
      <nav className={styles.tabs} aria-label="Scope">
        {tabs.map(({ id, label }) => (
          <NavLink
            key={id}
            to={`/scopes/${projectId}/${id}?v=${String(number)}`}
            className={classNames(styles.tab, id === tab && styles.tabActive)}
          >
            {label}
          </NavLink>
        ))}
      </nav>
      {tab === 'requirements' ? <RequirementsTab version={data} /> : null}
      {tab === 'estimate' ? <EstimateTab version={data} /> : null}
      {tab === 'proposal' ? <ProposalTab markdown={data.proposal_md} /> : null}
      {tab === 'changes' ? <ChangesTab changes={data.changes} /> : null}
      {tab === 'history' ? <HistoryTab detail={detail} /> : null}
    </>
  );
}

export function ProjectView() {
  const { projectId = '', tab } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const project = useProject(projectId);

  if (project.isPending) return <Loading />;
  if (project.isError) {
    return (
      <div className={styles.page}>
        <ErrorState
          error={project.error}
          onRetry={() => {
            void project.refetch();
          }}
        />
      </div>
    );
  }
  const detail = project.data;
  const active = tabs.find((t) => t.id === tab)?.id ?? 'requirements';
  const asked = Number(search.get('v'));
  const number =
    detail.versions.find((v) => v.number === asked)?.number ?? detail.project.latest_version;

  return (
    <div className={styles.page}>
      <h2 className={styles.title}>{detail.project.name}</h2>
      <Meetings
        detail={detail}
        onDrafted={(drafted) => {
          void navigate(`/scopes/${projectId}/requirements?v=${String(drafted)}`);
        }}
      />
      {number === null ? (
        <EmptyState>No scope yet. Draft one from a meeting above.</EmptyState>
      ) : (
        <VersionPanel detail={detail} number={number} tab={active} />
      )}
    </div>
  );
}
