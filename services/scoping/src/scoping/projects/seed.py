from pathlib import Path

import structlog

from scoping.projects.store import ProjectStore

SEED_PROJECTS = (
    ("P-001", "Pune Tuition Finder"),
    ("P-002", "Indore Shaadi Vendors"),
)
SEED_MEETINGS = (
    ("P-001", "meeting_a.md", "Search and mobile", "2026-11-24"),
    ("P-002", "meeting_b.md", "Checkout and payments", "2026-11-26"),
    ("P-001", "meeting_c.md", "Scope follow-up", "2026-12-01"),
)
log = structlog.get_logger()


def seed(store: ProjectStore, transcripts_dir: Path) -> None:
    for project_id, name in SEED_PROJECTS:
        store.add_project(project_id, name, name)
    for project_id, filename, title, date in SEED_MEETINGS:
        path = transcripts_dir / filename
        if not path.is_file():
            log.warning("seed_transcript_missing", path=str(path))
            continue
        store.add_meeting(project_id, title, date, path.read_text(encoding="utf-8"))
