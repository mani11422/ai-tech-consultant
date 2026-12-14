# Scoping API contract

Version 1. The Scoping service (`services/scoping`, port 8003) implements this. The web app's client validates responses against it. Change this file first, then both sides.

Conventions follow the Knowledge and Inbox APIs:

- JSON in and out, `snake_case` fields, timestamps as ISO 8601 with offset, dates as `YYYY-MM-DD`.
- Ids are opaque strings (`P-001`, `M-001`, `REQ-001`, `D-01`). Version numbers are integers from 1, per project.
- `null` means "not set"; fields are never omitted.
- Every `POST` requires the `X-Demo-Passcode` header when `DEMO_PASSCODE` is set, and answers `401` without it.
- Errors are `{"error": "<name>", "detail": "<text>"}`. Request validation errors use FastAPI's `422` shape.
- Transcripts are untrusted text. The service passes them to the model inside delimited tags; the web app renders them, and `proposal_md`, without executing raw HTML.
- All hours are person-hours.

| Status                       | When                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------- |
| 401                          | missing or wrong passcode                                                                          |
| 404                          | unknown project, meeting or version                                                                |
| 409 `BaselineNotApproved`    | sending an unapproved version; a new meeting on a project that has a draft but no approved version |
| 409 `VersionAlreadyApproved` | approving an approved version                                                                      |
| 422                          | invalid body, or the model refused                                                                 |
| 429                          | rate limit, or the daily spend cap                                                                 |
| 502, 503                     | invalid model output, or the model is unavailable                                                  |

## Enums

| Name                 | Values                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| version `status`     | `draft`, `approved`                                                                               |
| requirement `type`   | `explicit`, `inferred`                                                                            |
| requirement `status` | `confirmed`, `unclear`, `disputed`                                                                |
| `priority`           | `high`, `medium`, `low`                                                                           |
| `feasibility`        | `existing_configuration`, `existing_with_limitation`, `custom_development`, `needs_clarification` |

## GET /health

```json
{ "status": "ok", "service": "scoping", "llm_provider": "stub" }
```

## GET /v1/projects

```json
[
  {
    "id": "P-001",
    "name": "Pune Tuition Finder",
    "client": "Pune Tuition Finder",
    "approved_version": null,
    "latest_version": null
  }
]
```

`P-001` and `P-002` are seeded with their meeting transcripts. No versions exist until a meeting is submitted.

## GET /v1/projects/{id}

```json
{
  "project": {
    "id": "P-001",
    "name": "Pune Tuition Finder",
    "client": "Pune Tuition Finder",
    "approved_version": 1,
    "latest_version": 2
  },
  "meetings": [{ "id": "M-001", "title": "Search and mobile", "date": "2026-11-24" }],
  "versions": [
    {
      "number": 1,
      "status": "approved",
      "created_at": "2026-12-14T10:00:00+00:00",
      "approved_by": "Arjun",
      "approved_at": "2026-12-14T10:05:00+00:00",
      "from_meeting_id": "M-001"
    }
  ]
}
```

Meetings are oldest first, versions lowest number first. `approved_by` and `approved_at` are `null` on drafts.

## GET /v1/projects/{id}/meetings/{meeting_id}

The stored transcript, so the app can submit a seeded meeting.

```json
{
  "id": "M-001",
  "title": "Search and mobile",
  "date": "2026-11-24",
  "transcript": "[00:00] Arjun: Hi Sneha..."
}
```

## POST /v1/projects/{id}/meetings

```json
{ "title": "Search and mobile", "date": "2026-11-24", "transcript": "[00:00] Arjun: ..." }
```

Runs the pipeline and answers with the new draft version (same shape as `GET .../versions/{n}`). With the real model this takes minutes, so use a client timeout of at least 300 seconds.

- A project with no versions gets a first scope; `changes` is `null`.
- A project with an approved version gets a follow-up: the latest approved version is the baseline and `changes` is filled.
- A project with only drafts answers `409 BaselineNotApproved`, unless the transcript is the one that draft came from, which produces a new draft.
- A transcript already stored for the project reuses its meeting record.

## GET /v1/projects/{id}/versions/{n}

```json
{
  "number": 1,
  "status": "draft",
  "requirements": [
    {
      "id": "REQ-001",
      "description": "Add a locality filter to tutor search.",
      "type": "explicit",
      "status": "confirmed",
      "priority": "high",
      "quote": "either they get nothing, or they get every maths tutor in Pune",
      "timestamp": "01:14",
      "quote_verified": true,
      "feasibility": "existing_configuration",
      "feasibility_note": "Covered by search settings.",
      "kb_sources": [
        { "title": "Search Settings", "url": "https://support.brilliantdirectories.com/..." }
      ]
    }
  ],
  "scope": {
    "objective": "Parents find a suitable tutor on a phone.",
    "problem": "Search returns everything or nothing.",
    "deliverables": [
      {
        "id": "D-01",
        "title": "Search filters",
        "acceptance_criteria": ["Filtering by area shows only tutors in that area."],
        "requirement_ids": ["REQ-001"]
      }
    ],
    "exclusions": ["Chatbot"],
    "assumptions": [],
    "client_responsibilities": [],
    "open_questions": [],
    "risks": []
  },
  "estimate": {
    "tasks": [
      {
        "deliverable_id": "D-01",
        "task": "Configure filters",
        "low": 4,
        "likely": 8,
        "high": 12,
        "reasoning": "Six filter fields."
      }
    ],
    "totals": { "low": 4, "likely": 8, "high": 12 },
    "buffer_pct": 15
  },
  "proposal_md": "# Proposal ...",
  "consistency_issues": [],
  "changes": null
}
```

- `quote` and `timestamp` are `null` for requirements with no source line. `quote_verified` is true only when the service found the quote in the transcript.
- `feasibility_note` says why, including when the Knowledge service could not be reached.
- `totals` is the plain sum of the tasks. `buffer_pct` is the risk buffer applied on top in the proposal's price.
- With `LLM_PROVIDER=stub`, `proposal_md` starts with "Stub output: no LLM configured. Hours and text are placeholders." and generated strings start with `[stub]`.
- `consistency_issues` is a list of strings. An empty list means the proposal passed the checks.

On a follow-up version, `changes` is:

```json
{
  "baseline_version": 1,
  "added": [
    {
      "id": "REQ-012",
      "description": "Language of teaching filter.",
      "reason": "New in this meeting."
    }
  ],
  "removed": [
    { "id": "REQ-004", "description": "Compare tutors.", "reason": "Client dropped it." }
  ],
  "modified": [
    {
      "id": "REQ-002",
      "before": "Area list of 30 to 40 localities.",
      "after": "Area list of 34 localities.",
      "reason": "List confirmed."
    }
  ],
  "out_of_scope": [
    { "id": null, "description": "Online fee payment.", "reason": "Beyond the approved objective." }
  ],
  "unresolved": [
    { "id": "REQ-007", "description": "Sticky contact bar.", "reason": "Client has not decided." }
  ]
}
```

`id` is `null` when the item has no requirement in either version. The follow-up version's `requirements` are the baseline with `added` and `modified` applied and `removed` taken out; `out_of_scope` items are not included.

## POST /v1/projects/{id}/versions/{n}/approve

```json
{ "reviewer": "Arjun" }
```

Answers with the version, now `approved`.

## POST /v1/projects/{id}/versions/{n}/send

No body. Writes the proposal to the service's outbox (no real email).

```json
{ "number": 1, "sent_at": "2026-12-14T10:06:00+00:00" }
```

`409 BaselineNotApproved` unless that version is approved.
