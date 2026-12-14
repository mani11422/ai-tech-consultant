import type { MeetingInput, Version, VersionSummary } from '../api/scoping';
import { json, problem, type MockService } from './http';
import { firstVersion, followUpVersion, mockMeetings, mockProjects } from './scoping-fixtures';

interface Stored {
  version: Version;
  summary: VersionSummary;
}

export function createScopingMock(): MockService {
  const versions = new Map<string, Stored[]>(mockProjects.map((p) => [p.id, []]));

  const project = (id: string) => {
    const found = mockProjects.find((p) => p.id === id);
    const stored = versions.get(id) ?? [];
    return (
      found && {
        ...found,
        approved_version:
          stored.filter((s) => s.version.status === 'approved').at(-1)?.version.number ?? null,
        latest_version: stored.at(-1)?.version.number ?? null,
      }
    );
  };

  const addMeeting = (projectId: string, input: Partial<MeetingInput>): Response => {
    const meeting = mockMeetings.find(
      (m) => m.projectId === projectId && m.transcript === input.transcript,
    );
    if (!meeting) {
      return problem(422, 'ValidationError', 'The mock only knows the seeded transcripts.');
    }
    const stored = versions.get(projectId) ?? [];
    const baseline = stored.filter((s) => s.version.status === 'approved').at(-1);
    if (!baseline && stored.some((s) => s.summary.from_meeting_id !== meeting.id)) {
      return problem(
        409,
        'BaselineNotApproved',
        'approve a version before submitting a follow-up meeting',
      );
    }
    const number = stored.length + 1;
    const version = {
      ...(baseline ? followUpVersion(baseline.version) : firstVersion(projectId)),
      number,
    };
    stored.push({
      version,
      summary: {
        number,
        status: 'draft',
        created_at: new Date().toISOString(),
        approved_by: null,
        approved_at: null,
        from_meeting_id: meeting.id,
      },
    });
    versions.set(projectId, stored);
    return json(200, version);
  };

  return ({ method, path, body }) => {
    if (path === '/health') return json(200, { status: 'ok', service: 'scoping' });
    if (path === '/v1/projects')
      return json(
        200,
        mockProjects.map((p) => project(p.id)),
      );

    const match =
      /^\/v1\/projects\/([^/]+)(?:\/(meetings|versions)(?:\/([^/]+))?)?(?:\/(approve|send))?$/.exec(
        path,
      );
    const [, projectId = '', kind, key, action] = match ?? [];
    const found = project(projectId);
    if (!found) return problem(404, 'ProjectNotFound', `No project ${projectId}.`);
    const stored = versions.get(projectId) ?? [];

    if (!kind) {
      const meetings = mockMeetings
        .filter((m) => m.projectId === projectId)
        .map(({ id, title, date }) => ({ id, title, date }));
      return json(200, { project: found, meetings, versions: stored.map((s) => s.summary) });
    }
    if (kind === 'meetings') {
      if (method === 'POST') return addMeeting(projectId, body as Partial<MeetingInput>);
      const meeting = mockMeetings.find((m) => m.projectId === projectId && m.id === key);
      if (!meeting) return problem(404, 'MeetingNotFound', `No meeting ${key ?? ''}.`);
      const { id, title, date, transcript } = meeting;
      return json(200, { id, title, date, transcript });
    }

    const entry = stored.find((s) => String(s.version.number) === key);
    if (!entry) return problem(404, 'VersionNotFound', `No version ${key ?? ''}.`);
    if (action === 'approve') {
      if (entry.version.status === 'approved') {
        return problem(409, 'VersionAlreadyApproved', 'This version is already approved.');
      }
      const reviewer = (body as { reviewer?: string }).reviewer?.trim();
      if (!reviewer) return problem(422, 'ValidationError', 'reviewer is required.');
      entry.version = { ...entry.version, status: 'approved' };
      entry.summary = {
        ...entry.summary,
        status: 'approved',
        approved_by: reviewer,
        approved_at: new Date().toISOString(),
      };
      return json(200, entry.version);
    }
    if (action === 'send') {
      if (entry.version.status !== 'approved') {
        return problem(409, 'BaselineNotApproved', 'Only an approved version can be sent.');
      }
      return json(200, { number: entry.version.number, sent_at: new Date().toISOString() });
    }
    return json(200, entry.version);
  };
}
