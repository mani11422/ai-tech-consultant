from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

import httpx
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from scoping.api.errors import register_error_handlers
from scoping.api.guards import rate_limit, require_passcode
from scoping.api.schemas import Approval, NewMeeting, ProjectDetail, Sent
from scoping.errors import BaselineNotApproved, TranscriptTooLong
from scoping.knowledge_client import KnowledgeClient
from scoping.llm.client import LLMClient, create_llm_client
from scoping.logs import configure_logging
from scoping.models import Meeting, MeetingSummary, Project, Version
from scoping.pipeline import Pipeline
from scoping.projects.seed import seed
from scoping.projects.store import ProjectStore
from scoping.settings import Settings, get_settings


def create_app(
    settings: Settings | None = None,
    *,
    llm: LLMClient | None = None,
    knowledge_transport: httpx.AsyncBaseTransport | None = None,
) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    store = ProjectStore(settings.data_dir / "scoping.sqlite")
    seed(store, settings.transcripts_dir)
    http = httpx.AsyncClient(transport=knowledge_transport)
    pipeline = Pipeline(
        settings, llm or create_llm_client(settings), KnowledgeClient(http, settings)
    )
    passcode = Depends(require_passcode(settings))
    limited = Depends(rate_limit(settings.llm_rate_limit_per_minute))

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        await http.aclose()
        store.close()

    app = FastAPI(title="scoping", lifespan=lifespan)
    register_error_handlers(app)
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    # Endpoints are async so the shared SQLite connection stays on the event loop thread.
    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok", "service": "scoping", "llm_provider": settings.llm_provider}

    @app.get("/v1/projects")
    async def projects() -> list[Project]:
        return store.projects()

    @app.get("/v1/projects/{project_id}")
    async def project(project_id: str) -> ProjectDetail:
        found = store.project(project_id)
        meetings = [
            MeetingSummary(id=m.id, title=m.title, date=m.date) for m in store.meetings(project_id)
        ]
        return ProjectDetail(project=found, meetings=meetings, versions=store.versions(project_id))

    @app.get("/v1/projects/{project_id}/meetings/{meeting_id}")
    async def meeting(project_id: str, meeting_id: str) -> Meeting:
        return store.meeting(project_id, meeting_id)

    @app.post("/v1/projects/{project_id}/meetings", dependencies=[passcode, limited])
    async def add_meeting(project_id: str, body: NewMeeting) -> Version:
        found = store.project(project_id)
        if len(body.transcript) > settings.transcript_max_chars:
            raise TranscriptTooLong(
                f"transcripts are limited to {settings.transcript_max_chars} characters"
            )
        record = store.add_meeting(project_id, body.title, body.date.isoformat(), body.transcript)
        baseline = found.approved_version
        if baseline is not None:
            draft = await pipeline.follow_up(
                found.client, record.transcript, store.version(project_id, baseline)
            )
        else:
            if any(v.from_meeting_id != record.id for v in store.versions(project_id)):
                raise BaselineNotApproved("approve a version before submitting a follow-up meeting")
            draft = await pipeline.first_scope(found.client, record.transcript)
        return store.add_version(project_id, record.id, draft)

    @app.get("/v1/projects/{project_id}/versions/{number}")
    async def version(project_id: str, number: int) -> Version:
        return store.version(project_id, number)

    @app.post("/v1/projects/{project_id}/versions/{number}/approve", dependencies=[passcode])
    async def approve(project_id: str, number: int, body: Approval) -> Version:
        return store.approve(project_id, number, body.reviewer.strip())

    @app.post("/v1/projects/{project_id}/versions/{number}/send", dependencies=[passcode])
    async def send(project_id: str, number: int) -> Sent:
        found = store.version(project_id, number)
        if found.status != "approved":
            raise BaselineNotApproved(f"version {number} is not approved, so it cannot be sent")
        outbox = settings.data_dir / "outbox"
        outbox.mkdir(parents=True, exist_ok=True)
        (outbox / f"{project_id}-v{number}.md").write_text(found.proposal_md, encoding="utf-8")
        return Sent(number=number, sent_at=datetime.now(UTC).isoformat())

    return app
