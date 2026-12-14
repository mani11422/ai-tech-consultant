import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../../api/context';
import type { MeetingSummary, ProjectDetail } from '../../api/scoping';
import { Button } from '../../ui/Button';
import { ErrorState } from '../../ui/states';
import { scopingKeys } from './queries';
import styles from './scopes.module.css';

// The rules of POST .../meetings in docs/api/scoping.md, shown before the user hits them.
function action(detail: ProjectDetail, meeting: MeetingSummary) {
  const used = detail.versions.some((v) => v.from_meeting_id === meeting.id);
  if (detail.versions.length === 0) return { label: 'Draft scope', blocked: false };
  if (detail.project.approved_version === null) {
    return { label: used ? 'Draft again' : 'Run follow-up', blocked: !used };
  }
  return { label: used ? 'Run again' : 'Run follow-up', blocked: false };
}

interface MeetingsProps {
  detail: ProjectDetail;
  onDrafted: (version: number) => void;
}

export function Meetings({ detail, onDrafted }: MeetingsProps) {
  const api = useApi();
  const queryClient = useQueryClient();
  const projectId = detail.project.id;
  const draft = useMutation({
    mutationFn: async (meetingId: string) => {
      const { title, date, transcript } = await api.scoping.getMeeting(projectId, meetingId);
      return api.scoping.addMeeting(projectId, { title, date, transcript });
    },
    onSuccess: async (version) => {
      await queryClient.invalidateQueries({ queryKey: scopingKeys.all });
      onDrafted(version.number);
    },
  });
  const blockedSome = detail.meetings.some((m) => action(detail, m).blocked);

  return (
    <section aria-label="Meetings" className={styles.meetings}>
      <ul className={styles.list}>
        {detail.meetings.map((meeting) => {
          const { label, blocked } = action(detail, meeting);
          return (
            <li key={meeting.id} className={styles.row}>
              <span className={styles.mono}>{meeting.date}</span>
              <span className={styles.grow}>{meeting.title}</span>
              <Button
                disabled={blocked || draft.isPending}
                onClick={() => {
                  draft.mutate(meeting.id);
                }}
              >
                {label}
              </Button>
            </li>
          );
        })}
      </ul>
      {blockedSome ? (
        <p className={styles.note}>Approve a version before running a follow-up meeting.</p>
      ) : null}
      {draft.isPending ? (
        <p role="status" className={styles.note}>
          Reading the transcript. With a real model this takes a few minutes.
        </p>
      ) : null}
      {draft.isError ? <ErrorState error={draft.error} /> : null}
    </section>
  );
}
