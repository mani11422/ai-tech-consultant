from pydantic import BaseModel, ConfigDict

from scoping.agents.prompting import tagged_json
from scoping.llm.client import LLMClient, Tier
from scoping.llm.prompts import Prompt
from scoping.models import Estimate, Scope, Task, Totals
from scoping.settings import Settings


class ProposedTasks(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tasks: list[Task]


class Estimator:
    def __init__(self, settings: Settings, llm: LLMClient, prompt: Prompt) -> None:
        self._settings = settings
        self._llm = llm
        self._prompt = prompt

    async def estimate(self, scope: Scope) -> Estimate:
        if not scope.deliverables:
            return total([], self._settings.risk_buffer_pct)
        completion = await self._llm.structured(
            prompt=self._prompt,
            tier=Tier.MAIN,
            content=tagged_json([d.model_dump() for d in scope.deliverables]),
            schema=ProposedTasks,
            max_tokens=self._settings.estimate_max_tokens,
        )
        known = {d.id for d in scope.deliverables}
        tasks = [t for t in completion.output.tasks if t.deliverable_id in known]
        return total(tasks, self._settings.risk_buffer_pct)


def total(tasks: list[Task], buffer_pct: float) -> Estimate:
    """Order each range and add it up here; the model's arithmetic is never used."""
    ordered = []
    for task in tasks:
        low, likely, high = sorted(max(v, 0.0) for v in (task.low, task.likely, task.high))
        ordered.append(task.model_copy(update={"low": low, "likely": likely, "high": high}))
    return Estimate(
        tasks=ordered,
        totals=Totals(
            low=round(sum(t.low for t in ordered), 2),
            likely=round(sum(t.likely for t in ordered), 2),
            high=round(sum(t.high for t in ordered), 2),
        ),
        buffer_pct=buffer_pct,
    )
