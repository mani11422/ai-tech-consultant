"""Deterministic scoping checks: quote verification, the approval gate and applying a diff."""

import json
import sys
import tempfile
from pathlib import Path

import httpx
from fastapi.testclient import TestClient
from scoping.agents.transcript import find_quote, parse_turns
from scoping.api.app import create_app
from scoping.diff.matcher import Match, apply_matches
from scoping.models import Requirement
from scoping.settings import Settings

EVALS = Path(__file__).parent
TRANSCRIPTS = EVALS.parent / "services" / "scoping" / "transcripts"


def load(name: str) -> dict:
    return json.loads((EVALS / "datasets" / name).read_text(encoding="utf-8"))


def metric(variant: str, name: str, passed: int, total: int) -> dict[str, object]:
    return {
        "variant": variant,
        "metric": name,
        "value": round(passed / total, 3),
        "unit": "ratio",
        "n": total,
    }


def quote_checks() -> list[dict[str, object]]:
    threshold = Settings().quote_match_threshold
    cases = load("quote_cases.json")["cases"]
    turns = {
        name: parse_turns((TRANSCRIPTS / name).read_text(encoding="utf-8"))
        for name in {c["transcript"] for c in cases}
    }
    found = [find_quote(c["quote"], turns[c["transcript"]], threshold) is not None for c in cases]
    said = [f for f, c in zip(found, cases, strict=True) if c["said"]]
    invented = [not f for f, c in zip(found, cases, strict=True) if not c["said"]]
    return [
        metric("quote_verification", "real_quotes_verified", sum(said), len(said)),
        metric("quote_verification", "invented_quotes_rejected", sum(invented), len(invented)),
    ]


def gate_checks() -> list[dict[str, object]]:
    """Exercises the HTTP status codes with a stubbed model and Knowledge; no output is scored."""

    def knowledge(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200, json={"status": "insufficient_evidence", "answer": "", "sources": []}
        )

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        settings = Settings(
            LLM_PROVIDER="stub",
            data_dir=Path(tmp),
            LLM_LEDGER_PATH=Path(tmp) / "ledger.sqlite",
            transcripts_dir=TRANSCRIPTS,
            DEMO_PASSCODE="",
        )
        with TestClient(
            create_app(settings, knowledge_transport=httpx.MockTransport(knowledge))
        ) as client:
            base = "/v1/projects/P-001"

            def submit(name: str) -> int:
                text = (TRANSCRIPTS / name).read_text(encoding="utf-8")
                body = {"title": name, "date": "2026-11-24", "transcript": text}
                return client.post(f"{base}/meetings", json=body).status_code

            checks = [
                submit("meeting_a.md") == 200,
                client.post(f"{base}/versions/1/send").status_code == 409,
                submit("meeting_c.md") == 409,
                client.post(f"{base}/versions/1/approve", json={"reviewer": "eval"}).status_code
                == 200,
                client.post(f"{base}/versions/1/send").status_code == 200,
                submit("meeting_c.md") == 200,
            ]
    return [metric("approval_gate", "checks_passed", sum(checks), len(checks))]


def diff_checks() -> list[dict[str, object]]:
    fixture = load("diff_fixture.json")

    def requirement(item: dict[str, str]) -> Requirement:
        return Requirement(
            id=item["id"], description=item["description"], type="explicit",
            status="confirmed", priority="medium",
        )  # fmt: skip

    applied = apply_matches(
        1,
        [requirement(r) for r in fixture["baseline"]],
        [requirement(r) for r in fixture["found"]],
        [Match(**m) for m in fixture["matches"]],
    )
    got = {
        "added": [c.id for c in applied.changes.added],
        "removed": [c.id for c in applied.changes.removed],
        "modified": [m.id for m in applied.changes.modified],
        "out_of_scope": [c.description for c in applied.changes.out_of_scope],
        "unresolved": [c.id for c in applied.changes.unresolved],
        "requirements": [r.id for r in applied.requirements],
    }
    passed = sum(got[key] == value for key, value in fixture["expected"].items())
    return [metric("diff_apply", "buckets_correct", passed, len(fixture["expected"]))]


if __name__ == "__main__":
    metrics = quote_checks() + gate_checks() + diff_checks()
    reference_quotes = json.dumps(load("scope_reference.json")).count('"quote"')
    notes = [
        f"scope_reference.json holds {reference_quotes} quotes, so quote verification uses the"
        " hand-written quote_cases.json.",
        "diff_apply checks the code that applies matches, not the model that proposes them.",
    ]
    sys.stdout.write(f"RESULT {json.dumps({'metrics': metrics, 'notes': notes})}\n")
