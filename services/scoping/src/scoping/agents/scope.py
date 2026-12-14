from pydantic import BaseModel, ConfigDict

from scoping.agents.prompting import tagged_json
from scoping.llm.client import LLMClient, Tier
from scoping.llm.prompts import Prompt
from scoping.models import Deliverable, Requirement, Scope
from scoping.settings import Settings


class ProposedDeliverable(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str
    acceptance_criteria: list[str]
    requirement_ids: list[str]


class ProposedScope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    objective: str
    problem: str
    deliverables: list[ProposedDeliverable]
    exclusions: list[str]
    assumptions: list[str]
    client_responsibilities: list[str]
    open_questions: list[str]
    risks: list[str]


class ScopeWriter:
    def __init__(self, settings: Settings, llm: LLMClient, prompt: Prompt) -> None:
        self._settings = settings
        self._llm = llm
        self._prompt = prompt

    async def write(self, requirements: list[Requirement], open_questions: list[str]) -> Scope:
        payload = {
            "requirements": [
                r.model_dump(include={"id", "description", "status", "priority", "feasibility"})
                for r in requirements
            ],
            "open_questions": open_questions,
        }
        completion = await self._llm.structured(
            prompt=self._prompt,
            tier=Tier.MAIN,
            content=tagged_json(payload),
            schema=ProposedScope,
            max_tokens=self._settings.scope_max_tokens,
        )
        return assemble_scope(completion.output, requirements, open_questions)


def assemble_scope(
    proposed: ProposedScope, requirements: list[Requirement], open_questions: list[str]
) -> Scope:
    """Only known, clarified requirements may be promised; the rest become open questions."""
    promisable = {r.id for r in requirements if r.feasibility != "needs_clarification"}
    deliverables = []
    for item in proposed.deliverables:
        ids = [i for i in dict.fromkeys(item.requirement_ids) if i in promisable]
        if not ids:
            continue
        deliverables.append(
            Deliverable(
                id=f"D-{len(deliverables) + 1:02d}",
                title=item.title,
                acceptance_criteria=item.acceptance_criteria,
                requirement_ids=ids,
            )
        )
    unclear = [
        f"{r.id} needs clarification: {r.description}"
        for r in requirements
        if r.id not in promisable
    ]
    return Scope(
        objective=proposed.objective,
        problem=proposed.problem,
        deliverables=deliverables,
        exclusions=proposed.exclusions,
        assumptions=proposed.assumptions,
        client_responsibilities=proposed.client_responsibilities,
        open_questions=list(dict.fromkeys([*proposed.open_questions, *open_questions, *unclear])),
        risks=proposed.risks,
    )
