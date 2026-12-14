"""Stub outputs built from the request, so quotes verify and the screens have content offline."""

import json
import re
from typing import Any

STUB_MARK = "[stub]"
TURN = re.compile(r"^\[(\d{1,2}:\d{2})\] ([^:]+): (.+)$", re.MULTILINE)
AGENCY = {"Arjun", "Meera"}
ASKS = re.compile(r"\b(want|need|should|add)\b", re.IGNORECASE)


def extract(text: str) -> dict[str, Any]:
    asks = [
        (stamp, line)
        for stamp, speaker, line in TURN.findall(text)
        if speaker not in AGENCY and ASKS.search(line)
    ]
    return {
        "requirements": [
            {
                "description": f"{STUB_MARK} {line[:120]}",
                "type": "explicit",
                "status": "confirmed",
                "priority": "medium",
                "quote": line,
                "timestamp": stamp,
                "revises": None,
            }
            for stamp, line in asks[:3]
        ],
        "open_questions": [],
    }


def scope(text: str) -> dict[str, Any]:
    ready = [
        r["id"] for r in _data(text)["requirements"] if r["feasibility"] != "needs_clarification"
    ]
    deliverable = {
        "title": f"{STUB_MARK} Agreed changes",
        "acceptance_criteria": [f"{STUB_MARK} The client can check each change on staging."],
        "requirement_ids": ready,
    }
    return {
        "objective": f"{STUB_MARK} Placeholder objective.",
        "problem": f"{STUB_MARK} Placeholder problem.",
        "deliverables": [deliverable] if ready else [],
        "exclusions": [],
        "assumptions": [f"{STUB_MARK} Placeholder assumption."],
        "client_responsibilities": [],
        "open_questions": [],
        "risks": [],
    }


def estimate(text: str) -> dict[str, Any]:
    return {
        "tasks": [
            {
                "deliverable_id": d["id"],
                "task": f"{STUB_MARK} Build and test",
                "low": 4,
                "likely": 8,
                "high": 12,
                "reasoning": f"{STUB_MARK} Placeholder hours, not a real estimate.",
            }
            for d in _data(text)
        ]
    }


def match(text: str) -> dict[str, Any]:
    data = _data(text)
    known = {b["description"]: b["id"] for b in data["baseline"]}
    return {
        "matches": [
            {
                "new_index": item["new_index"],
                "baseline_id": known.get(item["description"]),
                "relation": "same" if item["description"] in known else "new",
                "reason": f"{STUB_MARK} Compared by exact text only.",
            }
            for item in data["new"]
        ]
    }


BUILDERS = {"extract": extract, "scope": scope, "estimate": estimate, "match": match}


def _data(text: str) -> Any:
    return json.loads(text.split("<data>\n", 1)[1].split("\n</data>", 1)[0])
