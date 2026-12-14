import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../../api/context';
import { timing } from '../../config';

export const inboxKeys = {
  all: ['inbox'] as const,
  emails: ['inbox', 'emails'] as const,
  email: (id: string) => ['inbox', 'email', id] as const,
  audit: (id: string) => ['inbox', 'audit', id] as const,
  autonomy: ['inbox', 'autonomy'] as const,
};

// The list is fetched whole and filtered here, so the filter tabs can show counts without a
// request per tab.
export function useEmails() {
  const api = useApi();
  return useQuery({
    queryKey: inboxKeys.emails,
    queryFn: ({ signal }) => api.inbox.listEmails(undefined, signal),
    refetchInterval: timing.inboxPollMs,
  });
}

export function useEmail(id: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: inboxKeys.email(id ?? ''),
    queryFn: ({ signal }) => api.inbox.getEmail(id ?? '', signal),
    enabled: id !== undefined,
  });
}

export function useAudit(id: string, enabled: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: inboxKeys.audit(id),
    queryFn: ({ signal }) => api.inbox.getAudit(id, signal),
    enabled,
  });
}

export function useAutonomy() {
  const api = useApi();
  return useQuery({
    queryKey: inboxKeys.autonomy,
    queryFn: ({ signal }) => api.inbox.listAutonomy(signal),
  });
}

export function useInvalidateInbox() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: inboxKeys.all });
}
