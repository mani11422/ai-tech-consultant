import { z } from 'zod';

import { requestJson, type Endpoint } from './http';

// Mirrors docs/api/scoping.md. Change the contract there first.

const versionStatus = z.enum(['draft', 'approved']);
const feasibility = z.enum([
  'existing_configuration',
  'existing_with_limitation',
  'custom_development',
  'needs_clarification',
]);
const priority = z.enum(['high', 'medium', 'low']);

const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  client: z.string(),
  approved_version: z.number().nullable(),
  latest_version: z.number().nullable(),
});

const meetingSummarySchema = z.object({ id: z.string(), title: z.string(), date: z.string() });
const meetingSchema = meetingSummarySchema.extend({ transcript: z.string() });

const versionSummarySchema = z.object({
  number: z.number(),
  status: versionStatus,
  created_at: z.string(),
  approved_by: z.string().nullable(),
  approved_at: z.string().nullable(),
  from_meeting_id: z.string(),
});

const projectDetailSchema = z.object({
  project: projectSchema,
  meetings: z.array(meetingSummarySchema),
  versions: z.array(versionSummarySchema),
});

const requirementSchema = z.object({
  id: z.string(),
  description: z.string(),
  type: z.enum(['explicit', 'inferred']),
  status: z.enum(['confirmed', 'unclear', 'disputed']),
  priority,
  quote: z.string().nullable(),
  timestamp: z.string().nullable(),
  quote_verified: z.boolean(),
  feasibility,
  feasibility_note: z.string(),
  kb_sources: z.array(z.object({ title: z.string(), url: z.string() })),
});

const change = z.object({ id: z.string().nullable(), description: z.string(), reason: z.string() });

const changesSchema = z.object({
  baseline_version: z.number(),
  added: z.array(change),
  removed: z.array(change),
  modified: z.array(
    z.object({ id: z.string(), before: z.string(), after: z.string(), reason: z.string() }),
  ),
  out_of_scope: z.array(change),
  unresolved: z.array(change),
});

const hours = { low: z.number(), likely: z.number(), high: z.number() };

const versionSchema = z.object({
  number: z.number(),
  status: versionStatus,
  requirements: z.array(requirementSchema),
  scope: z.object({
    objective: z.string(),
    problem: z.string(),
    deliverables: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        acceptance_criteria: z.array(z.string()),
        requirement_ids: z.array(z.string()),
      }),
    ),
    exclusions: z.array(z.string()),
    assumptions: z.array(z.string()),
    client_responsibilities: z.array(z.string()),
    open_questions: z.array(z.string()),
    risks: z.array(z.string()),
  }),
  estimate: z.object({
    tasks: z.array(
      z.object({ deliverable_id: z.string(), task: z.string(), ...hours, reasoning: z.string() }),
    ),
    totals: z.object(hours),
    buffer_pct: z.number(),
  }),
  proposal_md: z.string(),
  consistency_issues: z.array(z.string()),
  changes: changesSchema.nullable(),
});

const sentSchema = z.object({ number: z.number(), sent_at: z.string() });

export type Project = z.infer<typeof projectSchema>;
export type ProjectDetail = z.infer<typeof projectDetailSchema>;
export type MeetingSummary = z.infer<typeof meetingSummarySchema>;
export type Meeting = z.infer<typeof meetingSchema>;
export type VersionSummary = z.infer<typeof versionSummarySchema>;
export type Version = z.infer<typeof versionSchema>;
export type Requirement = z.infer<typeof requirementSchema>;
export type Feasibility = z.infer<typeof feasibility>;
export type Priority = z.infer<typeof priority>;
export type Changes = z.infer<typeof changesSchema>;
export type Sent = z.infer<typeof sentSchema>;

export interface MeetingInput {
  title: string;
  date: string;
  transcript: string;
}

export interface ScopingClient {
  listProjects(signal?: AbortSignal): Promise<Project[]>;
  getProject(id: string, signal?: AbortSignal): Promise<ProjectDetail>;
  getMeeting(projectId: string, meetingId: string): Promise<Meeting>;
  addMeeting(projectId: string, input: MeetingInput): Promise<Version>;
  getVersion(projectId: string, number: number, signal?: AbortSignal): Promise<Version>;
  approve(projectId: string, number: number, reviewer: string): Promise<Version>;
  send(projectId: string, number: number): Promise<Sent>;
}

const projectPath = (id: string) => `/v1/projects/${encodeURIComponent(id)}`;
const versionPath = (id: string, number: number) => `${projectPath(id)}/versions/${String(number)}`;

// `slow` carries the long timeout: submitting a meeting runs the whole pipeline.
export function createScopingClient(endpoint: Endpoint, slow: Endpoint): ScopingClient {
  return {
    listProjects: (signal) =>
      requestJson(endpoint, {
        method: 'GET',
        path: '/v1/projects',
        schema: z.array(projectSchema),
        signal,
      }),
    getProject: (id, signal) =>
      requestJson(endpoint, {
        method: 'GET',
        path: projectPath(id),
        schema: projectDetailSchema,
        signal,
      }),
    getMeeting: (projectId, meetingId) =>
      requestJson(endpoint, {
        method: 'GET',
        path: `${projectPath(projectId)}/meetings/${encodeURIComponent(meetingId)}`,
        schema: meetingSchema,
      }),
    addMeeting: (projectId, input) =>
      requestJson(slow, {
        method: 'POST',
        path: `${projectPath(projectId)}/meetings`,
        body: input,
        schema: versionSchema,
      }),
    getVersion: (projectId, number, signal) =>
      requestJson(endpoint, {
        method: 'GET',
        path: versionPath(projectId, number),
        schema: versionSchema,
        signal,
      }),
    approve: (projectId, number, reviewer) =>
      requestJson(endpoint, {
        method: 'POST',
        path: `${versionPath(projectId, number)}/approve`,
        body: { reviewer },
        schema: versionSchema,
      }),
    send: (projectId, number) =>
      requestJson(endpoint, {
        method: 'POST',
        path: `${versionPath(projectId, number)}/send`,
        schema: sentSchema,
      }),
  };
}
