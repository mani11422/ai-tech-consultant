from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict

from scoping.agents.prompting import tagged_json
from scoping.llm.client import LLMClient, Tier
from scoping.llm.prompts import Prompt
from scoping.models import Change, Changes, Modification, Requirement
from scoping.settings import Settings

Relation = Literal["new", "same", "modified", "removed", "out_of_scope", "unresolved"]


class Match(BaseModel):
    model_config = ConfigDict(extra="forbid")

    new_index: int
    baseline_id: str | None
    relation: Relation
    reason: str


class Matches(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matches: list[Match]


@dataclass(frozen=True)
class Applied:
    requirements: list[Requirement]
    changes: Changes
    # Ids whose text is new or changed, so only these need a feasibility check.
    to_check: set[str]


class Matcher:
    def __init__(self, settings: Settings, llm: LLMClient, prompt: Prompt) -> None:
        self._settings = settings
        self._llm = llm
        self._prompt = prompt

    async def match(
        self, baseline: list[Requirement], objective: str, found: list[Requirement]
    ) -> list[Match]:
        payload = {
            "approved_objective": objective,
            "baseline": [{"id": r.id, "description": r.description} for r in baseline],
            "new": [
                {"new_index": n, "description": r.description, "quote": r.quote}
                for n, r in enumerate(found)
            ],
        }
        completion = await self._llm.structured(
            prompt=self._prompt,
            tier=Tier.FAST,
            content=tagged_json(payload),
            schema=Matches,
            max_tokens=self._settings.match_max_tokens,
        )
        return completion.output.matches


def apply_matches(
    baseline_version: int,
    baseline: list[Requirement],
    found: list[Requirement],
    matches: list[Match],
) -> Applied:
    """Baseline requirements stay unless a match removes or changes them."""
    current = {r.id: r for r in baseline}
    changes = Changes(baseline_version=baseline_version)
    to_check: set[str] = set()
    next_number = max((int(r.id.split("-")[1]) for r in baseline), default=0) + 1
    by_index = {m.new_index: m for m in matches}

    for index, item in enumerate(found):
        match = by_index.get(index)
        relation = match.relation if match else "unresolved"
        reason = match.reason if match else "The matcher did not classify this."
        known = current.get(match.baseline_id) if match and match.baseline_id else None
        # A change or removal that points at no baseline item cannot be applied as claimed.
        if known is None and relation in ("same", "modified"):
            relation = "new"
        if known is None and relation == "removed":
            relation = "unresolved"

        if relation == "new":
            new_id = f"REQ-{next_number:03d}"
            next_number += 1
            current[new_id] = item.model_copy(update={"id": new_id})
            to_check.add(new_id)
            changes.added.append(Change(id=new_id, description=item.description, reason=reason))
        elif relation == "modified" and known is not None:
            current[known.id] = item.model_copy(update={"id": known.id})
            to_check.add(known.id)
            changes.modified.append(
                Modification(
                    id=known.id, before=known.description, after=item.description, reason=reason
                )
            )
        elif relation == "removed" and known is not None:
            current.pop(known.id)
            changes.removed.append(
                Change(id=known.id, description=known.description, reason=reason)
            )
        elif relation in ("out_of_scope", "unresolved"):
            entry = Change(
                id=known.id if known else None, description=item.description, reason=reason
            )
            getattr(changes, relation).append(entry)

    return Applied(list(current.values()), changes, to_check)
