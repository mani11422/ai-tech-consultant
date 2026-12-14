from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from knowledge.answerer import Answerer
from knowledge.api.errors import register_error_handlers
from knowledge.api.guards import RateLimiter, require_passcode
from knowledge.api.schemas import (
    EscalationOut,
    QueryRequest,
    QueryResult,
    ResolveRequest,
    ResolveResult,
)
from knowledge.errors import QuestionTooLong
from knowledge.escalations import EscalationStore
from knowledge.index.embedder import Embedder, create_embedder
from knowledge.index.retriever import Retriever
from knowledge.index.store import IndexStore
from knowledge.llm.client import LLMClient, create_llm_client
from knowledge.llm.prompts import load_prompt
from knowledge.logs import configure_logging
from knowledge.refresh import start_refresh_scheduler
from knowledge.settings import Settings, get_settings

ANSWER_PROMPT = ("answer", 1)


def create_app(
    settings: Settings | None = None,
    *,
    embedder: Embedder | None = None,
    llm: LLMClient | None = None,
) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    embedder = embedder or create_embedder(settings)
    store = IndexStore(settings.index_db_path)
    escalations = EscalationStore(settings.escalations_db_path)
    retriever = Retriever(store, embedder, settings)
    answerer = Answerer(
        settings,
        retriever,
        escalations,
        llm or create_llm_client(settings),
        load_prompt(settings.prompts_dir, *ANSWER_PROMPT),
    )
    passcode = Depends(require_passcode(settings))
    rate_limit = Depends(
        RateLimiter(settings.llm_rate_limit_per_minute, settings.trusted_proxy_hops)
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        scheduler = (
            start_refresh_scheduler(settings, embedder) if settings.refresh_enabled else None
        )
        yield
        if scheduler is not None:
            scheduler.shutdown(wait=False)
        store.close()
        escalations.close()

    app = FastAPI(title="knowledge", lifespan=lifespan)
    register_error_handlers(app)
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {
            "status": "ok",
            "service": "knowledge",
            "llm_provider": settings.llm_provider,
        }

    @app.post("/v1/query", dependencies=[passcode, rate_limit])
    async def query(body: QueryRequest) -> QueryResult:
        question = body.question.strip()
        if len(question) > settings.question_max_chars:
            raise QuestionTooLong(
                f"questions are limited to {settings.question_max_chars} characters"
            )
        top_k = min(body.top_k or settings.query_default_top_k, settings.query_max_top_k)
        return await answerer.ask(question, top_k)

    @app.get("/v1/escalations")
    async def list_escalations() -> list[EscalationOut]:
        return [EscalationOut(**vars(e)) for e in escalations.list()]  # type: ignore[arg-type]

    @app.post("/v1/escalations/{escalation_id}/resolve", dependencies=[passcode])
    async def resolve(escalation_id: str, body: ResolveRequest) -> ResolveResult:
        vector = None
        if body.applies_generally:
            question = escalations.question(escalation_id)
            vector = embedder.embed_documents([f"{question}\n{body.answer}"])[0]
        escalations.resolve(
            escalation_id, body.answer.strip(), body.expert.strip(), body.applies_generally, vector
        )
        return ResolveResult(id=escalation_id, status="resolved", indexed=body.applies_generally)

    return app
