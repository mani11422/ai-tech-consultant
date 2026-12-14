from dataclasses import dataclass
from difflib import SequenceMatcher

from pydantic import BaseModel, ConfigDict

from scoping.agents.prompting import tagged, tagged_json
from scoping.agents.transcript import Turn, find_quote, parse_turns, split_turns
from scoping.llm.client import LLMClient, Tier
from scoping.llm.prompts import Prompt
from scoping.models import Priority, Requirement, RequirementStatus, RequirementType
from scoping.settings import Settings


class Extracted(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str
    type: RequirementType
    status: RequirementStatus
    priority: Priority
    quote: str | None
    timestamp: str | None
    revises: int | None


class Extraction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    requirements: list[Extracted]
    open_questions: list[str]


@dataclass(frozen=True)
class Analysis:
    requirements: list[Requirement]
    open_questions: list[str]


class TranscriptAnalyst:
    def __init__(self, settings: Settings, llm: LLMClient, prompt: Prompt) -> None:
        self._settings = settings
        self._llm = llm
        self._prompt = prompt

    async def analyse(self, transcript: str) -> Analysis:
        turns = parse_turns(transcript)
        merged: list[Extracted] = []
        questions: list[str] = []
        for chunk in split_turns(
            turns, self._settings.chunk_tokens, self._settings.chunk_overlap_tokens
        ):
            earlier = [{"n": n, "description": r.description} for n, r in enumerate(merged)]
            completion = await self._llm.structured(
                prompt=self._prompt,
                tier=Tier.MAIN,
                content=f"{tagged_json(earlier)}\n{tagged('transcript', chunk)}",
                schema=Extraction,
                max_tokens=self._settings.extract_max_tokens,
            )
            for item in completion.output.requirements:
                questions.extend(self._merge(merged, item))
            questions.extend(completion.output.open_questions)

        requirements = [
            self._verified(number, item, turns)
            for number, item in enumerate(merged[: self._settings.max_requirements], start=1)
        ]
        return Analysis(requirements, list(dict.fromkeys(questions)))

    def _merge(self, merged: list[Extracted], item: Extracted) -> list[str]:
        """Fold a repeat or revision into the earlier entry; report contradictions."""
        index = item.revises if item.revises is not None else self._duplicate_of(merged, item)
        if index is None or not 0 <= index < len(merged):
            merged.append(item)
            return []
        previous = merged[index]
        merged[index] = item
        if previous.status != item.status:
            return [f"Said both ways in the meeting: {item.description}"]
        return []

    def _duplicate_of(self, merged: list[Extracted], item: Extracted) -> int | None:
        for index, other in enumerate(merged):
            ratio = SequenceMatcher(
                None, other.description.lower(), item.description.lower(), autojunk=False
            ).ratio()
            if ratio >= self._settings.duplicate_threshold:
                return index
        return None

    def _verified(self, number: int, item: Extracted, turns: list[Turn]) -> Requirement:
        found = (
            find_quote(item.quote, turns, self._settings.quote_match_threshold)
            if item.quote
            else None
        )
        return Requirement(
            id=f"REQ-{number:03d}",
            description=item.description,
            type=item.type,
            status=item.status,
            priority=item.priority,
            quote=item.quote or None,
            # The transcript's own timestamp wins over whatever the model reported.
            timestamp=found.timestamp if found else item.timestamp,
            quote_verified=found is not None,
        )
