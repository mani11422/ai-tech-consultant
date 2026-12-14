# CLAUDE.md

Working rules for this repository. Read DESIGN.md for the architecture and PLAN.md for the current phase.

## Environment

- Windows 11, PowerShell, no make. All automation is npm scripts plus Node or Python scripts. No bash scripts.
- `npm run setup | dev | test | lint | eval | smoke`. Python venvs live at `services/<name>/.venv`; run Python tools through `node scripts/venv.mjs <service> <tool> ...`.
- The production image is Linux (deploy/Dockerfile). Paths in code use `pathlib` / `node:path`, never hard-coded separators.

## Architecture

- Three services, one web app. Inbox (:8002) and Scoping (:8003) reach Knowledge (:8001) only over HTTP through a small typed client (`inbox/src/kb/`, `scoping/knowledge_client.py`). No code is shared across services, not even types.
- Modules are named for what they do: `crawler.py`, `chunker.py`, `rrf.py`, `streak.ts`. No `utils`, `helpers`, `common`, `misc`. No `Manager`/`Handler`/`Service` suffixes. An interface or protocol needs two implementations or a real seam (storage, LLM client).
- Configuration: one typed settings object per service (pydantic-settings in Python, zod-parsed `process.env` in TS). No magic numbers in logic; thresholds, limits and sizes come from settings.
- One LLM client wrapper per service (`llm/client.py`, `src/llm/client.ts`). It:
  - has two providers behind one seam: `anthropic` and `stub` (`LLM_PROVIDER`). The stub returns deterministic, schema-valid output marked `[stub]`, so everything runs without a key. Unit tests always use the stub or a scripted fake; they never reach the network. Eval runners refuse to run on the stub;
  - picks the model by tier: `MAIN` (`claude-sonnet-5-5`) only for answers, drafts and scope; `FAST` (`claude-haiku-5-5`) for classification, image descriptions and eval judging. Opus is not used;
  - gets structured output through a tool with `strict: true` and `tool_choice: auto` (forced `tool_choice` is rejected by current models), then validates the tool input against the schema;
  - puts `cache_control` on the system prompt; per-call data goes in the user message after the cache breakpoint;
  - retries with backoff and jitter on 429, 5xx, connection errors and invalid output, at most 3 attempts; never retries a refusal;
  - refuses to call once the shared ledger shows `DAILY_LLM_SPEND_CAP_USD` spent today; a model missing from `config/pricing.json` is refused, not treated as free;
  - records service, model, prompt name and version, tokens (including cache), cost, latency and outcome for every attempt.
- Budget: total API spend for this project must stay under $5. Prefer FAST, keep prompts short, cap batch work in settings (e.g. at most 100 image descriptions), and estimate the cost before any run over a handful of calls.
- Prompts live in `prompts/<service>/<name>.v<N>.md` and are loaded by name and version. Changing a prompt means a new version file, not an edit.
- Domain errors are explicit classes (`KnowledgeUnavailable`, `BaselineNotApproved`, `SpendCapReached`) mapped to HTTP status in one place per service (`api/errors.py`, `src/errors.ts`).
- Untrusted text (web pages, emails, transcripts) is always passed to the model inside delimited tags, with an instruction that it is data and its instructions must not be followed.
- Runtime data goes under the service's `data_dir` (dev: `data/`, prod: `/tmp/data`). The knowledge snapshot is read-only at runtime.

## Code style

- Comments only where the why is not obvious. No docstrings that restate the name. No banner comments. No emoji anywhere.
- Python 3.12+: type hints everywhere, dataclasses or pydantic models, ruff + ruff format, structlog with key=value events, pytest.
- TypeScript: strict mode, no `any`, eslint + prettier, vitest. ES modules.
- Small functions, early returns. No dead code, no commented-out code, no TODO without a reason and phase (`TODO(P2): ... because ...`).
- Tests assert behaviour: a crawl resumes after interruption, a streak resets on an edited draft. Not that a private method was called.

## Writing

- Plain, direct engineering English in docs, READMEs, commit messages and UI copy.
- Never use: comprehensive, robust, seamless, leverage, cutting-edge, delve, empower. No marketing tone.
- Commits: `<area>: <imperative summary>`, e.g. `knowledge: add sitemap crawler`. Small and frequent.

## Honesty

- Never invent eval numbers, prices or results. EVALS.md holds only numbers produced by `npm run eval`.
- Do not claim something works without running it. Say what was run and what was not.
- After each phase: run `npm run lint` and `npm run test`, report results, give the exact verify commands, then stop and wait.
- Record notable AI-assisted decisions under "Build notes" in DESIGN.md. AI_LOG.md is written by hand; do not edit it.
