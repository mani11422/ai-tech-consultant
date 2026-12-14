import datetime

from pydantic import BaseModel, Field

from scoping.models import MeetingSummary, Project, VersionSummary


class ProjectDetail(BaseModel):
    project: Project
    meetings: list[MeetingSummary]
    versions: list[VersionSummary]


class NewMeeting(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    date: datetime.date
    transcript: str = Field(min_length=1)


class Approval(BaseModel):
    reviewer: str = Field(min_length=1, max_length=100)


class Sent(BaseModel):
    number: int
    sent_at: str
