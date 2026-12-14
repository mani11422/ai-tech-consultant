export interface ApiBases {
  knowledge: string;
  inbox: string;
  scoping: string;
}

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`${name} is not set; see .env.example`);
  }
  return value.replace(/\/$/, '');
}

export const apiBases: ApiBases = {
  knowledge: required('VITE_KNOWLEDGE_API_BASE', import.meta.env.VITE_KNOWLEDGE_API_BASE),
  inbox: required('VITE_INBOX_API_BASE', import.meta.env.VITE_INBOX_API_BASE),
  scoping: required('VITE_SCOPING_API_BASE', import.meta.env.VITE_SCOPING_API_BASE),
};

export const useMocks = import.meta.env.VITE_USE_MOCKS === 'true';

// Lets the mock layer demonstrate the passcode gate; empty means the mocks never ask.
export const mockPasscode = import.meta.env.VITE_MOCK_PASSCODE ?? '';

export const timing = {
  healthPollMs: 15_000,
  escalationsPollMs: 30_000,
  inboxPollMs: 30_000,
  // Health is checked often, so a slow service should read as down rather than hang the dot.
  healthTimeoutMs: 4_000,
  requestTimeoutMs: 60_000,
  // Submitting a meeting runs every scoping agent; the contract asks for at least five minutes.
  pipelineTimeoutMs: 300_000,
  clockTickMs: 60_000,
} as const;

// Close to what a retrieval plus answer call takes, so loading states get exercised.
export const mockLatencyMs = { min: 600, max: 1600 } as const;

export const knowledgeDefaults = {
  topK: 6,
} as const;
