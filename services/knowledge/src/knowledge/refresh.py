import asyncio

import structlog
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from knowledge.errors import KnowledgeError
from knowledge.index.chunker import create_chunker
from knowledge.index.embedder import Embedder
from knowledge.index.indexer import Indexer, IndexReport, config_key
from knowledge.index.source import IngestSource
from knowledge.index.store import IndexStore
from knowledge.ingest.run import Mode, run_ingest
from knowledge.settings import Settings

log = structlog.get_logger()


def _index(settings: Settings, embedder: Embedder) -> IndexReport:
    # Its own connections: the API keeps serving from its own while this thread writes.
    source = IngestSource(settings.ingest_db_path)
    store = IndexStore(settings.index_db_path)
    try:
        indexer = Indexer(source, store, embedder, create_chunker(settings), config_key(settings))
        return indexer.run()
    finally:
        store.close()
        source.close()


async def refresh(settings: Settings, embedder: Embedder) -> None:
    """Incremental crawl (only changed sitemap entries are fetched), then incremental index."""
    try:
        crawl = await run_ingest(settings, Mode.FULL, None)
        log.info("refresh_crawled", report=crawl.line())
        report = await asyncio.to_thread(_index, settings, embedder)
        log.info("refresh_indexed", report=report.line())
    except KnowledgeError as exc:
        log.error("refresh_failed", error=str(exc))


def start_refresh_scheduler(settings: Settings, embedder: Embedder) -> AsyncIOScheduler:
    scheduler = AsyncIOScheduler(timezone="UTC")
    scheduler.add_job(
        refresh,
        "cron",
        hour=settings.refresh_hour_utc,
        args=[settings, embedder],
        max_instances=1,
        coalesce=True,
    )
    scheduler.start()
    return scheduler
