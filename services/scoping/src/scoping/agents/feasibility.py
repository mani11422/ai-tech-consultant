import structlog
from pydantic import BaseModel, ConfigDict

from scoping.agents.prompting import tagged, tagged_json
from scoping.errors import KnowledgeUnavailable
from scoping.knowledge_client import KnowledgeClient
from scoping.llm.client import LLMClient, Tier
from scoping.llm.prompts import Prompt
from scoping.models import Feasibility, KbSource, Requirement
from scoping.settings import Settings

QUESTION_MAX_CHARS = 1500
log = structlog.get_logger()


class Verdict(BaseModel):
    model_config = ConfigDict(extra="forbid")

    feasibility: Feasibility
    note: str


class FeasibilityChecker:
    def __init__(
        self, settings: Settings, knowledge: KnowledgeClient, llm: LLMClient, prompt: Prompt
    ) -> None:
        self._settings = settings
        self._knowledge = knowledge
        self._llm = llm
        self._prompt = prompt

    async def check(self, requirements: list[Requirement]) -> list[Requirement]:
        checked: list[Requirement] = []
        down: str | None = None
        for requirement in requirements:
            if down is None:
                try:
                    checked.append(await self._check_one(requirement))
                    continue
                except KnowledgeUnavailable as exc:
                    # Do not wait on a dead service once per requirement.
                    down = str(exc)
                    log.warning("knowledge_unavailable", error=down)
            checked.append(
                _with_verdict(
                    requirement,
                    "needs_clarification",
                    "Not checked: the Knowledge service could not be reached.",
                )
            )
        return checked

    async def _check_one(self, requirement: Requirement) -> Requirement:
        question = f"Can a Brilliant Directories site do this: {requirement.description}"
        answer = await self._knowledge.query(question[:QUESTION_MAX_CHARS])
        if answer.status == "insufficient_evidence":
            return _with_verdict(
                requirement,
                "needs_clarification",
                "The help center does not say whether this is supported.",
            )
        completion = await self._llm.structured(
            prompt=self._prompt,
            tier=Tier.FAST,
            content=(
                f"{tagged_json({'requirement': requirement.description})}\n"
                f"{tagged('answer', answer.answer)}"
            ),
            schema=Verdict,
            max_tokens=self._settings.feasibility_max_tokens,
        )
        sources = [KbSource(title=s.title, url=s.url) for s in answer.sources]
        verdict = completion.output
        return _with_verdict(requirement, verdict.feasibility, verdict.note, sources)


def _with_verdict(
    requirement: Requirement,
    feasibility: Feasibility,
    note: str,
    sources: list[KbSource] | None = None,
) -> Requirement:
    return requirement.model_copy(
        update={
            "feasibility": feasibility,
            "feasibility_note": note,
            "kb_sources": sources or [],
        }
    )
