# AI Tech Consultant

An internal tool for a small software company:

- **Knowledge**: answers product questions from the Brilliant Directories help center, with citations, and escalates to a human when unsure.
- **Inbox**: drafts customer email replies from Knowledge answers; a human reviews them until a category earns autonomy.
- **Scopes**: turns client meeting transcripts into requirements, estimates and a proposal, and diffs follow-ups against the approved baseline.

Architecture and deployment: [DESIGN.md](DESIGN.md). Current work: [PLAN.md](PLAN.md). UI rules: [docs/design-system.md](docs/design-system.md).

## Requirements

- Node 22 or later
- Python 3.12 or later (`PYTHON` env var selects the interpreter for setup)
- Docker, only for the production image

## Run locally

```powershell
npm run setup               # .env (if missing), npm install, one venv per Python service
npm run dev                 # knowledge :8001, inbox :8002, scoping :8003, web :5173
npm run smoke               # in a second terminal: checks every /health
```

Open http://localhost:5173. The default `.env` uses the `stub` LLM provider, so no key is needed and generated text is marked `[stub]`. For real answers set `LLM_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` in `.env` and restart.

The help center index is not in git. Until it is built, Knowledge has no evidence and escalates every question:

```powershell
npm run ingest -- --limit 200    # crawls about 1 article a second; omit --limit for all of them
npm run index                    # downloads the embedding model on first use
```

## Commands

| Command                                                     | Does                                                                                                                        |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `npm run setup`                                             | installs Node workspaces and creates `services/*/.venv`                                                                     |
| `npm run dev`                                               | runs all four processes with reload                                                                                         |
| `npm run test`                                              | pytest for Python services, vitest for inbox and web                                                                        |
| `npm run lint`                                              | ruff, eslint, prettier, tsc                                                                                                 |
| `npm run format`                                            | ruff format and prettier                                                                                                    |
| `npm run eval`                                              | runs the eval suites and writes `evals/summary.*`; model suites are skipped without a key; see [EVALS.md](EVALS.md)         |
| `npm run ingest -- --limit 20`                              | crawls the help center into `data/knowledge/ingest.sqlite`; also `--full`, `--resume`                                       |
| `npm run index`                                             | chunks, embeds and indexes crawled articles into `data/knowledge/index.sqlite`; only changed articles are redone            |
| `npm run search -- "how do I change my logo" --mode hybrid` | searches the index; modes `vector`, `keyword`, `hybrid`                                                                     |
| `npm run describe-images -- --limit 10`                     | describes screenshots with the FAST model and indexes them; on the stub it only reports the pending count                   |
| `npm run snapshot`                                          | copies the index into `deploy/data/knowledge` for the image; see [docs/api/knowledge.md](docs/api/knowledge.md) for the API |
| `npm run smoke`                                             | health check; `-- --base-url http://localhost:7860` for the image                                                           |
| `npm run docker:up`                                         | builds and runs the production image on :7860                                                                               |

## Layout

```
services/knowledge   Python, FastAPI    crawl, index, answer, escalate
services/inbox       TypeScript, Express classify, draft, review, autonomy
services/scoping     Python, FastAPI    scoping agents, projects, baselines, diffs
web                  React, Vite        one app, four workspaces
prompts/<service>    versioned prompts, <name>.v<N>.md
evals                eval suites and runner
config               pricing.json and other non-secret config
deploy               Dockerfile, Procfile, Caddyfile, prebuilt knowledge snapshot
scripts              setup, venv runner, smoke check
```
