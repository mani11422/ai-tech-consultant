import argparse
import sys

from knowledge.errors import SourceUnavailable
from knowledge.index.chunker import create_chunker
from knowledge.index.embedder import create_embedder
from knowledge.index.indexer import Indexer, config_key
from knowledge.index.source import IngestSource
from knowledge.index.store import IndexStore
from knowledge.logs import configure_logging
from knowledge.settings import get_settings


def main(argv: list[str] | None = None) -> int:
    argparse.ArgumentParser(
        prog="python -m knowledge.index",
        description="Chunk, embed and index active articles; unchanged ones are skipped.",
    ).parse_args(argv)
    settings = get_settings()
    configure_logging(settings.log_level)
    try:
        source = IngestSource(settings.ingest_db_path)
    except SourceUnavailable as exc:
        sys.stderr.write(f"index aborted: {exc}\n")
        return 1
    store = IndexStore(settings.index_db_path)
    try:
        indexer = Indexer(
            source, store, create_embedder(settings), create_chunker(settings), config_key(settings)
        )
        report = indexer.run()
    finally:
        store.close()
        source.close()
    sys.stdout.write(report.line() + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
