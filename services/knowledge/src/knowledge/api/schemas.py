from typing import Literal

from pydantic import BaseModel, Field


class QueryRequest(BaseModel):
    question: str = Field(min_length=1)
    top_k: int | None = Field(default=None, ge=1)


class Source(BaseModel):
    id: str
    title: str
    url: str
    section: str
    snippet: str
    score: float


class Screenshot(BaseModel):
    url: str
    summary: str


class QueryResult(BaseModel):
    request_id: str
    status: Literal["answered", "insufficient_evidence"]
    answer: str
    sources: list[Source]
    images: list[Screenshot]
    escalation_id: str | None
    model: str
    prompt_version: str
    latency_ms: int


class EscalationOut(BaseModel):
    id: str
    question: str
    reason: str
    status: Literal["open", "resolved"]
    created_at: str


class ResolveRequest(BaseModel):
    answer: str = Field(min_length=1)
    expert: str = Field(min_length=1)
    applies_generally: bool


class ResolveResult(BaseModel):
    id: str
    status: Literal["resolved"]
    indexed: bool
