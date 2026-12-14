import { createContext, useContext, type ReactNode } from 'react';

import { apiBases, timing } from '../config';
import type { ServiceName } from './errors';
import { createHealthClient, type HealthClient } from './health';
import type { Transport } from './http';
import { createInboxClient, type InboxClient } from './inbox';
import { createKnowledgeClient, type KnowledgeClient } from './knowledge';
import { createScopingClient, type ScopingClient } from './scoping';

export interface Api {
  knowledge: KnowledgeClient;
  inbox: InboxClient;
  scoping: ScopingClient;
  health: Record<ServiceName, HealthClient>;
}

export function createApi(transport: Transport): Api {
  const endpoint = (service: ServiceName, timeoutMs: number) => ({
    service,
    base: apiBases[service],
    transport,
    timeoutMs,
  });
  return {
    knowledge: createKnowledgeClient(endpoint('knowledge', timing.requestTimeoutMs)),
    inbox: createInboxClient(endpoint('inbox', timing.requestTimeoutMs)),
    scoping: createScopingClient(
      endpoint('scoping', timing.requestTimeoutMs),
      endpoint('scoping', timing.pipelineTimeoutMs),
    ),
    health: {
      knowledge: createHealthClient(endpoint('knowledge', timing.healthTimeoutMs)),
      inbox: createHealthClient(endpoint('inbox', timing.healthTimeoutMs)),
      scoping: createHealthClient(endpoint('scoping', timing.healthTimeoutMs)),
    },
  };
}

const ApiContext = createContext<Api | null>(null);

export function ApiProvider({ api, children }: { api: Api; children: ReactNode }) {
  return <ApiContext value={api}>{children}</ApiContext>;
}

export function useApi(): Api {
  const api = useContext(ApiContext);
  if (!api) {
    throw new Error('useApi must be used inside <ApiProvider>');
  }
  return api;
}
