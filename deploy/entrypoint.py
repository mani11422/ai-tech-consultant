"""Container entrypoint: prepare runtime data, then hand over to honcho."""

import os
import sys
from pathlib import Path

SERVICES = ("knowledge", "inbox", "scoping")
HONCHO = "/opt/venvs/runtime/bin/honcho"
PROCFILE = "/app/deploy/Procfile"


def prepare_runtime_dirs(data_root: Path) -> None:
    for service in SERVICES:
        (data_root / service).mkdir(parents=True, exist_ok=True)


def main() -> None:
    prepare_runtime_dirs(Path(os.environ.get("DATA_ROOT", "/tmp/data")))
    sys.stdout.flush()
    os.execv(HONCHO, [HONCHO, "start", "-f", PROCFILE, "-d", "/app"])


if __name__ == "__main__":
    main()
