import sqlite3
from datetime import UTC, datetime
from pathlib import Path

from scoping.errors import NotFound, VersionAlreadyApproved
from scoping.models import Draft, Meeting, Project, Version, VersionSummary

SCHEMA = """
CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, client TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meetings (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects (id),
    title TEXT NOT NULL,
    date TEXT NOT NULL,
    transcript TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS versions (
    project_id TEXT NOT NULL REFERENCES projects (id),
    number INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'approved')),
    created_at TEXT NOT NULL,
    approved_by TEXT,
    approved_at TEXT,
    from_meeting_id TEXT NOT NULL REFERENCES meetings (id),
    body TEXT NOT NULL,
    PRIMARY KEY (project_id, number)
);
"""

PROJECT_QUERY = """
SELECT p.id, p.name, p.client,
    (SELECT MAX(number) FROM versions v WHERE v.project_id = p.id AND v.status = 'approved'),
    (SELECT MAX(number) FROM versions v WHERE v.project_id = p.id)
FROM projects p
"""


class ProjectStore:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._conn.executescript(SCHEMA)

    def add_project(self, project_id: str, name: str, client: str) -> None:
        with self._conn:
            self._conn.execute(
                "INSERT OR IGNORE INTO projects VALUES (?, ?, ?)", (project_id, name, client)
            )

    def projects(self) -> list[Project]:
        rows = self._conn.execute(f"{PROJECT_QUERY} ORDER BY p.id").fetchall()
        return [_project(row) for row in rows]

    def project(self, project_id: str) -> Project:
        row = self._conn.execute(f"{PROJECT_QUERY} WHERE p.id = ?", (project_id,)).fetchone()
        if row is None:
            raise NotFound(f"no project {project_id}")
        return _project(row)

    def meetings(self, project_id: str) -> list[Meeting]:
        rows = self._conn.execute(
            "SELECT id, title, date, transcript FROM meetings WHERE project_id = ?"
            " ORDER BY date, id",
            (project_id,),
        ).fetchall()
        return [Meeting(id=r[0], title=r[1], date=r[2], transcript=r[3]) for r in rows]

    def meeting(self, project_id: str, meeting_id: str) -> Meeting:
        for meeting in self.meetings(project_id):
            if meeting.id == meeting_id:
                return meeting
        raise NotFound(f"no meeting {meeting_id} in project {project_id}")

    def add_meeting(self, project_id: str, title: str, date: str, transcript: str) -> Meeting:
        """Store a meeting, reusing the record when the same transcript is submitted again."""
        for meeting in self.meetings(project_id):
            if meeting.transcript.strip() == transcript.strip():
                return meeting
        with self._conn:
            count = self._conn.execute("SELECT COUNT(*) FROM meetings").fetchone()[0]
            meeting = Meeting(
                id=f"M-{count + 1:03d}", title=title, date=date, transcript=transcript
            )
            self._conn.execute(
                "INSERT INTO meetings VALUES (?, ?, ?, ?, ?)",
                (meeting.id, project_id, title, date, transcript),
            )
        return meeting

    def versions(self, project_id: str) -> list[VersionSummary]:
        rows = self._conn.execute(
            "SELECT number, status, created_at, approved_by, approved_at, from_meeting_id"
            " FROM versions WHERE project_id = ? ORDER BY number",
            (project_id,),
        ).fetchall()
        keys = list(VersionSummary.model_fields)
        return [VersionSummary(**dict(zip(keys, row, strict=True))) for row in rows]

    def version(self, project_id: str, number: int) -> Version:
        row = self._conn.execute(
            "SELECT status, body FROM versions WHERE project_id = ? AND number = ?",
            (project_id, number),
        ).fetchone()
        if row is None:
            raise NotFound(f"no version {number} in project {project_id}")
        draft = Draft.model_validate_json(row[1])
        return Version(number=number, status=row[0], **dict(draft))

    def add_version(self, project_id: str, meeting_id: str, draft: Draft) -> Version:
        with self._conn:
            number = self._conn.execute(
                "SELECT COALESCE(MAX(number), 0) + 1 FROM versions WHERE project_id = ?",
                (project_id,),
            ).fetchone()[0]
            self._conn.execute(
                "INSERT INTO versions (project_id, number, status, created_at, from_meeting_id,"
                " body) VALUES (?, ?, 'draft', ?, ?, ?)",
                (project_id, number, _now(), meeting_id, draft.model_dump_json()),
            )
        return self.version(project_id, number)

    def approve(self, project_id: str, number: int, reviewer: str) -> Version:
        if self.version(project_id, number).status == "approved":
            raise VersionAlreadyApproved(f"version {number} is already approved")
        with self._conn:
            self._conn.execute(
                "UPDATE versions SET status = 'approved', approved_by = ?, approved_at = ?"
                " WHERE project_id = ? AND number = ?",
                (reviewer, _now(), project_id, number),
            )
        return self.version(project_id, number)

    def close(self) -> None:
        self._conn.close()


def _project(row: tuple[str, str, str, int | None, int | None]) -> Project:
    keys = list(Project.model_fields)
    return Project(**dict(zip(keys, row, strict=True)))


def _now() -> str:
    return datetime.now(UTC).isoformat()
