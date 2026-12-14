import json
import sqlite3
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import numpy as np

from knowledge.errors import EscalationAlreadyResolved, EscalationNotFound
from knowledge.index.embedder import Vectors

SCHEMA = """
CREATE TABLE IF NOT EXISTS escalations (
    id TEXT PRIMARY KEY,
    question TEXT NOT NULL,
    reason TEXT NOT NULL,
    evidence TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('open', 'resolved')),
    created_at TEXT NOT NULL,
    resolved_at TEXT
);
CREATE TABLE IF NOT EXISTS expert_answers (
    escalation_id TEXT PRIMARY KEY REFERENCES escalations (id),
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    expert TEXT NOT NULL,
    applies_generally INTEGER NOT NULL,
    vector BLOB,
    created_at TEXT NOT NULL
);
"""


@dataclass(frozen=True)
class Escalation:
    id: str
    question: str
    reason: str
    status: str
    created_at: str


@dataclass(frozen=True)
class ExpertAnswer:
    escalation_id: str
    question: str
    answer: str
    expert: str


class EscalationStore:
    """Runtime state: questions the service would not answer, and what experts said."""

    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._conn.executescript(SCHEMA)

    def open(self, question: str, reason: str, evidence: list[dict[str, object]]) -> str:
        escalation_id = f"esc_{uuid.uuid4().hex[:12]}"
        with self._conn:
            self._conn.execute(
                "INSERT INTO escalations (id, question, reason, evidence, status, created_at)"
                " VALUES (?, ?, ?, ?, 'open', ?)",
                (escalation_id, question, reason, json.dumps(evidence), _now()),
            )
        return escalation_id

    def list(self) -> list[Escalation]:
        rows = self._conn.execute(
            "SELECT id, question, reason, status, created_at FROM escalations"
            " ORDER BY created_at DESC, id"
        ).fetchall()
        return [Escalation(*row) for row in rows]

    def resolve(
        self,
        escalation_id: str,
        answer: str,
        expert: str,
        applies_generally: bool,
        vector: Vectors | None,
    ) -> None:
        row = self._conn.execute(
            "SELECT question, status FROM escalations WHERE id = ?", (escalation_id,)
        ).fetchone()
        if row is None:
            raise EscalationNotFound(f"no escalation {escalation_id}")
        if row[1] == "resolved":
            raise EscalationAlreadyResolved(f"escalation {escalation_id} is already resolved")
        now = _now()
        blob = None if vector is None else np.asarray(vector, dtype=np.float32).tobytes()
        with self._conn:
            self._conn.execute(
                "UPDATE escalations SET status = 'resolved', resolved_at = ? WHERE id = ?",
                (now, escalation_id),
            )
            self._conn.execute(
                "INSERT INTO expert_answers VALUES (?, ?, ?, ?, ?, ?, ?)",
                (escalation_id, row[0], answer, expert, int(applies_generally), blob, now),
            )

    def question(self, escalation_id: str) -> str:
        row = self._conn.execute(
            "SELECT question FROM escalations WHERE id = ?", (escalation_id,)
        ).fetchone()
        if row is None:
            raise EscalationNotFound(f"no escalation {escalation_id}")
        return str(row[0])

    def searchable_answers(self) -> tuple[list[ExpertAnswer], Vectors]:
        """Only answers the expert marked as generally applicable are searchable."""
        rows = self._conn.execute(
            "SELECT escalation_id, question, answer, expert, vector FROM expert_answers"
            " WHERE applies_generally = 1 AND vector IS NOT NULL ORDER BY created_at"
        ).fetchall()
        if not rows:
            return [], np.zeros((0, 0), dtype=np.float32)
        answers = [ExpertAnswer(*row[:4]) for row in rows]
        return answers, np.vstack([np.frombuffer(row[4], dtype=np.float32) for row in rows])

    def close(self) -> None:
        self._conn.close()


def _now() -> str:
    return datetime.now(UTC).isoformat()
