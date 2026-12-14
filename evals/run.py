"""Runs the eval suites and writes results.csv, summary.json and summary.md.

Suites that need a model are skipped, with the reason, unless LLM_PROVIDER=anthropic.
--dry-run executes them on the stub to check the code runs; their numbers are thrown away.
"""

import argparse
import csv
import json
import os
import subprocess
import sys
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

EVALS_DIR = Path(__file__).resolve().parent
ROOT = EVALS_DIR.parent


@dataclass(frozen=True)
class Suite:
    name: str
    title: str
    service: str
    script: str
    needs_model: bool
    args: tuple[str, ...] = ()


SUITES = (
    Suite("retrieval", "Help-center retrieval", "knowledge", "retrieval_suite.py", False),
    Suite("inbox_rules", "Inbox rules (no model)", "inbox", "inbox_rules_suite.ts", False),
    Suite("scoping_checks", "Scoping checks (no model)", "scoping", "scoping_suite.py", False),
    Suite("classification", "Email classification", "inbox", "llm_classification_suite.ts", True),
    Suite(
        "model_comparison",
        "Classification on the MAIN model, to compare with FAST",
        "inbox",
        "llm_classification_suite.ts",
        True,
        ("--tier", "main"),
    ),
    Suite("drafting", "Reply drafting", "inbox", "llm_drafting_suite.ts", True),
    Suite("scope_extraction", "Requirement extraction", "scoping", "llm_scope_suite.py", True),
)


def load_env_file() -> None:
    env_file = ROOT / ".env"
    if not env_file.is_file():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        key, separator, value = line.partition("=")
        if separator and value.strip() and not key.strip().startswith("#"):
            os.environ.setdefault(key.strip(), value.strip())


def command(suite: Suite) -> tuple[list[str], Path]:
    service_dir = ROOT / "services" / suite.service
    script = EVALS_DIR / suite.script
    if script.suffix == ".ts":
        return ["node", "--import", "tsx", str(script), *suite.args], service_dir
    python = service_dir / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    return [str(python), str(script), *suite.args], service_dir


def run_suite(suite: Suite, dry_run: bool) -> dict[str, object]:
    has_model = os.environ.get("LLM_PROVIDER") == "anthropic"
    if suite.needs_model and not has_model and not dry_run:
        return {"skipped": "needs a model: set LLM_PROVIDER=anthropic and ANTHROPIC_API_KEY"}
    argv, cwd = command(suite)
    if dry_run and suite.needs_model:
        argv.append("--dry-run")
    done = subprocess.run(argv, cwd=cwd, capture_output=True, text=True, encoding="utf-8")
    for line in reversed(done.stdout.splitlines()):
        if line.startswith("RESULT "):
            return json.loads(line.removeprefix("RESULT "))
    tail = (done.stderr or done.stdout).strip().splitlines()[-5:]
    return {"failed": " | ".join(tail) or f"exit code {done.returncode}"}


def commit() -> str:
    done = subprocess.run(
        ["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True
    )
    return done.stdout.strip() or "unknown"


def write_reports(summary: dict) -> None:
    (EVALS_DIR / "summary.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    with (EVALS_DIR / "results.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(["date", "commit", "suite", "variant", "metric", "value", "unit", "n"])
        for suite in summary["suites"]:
            for m in suite["metrics"]:
                writer.writerow(
                    [summary["generated_at"], summary["commit"], suite["name"], m["variant"],
                     m["metric"], m["value"], m["unit"], m["n"]]
                )  # fmt: skip
    lines = ["# Eval summary", "", f"Run {summary['generated_at']} at commit {summary['commit']}."]
    for suite in summary["suites"]:
        lines += ["", f"## {suite['title']}", ""]
        if suite["status"] != "ran":
            lines.append(f"{suite['status'].capitalize()}: {suite['reason']}")
            continue
        lines += ["| Variant | Metric | Value | Unit | n |", "| --- | --- | --- | --- | --- |"]
        lines += [
            f"| {m['variant']} | {m['metric']} | {m['value']} | {m['unit']} | {m['n']} |"
            for m in suite["metrics"]
        ]
        lines += [""] + [f"- {note}" for note in suite["notes"]] if suite["notes"] else []
    (EVALS_DIR / "summary.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def say(message: str) -> None:
    sys.stdout.write(message + "\n")
    sys.stdout.flush()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--suite", choices=[s.name for s in SUITES], help="run one suite")
    parser.add_argument("--dry-run", action="store_true", help="check model suites run; no results")
    args = parser.parse_args()
    load_env_file()
    if args.dry_run:
        os.environ["LLM_PROVIDER"] = "stub"

    results = []
    failed = False
    for suite in SUITES:
        if args.suite and suite.name != args.suite:
            continue
        say(f"running {suite.name} ...")
        outcome = run_suite(suite, args.dry_run)
        status = "skipped" if "skipped" in outcome else "failed" if "failed" in outcome else "ran"
        failed = failed or status == "failed"
        if args.dry_run and suite.needs_model and status == "ran":
            status, outcome = (
                "skipped",
                {"skipped": "dry run: code ran on the stub, no scores kept"},
            )
        reason = outcome.get("skipped") or outcome.get("failed")
        say(f"  {suite.name}: {status}" + (f" - {reason}" if reason else ""))
        results.append(
            {
                "name": suite.name,
                "title": suite.title,
                "needs_model": suite.needs_model,
                "status": status,
                "reason": reason,
                "metrics": outcome.get("metrics", []),
                "notes": outcome.get("notes", []),
            }
        )

    # A partial or dry run must not overwrite the full results.
    if not args.suite and not args.dry_run:
        write_reports(
            {
                "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
                "commit": commit(),
                "suites": results,
            }
        )
        say("wrote evals/results.csv, evals/summary.json, evals/summary.md")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
