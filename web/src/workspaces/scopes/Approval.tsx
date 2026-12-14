import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../../api/context';
import type { Version } from '../../api/scoping';
import { Button } from '../../ui/Button';
import { ErrorState } from '../../ui/states';
import { formatTimestamp } from '../../ui/time';
import { useReviewer } from '../../ui/useReviewer';
import { scopingKeys } from './queries';
import styles from './scopes.module.css';

export function Approval({ projectId, version }: { projectId: string; version: Version }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [reviewer, setReviewer] = useReviewer();
  const approve = useMutation({
    mutationFn: () => api.scoping.approve(projectId, version.number, reviewer.trim()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: scopingKeys.all }),
  });
  const send = useMutation({
    mutationFn: () => api.scoping.send(projectId, version.number),
  });
  const approved = version.status === 'approved';
  const failure = approve.error ?? send.error;

  return (
    <div className={styles.approval}>
      <label className={styles.row}>
        <span className={styles.note}>Reviewing as</span>
        <input
          className={styles.input}
          value={reviewer}
          placeholder="Your name"
          onChange={(event) => {
            setReviewer(event.target.value);
          }}
        />
      </label>
      <Button
        variant="primary"
        disabled={approved || !reviewer.trim() || approve.isPending}
        onClick={() => {
          approve.mutate();
        }}
      >
        {approved ? 'Approved' : 'Approve'}
      </Button>
      <Button
        disabled={!approved || send.isPending || send.isSuccess}
        onClick={() => {
          send.mutate();
        }}
      >
        Send proposal
      </Button>
      {send.data ? (
        <span role="status" className={styles.note}>
          Written to the outbox {formatTimestamp(send.data.sent_at)}. No real email is sent.
        </span>
      ) : null}
      {failure ? <ErrorState error={failure} /> : null}
    </div>
  );
}
