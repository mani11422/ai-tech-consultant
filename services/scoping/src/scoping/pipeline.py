from scoping.agents.estimation import Estimator
from scoping.agents.feasibility import FeasibilityChecker
from scoping.agents.proposal import consistency_issues, write_proposal
from scoping.agents.scope import ScopeWriter
from scoping.agents.transcript_analyst import TranscriptAnalyst
from scoping.diff.matcher import Matcher, apply_matches
from scoping.knowledge_client import KnowledgeClient
from scoping.llm.client import LLMClient
from scoping.llm.prompts import load_prompt
from scoping.models import Changes, Draft, Requirement, Version
from scoping.settings import Settings

PROMPT_VERSIONS = {"extract": 1, "feasibility": 1, "scope": 1, "estimate": 1, "match": 1}


class Pipeline:
    def __init__(self, settings: Settings, llm: LLMClient, knowledge: KnowledgeClient) -> None:
        prompts = {
            name: load_prompt(settings.prompts_dir, name, version)
            for name, version in PROMPT_VERSIONS.items()
        }
        self._settings = settings
        self._stub = llm.provider_name == "stub"
        self._analyst = TranscriptAnalyst(settings, llm, prompts["extract"])
        self._feasibility = FeasibilityChecker(settings, knowledge, llm, prompts["feasibility"])
        self._scope = ScopeWriter(settings, llm, prompts["scope"])
        self._estimator = Estimator(settings, llm, prompts["estimate"])
        self._matcher = Matcher(settings, llm, prompts["match"])

    async def first_scope(self, client: str, transcript: str) -> Draft:
        analysis = await self._analyst.analyse(transcript)
        requirements = await self._feasibility.check(analysis.requirements)
        return await self._finish(client, requirements, analysis.open_questions, None)

    async def follow_up(self, client: str, transcript: str, baseline: Version) -> Draft:
        analysis = await self._analyst.analyse(transcript)
        matches = await self._matcher.match(
            baseline.requirements, baseline.scope.objective, analysis.requirements
        )
        applied = apply_matches(
            baseline.number, baseline.requirements, analysis.requirements, matches
        )
        checked = await self._feasibility.check(
            [r for r in applied.requirements if r.id in applied.to_check]
        )
        by_id = {r.id: r for r in checked}
        requirements = [by_id.get(r.id, r) for r in applied.requirements]
        return await self._finish(client, requirements, analysis.open_questions, applied.changes)

    async def _finish(
        self,
        client: str,
        requirements: list[Requirement],
        open_questions: list[str],
        changes: Changes | None,
    ) -> Draft:
        rate = self._settings.hourly_rate_inr
        scope = await self._scope.write(requirements, open_questions)
        estimate = await self._estimator.estimate(scope)
        proposal = write_proposal(client, scope, estimate, rate, stub=self._stub)
        return Draft(
            requirements=requirements,
            scope=scope,
            estimate=estimate,
            proposal_md=proposal,
            consistency_issues=consistency_issues(requirements, scope, estimate, proposal, rate),
            changes=changes,
        )
