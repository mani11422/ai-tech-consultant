"""Runs eval suites. A suite is a directory under evals/ containing cases.jsonl."""

import argparse
import os
import sys
from pathlib import Path

EVALS_DIR = Path(__file__).resolve().parent
ENV_FILE = EVALS_DIR.parent / ".env"


def configured_provider() -> str:
    if "LLM_PROVIDER" in os.environ:
        return os.environ["LLM_PROVIDER"]
    if ENV_FILE.is_file():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            key, _, value = line.partition("=")
            if key.strip() == "LLM_PROVIDER":
                return value.strip()
    return "stub"


def discover_suites() -> list[str]:
    return sorted(p.parent.name for p in EVALS_DIR.glob("*/cases.jsonl"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--suite", help="run one suite by name")
    args = parser.parse_args()

    # Stub output is fake by design; scoring it would produce meaningless numbers.
    provider = configured_provider()
    if provider != "anthropic":
        print(f"refusing to run evals with LLM_PROVIDER={provider}; set it to anthropic", file=sys.stderr)
        return 2

    suites = discover_suites()
    if args.suite:
        suites = [s for s in suites if s == args.suite]
    if not suites:
        print("no eval suites found under evals/ (first suites land in P1C)", file=sys.stderr)
        return 1

    print(f"suites: {', '.join(suites)}", file=sys.stderr)
    print("suite runners are not implemented yet", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
