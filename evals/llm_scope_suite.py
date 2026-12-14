"""Requirement extraction over the three transcripts, matched to the reference by the FAST model."""

import asyncio
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

from pydantic import BaseModel, ConfigDict
from scoping.agents.prompting import TAG_BREAKOUT
from scoping.agents.transcript_analyst import TranscriptAnalyst
from scoping.llm.client import Tier, create_llm_client
from scoping.llm.ledger import Ledger
from scoping.llm.prompts import load_prompt
from scoping.settings import Settings

EVALS = Path(__file__).parent
TRANSCRIPTS = EVALS.parent / "services" / "scoping" / "transcripts"


class Pair(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reference_id: str
    extracted_id: str


class Pairs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matches: list[Pair]


def block(tag: str, items: list[dict[str, str]]) -> str:
    return f"<{tag}>\n{TAG_BREAKOUT.sub('', json.dumps(items, ensure_ascii=False))}\n</{tag}>"


async def run() -> dict[str, object]:
    settings = Settings()
    llm = create_llm_client(settings)
    ledger = Ledger(settings.llm_ledger_path)
    before = ledger.spent_on(datetime.now(UTC))
    analyst = TranscriptAnalyst(settings, llm, load_prompt(settings.prompts_dir, "extract", 1))
    judge = load_prompt(EVALS / "prompts", "judge_requirements", 1)
    reference_path = EVALS / "datasets" / "scope_reference.json"
    reference = json.loads(reference_path.read_text(encoding="utf-8"))

    metrics: list[dict[str, object]] = []
    for name, meeting in reference["meetings"].items():
        wanted = [
            {"id": r["id"], "description": r["description"]}
            for r in meeting.get("requirements", [])
        ]
        if not wanted:
            continue
        text = (TRANSCRIPTS / f"{name}.md").read_text(encoding="utf-8")
        found = (await analyst.analyse(text)).requirements
        completion = await llm.structured(
            prompt=judge,
            tier=Tier.FAST,
            content=block("reference", wanted)
            + "\n"
            + block("extracted", [{"id": r.id, "description": r.description} for r in found]),
            schema=Pairs,
            max_tokens=settings.match_max_tokens,
        )
        references = {r["id"] for r in wanted}
        extracted = {r.id for r in found}
        pairs = [
            p
            for p in completion.output.matches
            if p.reference_id in references and p.extracted_id in extracted
        ]
        for metric, hits, total in (
            ("requirement_recall", len({p.reference_id for p in pairs}), len(references)),
            ("requirement_precision", len({p.extracted_id for p in pairs}), len(extracted)),
            (
                "quotes_verified",
                sum(r.quote_verified for r in found),
                sum(bool(r.quote) for r in found),
            ),
        ):
            metrics.append(
                {
                    "variant": name,
                    "metric": metric,
                    "value": round(hits / total, 3) if total else 0.0,
                    "unit": "ratio",
                    "n": total,
                }
            )
    cost = ledger.spent_on(datetime.now(UTC)) - before
    metrics.append(
        {
            "variant": settings.llm_model_main,
            "metric": "cost",
            "value": round(cost, 4),
            "unit": "usd",
            "n": 3,
        }
    )
    return {"metrics": metrics, "notes": ["Matched by the FAST model, not by a person."]}


if __name__ == "__main__":
    if Settings().llm_provider != "anthropic" and "--dry-run" not in sys.argv:
        result: dict[str, object] = {
            "skipped": "LLM_PROVIDER is not anthropic; needs ANTHROPIC_API_KEY"
        }
    else:
        result = asyncio.run(run())
    sys.stdout.write(f"RESULT {json.dumps(result)}\n")
