import argparse
import io
import sys

from knowledge.index.embedder import create_embedder
from knowledge.index.retriever import Retriever, SearchHit, SearchMode
from knowledge.index.store import IndexStore
from knowledge.logs import configure_logging
from knowledge.settings import get_settings

PREVIEW_CHARS = 160


def format_hit(rank: int, hit: SearchHit) -> str:
    chunk = hit.chunk
    found_by = ", ".join(f"{name}#{pos}" for name, pos in sorted(hit.found_by.items()))
    section = " > ".join(chunk.section_path) or "(top)"
    preview = " ".join(chunk.text.split())[:PREVIEW_CHARS]
    return (
        f"{rank}. [{hit.score:.4f}] ({found_by}) {chunk.title} :: {section} [{chunk.kind}]\n"
        f"   {chunk.url}\n"
        f"   {preview}"
    )


def main(argv: list[str] | None = None) -> int:
    settings = get_settings()
    parser = argparse.ArgumentParser(
        prog="python -m knowledge.search", description="Search the help-center index."
    )
    parser.add_argument("query")
    parser.add_argument(
        "--mode", choices=[m.value for m in SearchMode], default=settings.search_default_mode
    )
    parser.add_argument("--k", type=int, default=settings.search_default_k)
    args = parser.parse_args(argv)

    configure_logging(settings.log_level)
    # Help-center text has arrows and guillemets that the Windows console code page cannot encode.
    if isinstance(sys.stdout, io.TextIOWrapper):
        sys.stdout.reconfigure(encoding="utf-8")
    if not settings.index_db_path.is_file():
        sys.stderr.write(f"no index at {settings.index_db_path}; run npm run index first\n")
        return 1
    store = IndexStore(settings.index_db_path)
    try:
        hits = Retriever(store, create_embedder(settings), settings).search(
            args.query, SearchMode(args.mode), args.k
        )
    finally:
        store.close()
    if not hits:
        sys.stdout.write("no results\n")
    for rank, hit in enumerate(hits, start=1):
        sys.stdout.write(format_hit(rank, hit) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
