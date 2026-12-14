import argparse
import asyncio
import sys

import httpx

from knowledge.errors import SourceUnavailable, SpendCapReached
from knowledge.index.chunker import create_chunker
from knowledge.index.embedder import create_embedder
from knowledge.index.images import DescribeReport, ImageDescriber, prioritise
from knowledge.index.indexer import Indexer, config_key
from knowledge.index.source import IngestSource
from knowledge.index.store import IndexStore
from knowledge.ingest.crawler import RequestPacer
from knowledge.llm.client import create_llm_client
from knowledge.llm.prompts import load_prompt
from knowledge.logs import configure_logging
from knowledge.settings import Settings, get_settings

PROMPT_NAME = "describe_image"
PROMPT_VERSION = 1


async def describe(settings: Settings, limit: int | None) -> DescribeReport:
    source = IngestSource(settings.ingest_db_path)
    store = IndexStore(settings.index_db_path)
    indexer = Indexer(
        source, store, create_embedder(settings), create_chunker(settings), config_key(settings)
    )
    try:
        candidates = prioritise(source.active_articles(), source.images())
        async with httpx.AsyncClient(
            headers={"User-Agent": settings.crawl_user_agent},
            timeout=settings.crawl_timeout_seconds,
            follow_redirects=True,
        ) as http:
            describer = ImageDescriber(
                settings,
                store,
                create_llm_client(settings),
                load_prompt(settings.prompts_dir, PROMPT_NAME, PROMPT_VERSION),
                http,
                RequestPacer(settings.crawl_delay_seconds),
                indexer.add_image_chunk,
            )
            return await describer.run(candidates, limit)
    finally:
        store.close()
        source.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m knowledge.index.describe_images",
        description="Describe article screenshots with the FAST model and index each description.",
    )
    parser.add_argument("--limit", type=int, metavar="N", help="describe at most N images this run")
    args = parser.parse_args(argv)
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be at least 1")

    settings = get_settings()
    configure_logging(settings.log_level)
    try:
        report = asyncio.run(describe(settings, args.limit))
    except (SourceUnavailable, SpendCapReached) as exc:
        sys.stderr.write(f"describe_images stopped: {exc}\n")
        return 1
    sys.stdout.write(report.line() + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
