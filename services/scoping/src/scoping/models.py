from typing import Literal

from pydantic import BaseModel

VersionStatus = Literal["draft", "approved"]
RequirementType = Literal["explicit", "inferred"]
RequirementStatus = Literal["confirmed", "unclear", "disputed"]
Priority = Literal["high", "medium", "low"]
Feasibility = Literal[
    "existing_configuration",
    "existing_with_limitation",
    "custom_development",
    "needs_clarification",
]


class KbSource(BaseModel):
    title: str
    url: str


class Requirement(BaseModel):
    id: str
    description: str
    type: RequirementType
    status: RequirementStatus
    priority: Priority
    quote: str | None = None
    timestamp: str | None = None
    quote_verified: bool = False
    feasibility: Feasibility = "needs_clarification"
    feasibility_note: str = ""
    kb_sources: list[KbSource] = []


class Deliverable(BaseModel):
    id: str
    title: str
    acceptance_criteria: list[str]
    requirement_ids: list[str]


class Scope(BaseModel):
    objective: str
    problem: str
    deliverables: list[Deliverable]
    exclusions: list[str]
    assumptions: list[str]
    client_responsibilities: list[str]
    open_questions: list[str]
    risks: list[str]


class Task(BaseModel):
    deliverable_id: str
    task: str
    low: float
    likely: float
    high: float
    reasoning: str


class Totals(BaseModel):
    low: float
    likely: float
    high: float


class Estimate(BaseModel):
    tasks: list[Task]
    totals: Totals
    buffer_pct: float


class Change(BaseModel):
    id: str | None
    description: str
    reason: str


class Modification(BaseModel):
    id: str
    before: str
    after: str
    reason: str


class Changes(BaseModel):
    baseline_version: int
    added: list[Change] = []
    removed: list[Change] = []
    modified: list[Modification] = []
    out_of_scope: list[Change] = []
    unresolved: list[Change] = []


class Draft(BaseModel):
    """Everything the pipeline produces for one version."""

    requirements: list[Requirement]
    scope: Scope
    estimate: Estimate
    proposal_md: str
    consistency_issues: list[str]
    changes: Changes | None = None


class Version(Draft):
    number: int
    status: VersionStatus


class Project(BaseModel):
    id: str
    name: str
    client: str
    approved_version: int | None
    latest_version: int | None


class MeetingSummary(BaseModel):
    id: str
    title: str
    date: str


class Meeting(MeetingSummary):
    transcript: str


class VersionSummary(BaseModel):
    number: int
    status: VersionStatus
    created_at: str
    approved_by: str | None
    approved_at: str | None
    from_meeting_id: str
