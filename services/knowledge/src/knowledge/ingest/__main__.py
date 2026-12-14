import argparse
import asyncio
import sys

from knowledge.errors import SourceUnavailable
from knowledge.ingest.run import Mode, run_ingest
from knowledge.logs import configure_logging
from knowledge.settings import get_settings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m knowledge.ingest", description="Crawl the help center into SQLite."
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--limit", type=int, metavar="N", help="sync sitemap, crawl N pending pages")
    mode.add_argument("--full", action="store_true", help="sync sitemap, crawl all pending pages")
    mode.add_argument("--resume", action="store_true", help="crawl pending pages, skip sitemap")
    args = parser.parse_args(argv)
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be at least 1")

    settings = get_settings()
    configure_logging(settings.log_level)
    if args.limit is not None:
        selected = Mode.LIMIT
    elif args.full:
        selected = Mode.FULL
    else:
        selected = Mode.RESUME

    try:
        report = asyncio.run(run_ingest(settings, selected, args.limit))
    except SourceUnavailable as exc:
        sys.stderr.write(f"ingest aborted: {exc}\n")
        return 1
    sys.stdout.write(report.line() + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
