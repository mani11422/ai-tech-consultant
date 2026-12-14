import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { NavLink, Outlet, useOutletContext } from 'react-router';

import { useApi } from '../../api/context';
import type { QueryResult } from '../../api/knowledge';
import { knowledgeDefaults, timing } from '../../config';
import { classNames } from '../../ui/classNames';
import styles from './KnowledgeLayout.module.css';

export interface AskEntry {
  key: string;
  question: string;
  askedAt: number;
  state: 'pending' | 'done' | 'failed';
  result?: QueryResult;
  error?: unknown;
}

export interface AskSession {
  entries: AskEntry[];
  selected: AskEntry | undefined;
  select: (key: string) => void;
  ask: (question: string) => void;
  retry: (entry: AskEntry) => void;
}

export const escalationsKey = ['knowledge', 'escalations'] as const;

export function useEscalations() {
  const api = useApi();
  return useQuery({
    queryKey: escalationsKey,
    queryFn: ({ signal }) => api.knowledge.listEscalations(signal),
    refetchInterval: timing.escalationsPollMs,
  });
}

// Questions asked in this tab live here, above the tabs, so switching to Escalations and back
// keeps them.
function useAskSession(): AskSession {
  const api = useApi();
  const queryClient = useQueryClient();
  const [entries, setEntries] = useState<AskEntry[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const update = (key: string, patch: Partial<AskEntry>) => {
    setEntries((current) => current.map((e) => (e.key === key ? { ...e, ...patch } : e)));
  };

  const mutation = useMutation({
    mutationFn: ({ question }: { key: string; question: string }) =>
      api.knowledge.query({ question, top_k: knowledgeDefaults.topK }),
    onSuccess: (result, { key }) => {
      update(key, { state: 'done', result, error: undefined });
      if (result.escalation_id) {
        void queryClient.invalidateQueries({ queryKey: escalationsKey });
      }
    },
    onError: (error, { key }) => {
      update(key, { state: 'failed', error });
    },
  });

  const run = (key: string, question: string) => {
    setSelectedKey(key);
    mutation.mutate({ key, question });
  };

  return {
    entries,
    selected: entries.find((e) => e.key === selectedKey),
    select: setSelectedKey,
    ask(question) {
      const key = crypto.randomUUID();
      setEntries((current) => [
        { key, question, askedAt: Date.now(), state: 'pending' },
        ...current,
      ]);
      run(key, question);
    },
    retry(entry) {
      update(entry.key, { state: 'pending', error: undefined });
      run(entry.key, entry.question);
    },
  };
}

export function useAskContext(): AskSession {
  return useOutletContext<AskSession>();
}

export function KnowledgeLayout() {
  const session = useAskSession();
  const escalations = useEscalations();
  const openCount = escalations.data?.filter((e) => e.status === 'open').length;

  const tabClass = ({ isActive }: { isActive: boolean }) =>
    classNames(styles.tab, isActive && styles.tabActive);

  return (
    <div className={styles.layout}>
      <nav className={styles.tabs} aria-label="Knowledge">
        <NavLink to="/knowledge" end className={tabClass}>
          Ask
        </NavLink>
        <NavLink to="/knowledge/escalations" className={tabClass}>
          Escalations
          {openCount ? (
            <span className={styles.count} aria-label={`${String(openCount)} open`}>
              {openCount}
            </span>
          ) : null}
        </NavLink>
      </nav>
      <div className={styles.body}>
        <Outlet context={session} />
      </div>
    </div>
  );
}
