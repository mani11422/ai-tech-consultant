import json
from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from scoping.agents.estimation import total
from scoping.agents.transcript import find_quote, parse_turns, split_turns
from scoping.api.app import create_app
from scoping.diff.matcher import Match, apply_matches
from scoping.models import Requirement, Task
from scoping.settings import Settings

TRANSCRIPT = """# Meeting
---
[00:05] Sneha: We want parents to filter tutors by locality on their phones.

[00:20] Arjun: Noted.

[00:31] Rahul: We need a fees filter as well, shown as a range.
"""


def knowledge_answers(request: httpx.Request) -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "status": "answered",
            "answer": "Search filters are configurable [1].",
            "sources": [{"title": "Search", "url": "https://help.example.com/a"}],
        },
    )


def knowledge_down(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("refused")


def make_client(tmp_path: Path, handler: object = knowledge_answers, **env: object) -> TestClient:
    settings = Settings(
        data_dir=tmp_path,
        LLM_LEDGER_PATH=tmp_path / "ledger.sqlite",
        transcripts_dir=tmp_path / "none",
        **env,
    )
    transport = httpx.MockTransport(handler)  # type: ignore[arg-type]
    return TestClient(create_app(settings, knowledge_transport=transport))


def submit(client: TestClient, transcript: str = TRANSCRIPT, **kwargs: object) -> httpx.Response:
    body = {"title": "Search", "date": "2026-11-24", "transcript": transcript}
    return client.post("/v1/projects/P-001/meetings", json=body, **kwargs)  # type: ignore[arg-type]


def requirement(number: int, description: str) -> Requirement:
    return Requirement(
        id=f"REQ-{number:03d}",
        description=description,
        type="explicit",
        status="confirmed",
        priority="medium",
        feasibility="existing_configuration",
    )


def test_quotes_are_found_despite_small_differences_and_invented_ones_are_not() -> None:
    turns = parse_turns(TRANSCRIPT)

    exact = find_quote("filter tutors by locality", turns, 0.85)
    near = find_quote("We need a fee filter as well, shown as range", turns, 0.85)

    assert exact is not None and exact.timestamp == "00:05"
    assert near is not None and near.timestamp == "00:31"
    assert find_quote("we want an online payment gateway", turns, 0.85) is None


def test_chunks_keep_speaker_and_timestamp_and_overlap() -> None:
    turns = parse_turns("\n".join(f"[00:{n:02d}] Sneha: " + "word " * 40 for n in range(12)))

    chunks = split_turns(turns, chunk_tokens=200, overlap_tokens=60)

    assert len(chunks) > 1
    assert all(line.startswith("[00:") for c in chunks for line in c.splitlines())
    assert chunks[1].splitlines()[0] == chunks[0].splitlines()[-1]


def test_totals_are_added_in_code_from_ordered_ranges() -> None:
    def task(low: float, likely: float, high: float) -> Task:
        return Task(
            deliverable_id="D-01", task="t", low=low, likely=likely, high=high, reasoning="r"
        )

    estimate = total([task(8, 4, 12), task(1, 2, 3)], buffer_pct=15)

    assert (estimate.totals.low, estimate.totals.likely, estimate.totals.high) == (5, 10, 15)
    assert estimate.buffer_pct == 15


def test_diff_applies_matches_to_the_baseline() -> None:
    baseline = [requirement(1, "Filter by area"), requirement(2, "Compare tutors")]
    found = [
        requirement(1, "Filter by 34 areas"),
        requirement(2, "Drop compare"),
        requirement(3, "Filter by language"),
        requirement(4, "Online fee payment"),
    ]
    matches = [
        Match(new_index=0, baseline_id="REQ-001", relation="modified", reason="count fixed"),
        Match(new_index=1, baseline_id="REQ-002", relation="removed", reason="dropped"),
        Match(new_index=2, baseline_id="REQ-099", relation="modified", reason="bad id"),
        Match(new_index=3, baseline_id=None, relation="out_of_scope", reason="payments"),
    ]

    applied = apply_matches(1, baseline, found, matches)

    assert [r.id for r in applied.requirements] == ["REQ-001", "REQ-003"]
    assert applied.changes.modified[0].before == "Filter by area"
    assert [c.id for c in applied.changes.removed] == ["REQ-002"]
    assert [c.id for c in applied.changes.added] == ["REQ-003"]
    assert [c.description for c in applied.changes.out_of_scope] == ["Online fee payment"]
    assert applied.to_check == {"REQ-001", "REQ-003"}


def test_first_meeting_produces_a_consistent_draft(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    version = submit(client).json()

    assert (version["number"], version["status"], version["changes"]) == (1, "draft", None)
    assert [r["quote_verified"] for r in version["requirements"]] == [True, True]
    assert version["requirements"][0]["kb_sources"][0]["url"] == "https://help.example.com/a"
    assert version["consistency_issues"] == []
    assert version["estimate"]["totals"]["likely"] == 8
    assert "INR 13,800" in version["proposal_md"]
    assert version["proposal_md"].startswith(
        "Stub output: no LLM configured. Hours and text are placeholders."
    )


def test_knowledge_down_means_needs_clarification_and_nothing_promised(tmp_path: Path) -> None:
    version = submit(make_client(tmp_path, knowledge_down)).json()

    assert {r["feasibility"] for r in version["requirements"]} == {"needs_clarification"}
    assert "could not be reached" in version["requirements"][0]["feasibility_note"]
    assert version["scope"]["deliverables"] == []
    assert version["consistency_issues"]


def test_approval_gates_sending_and_follow_ups(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    submit(client)
    follow_up = TRANSCRIPT + "\n[00:50] Sneha: We also want a language of teaching filter.\n"

    assert client.post("/v1/projects/P-001/versions/1/send").status_code == 409
    blocked = submit(client, follow_up)
    assert (blocked.status_code, blocked.json()["error"]) == (409, "BaselineNotApproved")

    approve = client.post("/v1/projects/P-001/versions/1/approve", json={"reviewer": "Arjun"})
    assert approve.json()["status"] == "approved"
    assert client.post("/v1/projects/P-001/versions/1/send").status_code == 200

    second = submit(client, follow_up).json()
    assert (second["number"], second["changes"]["baseline_version"]) == (2, 1)
    assert [c["id"] for c in second["changes"]["added"]] == ["REQ-003"]
    detail = client.get("/v1/projects/P-001").json()
    assert detail["project"]["approved_version"] == 1
    assert detail["project"]["latest_version"] == 2
    assert client.post("/v1/projects/P-001/versions/2/send").status_code == 409


def test_passcode_is_required_on_posts(tmp_path: Path) -> None:
    client = make_client(tmp_path, DEMO_PASSCODE="sesame")

    assert submit(client).status_code == 401
    assert submit(client, headers={"X-Demo-Passcode": "sesame"}).status_code == 200
    assert client.get("/v1/projects").status_code == 200


def test_seeded_projects_have_transcripts_but_no_versions(tmp_path: Path) -> None:
    settings = Settings(data_dir=tmp_path, LLM_LEDGER_PATH=tmp_path / "ledger.sqlite")
    client = TestClient(create_app(settings))

    projects = client.get("/v1/projects").json()
    detail = client.get("/v1/projects/P-001").json()
    meeting = client.get(f"/v1/projects/P-001/meetings/{detail['meetings'][0]['id']}").json()

    assert [p["id"] for p in projects] == ["P-001", "P-002"]
    assert [p["latest_version"] for p in projects] == [None, None]
    assert len(detail["meetings"]) == 2
    assert meeting["transcript"].startswith("# Meeting A")
    assert json.dumps(detail["versions"]) == "[]"
