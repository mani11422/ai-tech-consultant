from dataclasses import dataclass, field
from typing import Any, Protocol

from knowledge.llm.pricing import Usage

JsonSchema = dict[str, Any]
ContentBlock = dict[str, Any]


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    input_schema: JsonSchema


@dataclass(frozen=True)
class ProviderRequest:
    model: str
    effort: str
    system: str
    tool: ToolSpec
    content: list[ContentBlock]
    max_tokens: int
    prompt_ref: str


@dataclass(frozen=True)
class ProviderResponse:
    tool_input: dict[str, Any] | None
    stop_reason: str
    usage: Usage = field(default_factory=Usage)
    request_id: str | None = None


class TransientProviderError(Exception):
    """Rate limits, 5xx, timeouts and connection errors: worth retrying."""


class Provider(Protocol):
    name: str

    async def call(self, request: ProviderRequest) -> ProviderResponse: ...
