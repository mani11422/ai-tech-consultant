import reference from '../../../evals/datasets/scope_reference.json';
import transcriptA from '../../../services/scoping/transcripts/meeting_a.md?raw';
import transcriptB from '../../../services/scoping/transcripts/meeting_b.md?raw';
import transcriptC from '../../../services/scoping/transcripts/meeting_c.md?raw';
import type { Changes, Meeting, Project, Requirement, Version } from '../api/scoping';

// The mock versions are built from the hand-written reference scope, so the screens show the
// same requirements the Scoping service will be measured on. Quotes are the client line that
// shares the most words with each requirement, which is good enough for a mock.

export const mockProjects: Pick<Project, 'id' | 'name' | 'client'>[] = [
  { id: 'P-001', name: 'Pune Tuition Finder', client: 'Pune Tuition Finder' },
  { id: 'P-002', name: 'Indore Shaadi Vendors', client: 'Indore Shaadi Vendors' },
];

export const mockMeetings: (Meeting & { projectId: string })[] = [
  {
    projectId: 'P-001',
    id: 'M-001',
    title: 'Search and mobile',
    date: '2026-11-24',
    transcript: transcriptA,
  },
  {
    projectId: 'P-002',
    id: 'M-002',
    title: 'Checkout and payments',
    date: '2026-11-26',
    transcript: transcriptB,
  },
  {
    projectId: 'P-001',
    id: 'M-003',
    title: 'Scope follow-up',
    date: '2026-12-01',
    transcript: transcriptC,
  },
];

const agencySpeakers = new Set(['Arjun', 'Meera']);
const words = (text: string) => new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);

function quoteFor(description: string, transcript: string) {
  const wanted = words(description);
  let best: { quote: string; timestamp: string; score: number } | undefined;
  for (const match of transcript.matchAll(/^\[(\d\d:\d\d)\] ([^:]+): (.+)$/gm)) {
    const [, timestamp = '', speaker = '', quote = ''] = match;
    if (agencySpeakers.has(speaker)) continue;
    const score = [...words(quote)].filter((word) => wanted.has(word)).length;
    if (score > (best?.score ?? 1)) best = { quote: quote.trim(), timestamp, score };
  }
  return best;
}

interface ReferenceRequirement {
  id: string;
  description: string;
  type: string;
  status: string;
  solvable_by_settings?: boolean;
}

interface ReferenceMeeting {
  requirements: ReferenceRequirement[];
  open_questions: string[];
  estimates: {
    deliverable: string;
    requirements: string[];
    low: number;
    likely: number;
    high: number;
    reason: string;
  }[];
}

const meetings = reference.meetings as unknown as {
  meeting_a: ReferenceMeeting;
  meeting_b: ReferenceMeeting;
};
const followUp = reference.meetings.meeting_c.changes;

const requirementId = (index: number) => `REQ-${String(index + 1).padStart(3, '0')}`;

function requirement(source: ReferenceRequirement, index: number, transcript: string): Requirement {
  const explicit = source.type === 'explicit';
  const found = explicit ? quoteFor(source.description, transcript) : undefined;
  const settings = source.solvable_by_settings === true;
  return {
    id: requirementId(index),
    description: source.description,
    type: explicit ? 'explicit' : 'inferred',
    status: 'confirmed',
    priority: explicit ? 'high' : 'medium',
    quote: found?.quote ?? null,
    timestamp: found?.timestamp ?? null,
    quote_verified: found !== undefined,
    feasibility: settings ? 'existing_configuration' : 'custom_development',
    feasibility_note: settings ? 'Covered by existing settings.' : 'Needs development work.',
    kb_sources: settings
      ? [
          {
            title: 'Troubleshooting: Member Search Result Issues Overview',
            url: 'https://support.brilliantdirectories.com/support/solutions/articles/5000660016-troubleshooting-member-search-result-issues-overview',
          },
        ]
      : [],
  };
}

function sum(tasks: Version['estimate']['tasks'], key: 'low' | 'likely' | 'high'): number {
  return tasks.reduce((total, task) => total + task[key], 0);
}

function proposal(client: string, draft: Omit<Version, 'proposal_md'>): string {
  const { scope, estimate } = draft;
  const list = (items: string[]) => items.map((item) => `- ${item}`).join('\n');
  return [
    `# Proposal for ${client}`,
    '## Objective',
    scope.objective,
    '## Deliverables',
    ...scope.deliverables.map((d) => `### ${d.id} ${d.title}\n\n${list(d.acceptance_criteria)}`),
    '## Not included',
    list(scope.exclusions),
    '## Effort',
    `- ${String(estimate.totals.low)} to ${String(estimate.totals.high)} hours, most likely ${String(estimate.totals.likely)}.`,
    `- Risk buffer: ${String(estimate.buffer_pct)}%.`,
  ].join('\n\n');
}

function build(client: string, source: ReferenceMeeting, transcript: string): Version {
  const included = source.requirements.filter((r) => r.status === 'in_scope');
  const idFor = new Map(included.map((r, index) => [r.id, requirementId(index)]));
  const tasks: Version['estimate']['tasks'] = [];
  const deliverables = source.estimates.map((item, index) => {
    const id = `D-${String(index + 1).padStart(2, '0')}`;
    const { low, likely, high, reason } = item;
    tasks.push({
      deliverable_id: id,
      task: item.deliverable,
      low,
      likely,
      high,
      reasoning: reason,
    });
    return {
      id,
      title: item.deliverable,
      acceptance_criteria: [`${item.deliverable} works on a phone and on a laptop.`],
      requirement_ids: item.requirements.flatMap((ref) => idFor.get(ref) ?? []),
    };
  });
  const draft: Omit<Version, 'proposal_md'> = {
    number: 1,
    status: 'draft',
    requirements: included.map((r, index) => requirement(r, index, transcript)),
    scope: {
      objective: `Deliver the changes ${client} asked for.`,
      problem: 'Described in the meeting transcript.',
      deliverables,
      exclusions: source.requirements
        .filter((r) => r.status !== 'in_scope')
        .map((r) => r.description),
      assumptions: [],
      client_responsibilities: [],
      open_questions: source.open_questions,
      risks: [],
    },
    estimate: {
      tasks,
      totals: { low: sum(tasks, 'low'), likely: sum(tasks, 'likely'), high: sum(tasks, 'high') },
      buffer_pct: 15,
    },
    consistency_issues: [],
    changes: null,
  };
  return { ...draft, proposal_md: proposal(client, draft) };
}

export function firstVersion(projectId: string): Version {
  return projectId === 'P-001'
    ? build('Pune Tuition Finder', meetings.meeting_a, transcriptA)
    : build('Indore Shaadi Vendors', meetings.meeting_b, transcriptB);
}

// Applies meeting C's reference changes to the approved baseline.
export function followUpVersion(baseline: Version): Version {
  const included = meetings.meeting_a.requirements.filter((r) => r.status === 'in_scope');
  const idFor = (ref: string) => {
    const index = included.findIndex((r) => r.id === ref);
    return index === -1 ? null : requirementId(index);
  };
  const before = (id: string) => baseline.requirements.find((r) => r.id === id)?.description;

  const added = followUp.added.map((item, index) => ({
    id: requirementId(included.length + index),
    description: item.description,
    reason: 'Asked for in the follow-up meeting.',
  }));
  const removed = followUp.removed.map((item) => ({
    id: idFor(item.ref),
    description: before(idFor(item.ref) ?? '') ?? item.description,
    reason: item.description,
  }));
  const modified = followUp.modified.map((item) => {
    const id = idFor(item.ref) ?? item.ref;
    return {
      id,
      before: before(id) ?? 'Deadline at the end of February.',
      after: item.description,
      reason: 'Changed in the follow-up meeting.',
    };
  });
  const changes: Changes = {
    baseline_version: baseline.number,
    added,
    removed,
    modified,
    out_of_scope: followUp.out_of_scope.map((item) => ({
      id: null,
      description: item.description,
      reason: 'Beyond the approved objective.',
    })),
    unresolved: followUp.deferred.map((item) => ({
      id: null,
      description: item.description,
      reason: 'Deferred; to be discussed later.',
    })),
  };

  const gone = new Set(removed.map((item) => item.id));
  const rewritten = new Map(modified.map((item) => [item.id, item.after]));
  return {
    ...baseline,
    status: 'draft',
    requirements: [
      ...baseline.requirements
        .filter((r) => !gone.has(r.id))
        .map((r) => ({ ...r, description: rewritten.get(r.id) ?? r.description })),
      ...added.map((item): Requirement =>
        requirement(
          { id: item.id, description: item.description, type: 'explicit', status: 'in_scope' },
          Number(item.id.slice(4)) - 1,
          transcriptC,
        ),
      ),
    ],
    changes,
  };
}
