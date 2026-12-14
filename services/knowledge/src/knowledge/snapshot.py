import argparse
import sqlite3
import sys

from knowledge.settings import get_settings


def main(argv: list[str] | None = None) -> int:
    argparse.ArgumentParser(
        prog="python -m knowledge.snapshot",
        description="Copy the index into deploy/data/knowledge so the image ships it.",
    ).parse_args(argv)
    settings = get_settings()
    if not settings.index_db_path.is_file():
        sys.stderr.write(f"no index at {settings.index_db_path}; run npm run index first\n")
        return 1
    settings.snapshot_dir.mkdir(parents=True, exist_ok=True)
    target = settings.snapshot_dir / settings.index_db_path.name
    # The backup API gives a consistent copy even if an indexer is writing.
    source = sqlite3.connect(f"{settings.index_db_path.resolve().as_uri()}?mode=ro", uri=True)
    destination = sqlite3.connect(target)
    try:
        source.backup(destination)
        destination.execute("VACUUM")
    finally:
        destination.close()
        source.close()
    size_mb = target.stat().st_size / 1_000_000
    sys.stdout.write(f"snapshot {target} {size_mb:.1f} MB\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
