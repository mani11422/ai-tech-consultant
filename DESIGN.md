# Design

## Purpose

An internal tool for a small SaaS company with three jobs:

1. **Knowledge Brain** answers product questions from the Brilliant Directories help center, including what its screenshots show, with citations. When it cannot answer with confidence it escalates to a human.
2. **Inbox Agent** drafts replies to customer email using the Knowledge Brain. A human reviews every draft until a category earns autonomy through a streak of unedited approvals.
3. **Meeting to Scope** turns client meeting transcripts into requirements, feasibility notes, scope, estimates and a proposal. Follow-up meetings are diffed against the approved baseline. Every stage is gated by human approval.

## Services

| Service   | Stack                   | Port | Owns                                                       |
| --------- | ----------------------- | ---- | ---------------------------------------------------------- |
| knowledge | Python, FastAPI         | 8001 | crawl, index (SQLite + numpy), answers, escalations        |
| inbox     | TypeScript, Express     | 8002 | classification, drafts, review queue, autonomy, feedback   |
| scoping   | Python, FastAPI         | 8003 | scoping agents, projects, baselines, diffs                 |
| web       | React, Vite, TypeScript | 5173 | one app with Knowledge, Inbox, Scopes and Evals workspaces |

Inbox and Scoping call Knowledge over HTTP only. Each keeps its own small typed client and its own copy of the response types. This keeps the services independently deployable and keeps the contract visible: if Knowledge changes a response, the clients fail their tests rather than silently compiling.

Each service has one settings object, one LLM client wrapper, one place that maps domain errors to HTTP status, and its own prompts under `prompts/<service>/`.

## Data

| Data                                                     | Where (dev)       | Where (prod)                                     | Lifetime              |
| -------------------------------------------------------- | ----------------- | ------------------------------------------------ | --------------------- |
| Knowledge snapshot (SQLite, vectors, image descriptions) | `data/knowledge/` | `/app/deploy/data/knowledge` (in image, Git LFS) | rebuilt by ingest     |
| Escalations, reviews, autonomy state, scope versions     | `data/<service>/` | `/tmp/data/<service>`                            | lost on Space restart |
| LLM call records and spend ledger                        | `data/<service>/` | `/tmp/data/<service>`                            | lost on Space restart |

The Space disk is not persistent, so the expensive part (the crawled and indexed help center) is built offline and shipped inside the image. Runtime state is cheap and is re-seeded on startup so the demo never opens empty.

## Deployment

Target: one Hugging Face Docker Space. One container, one public port (7860).

```
browser ──> :7860 Caddy ──┬── /               static web build
                          ├── /api/knowledge  127.0.0.1:8001
                          ├── /api/inbox      127.0.0.1:8002
                          └── /api/scoping    127.0.0.1:8003
```

- `deploy/Dockerfile` is multi-stage: Node builds the web app and the inbox service; the runtime stage is `python:3.12-slim` with the Node binary and Caddy copied in, and one venv per Python service.
- `deploy/entrypoint.py` prepares `/tmp/data`, runs seeds, then hands over to honcho, which runs the three services and Caddy from `deploy/Procfile`. If any process exits, honcho stops the rest and the container exits, so the Space restarts it instead of serving a half-working app.
- The container runs as user 1000 (Space requirement). Secrets are Space secrets exposed as env vars.
- Caddy strips the `/api/<service>` prefix, so services serve the same routes in dev and prod. The browser talks to one origin in prod, so CORS is only enabled in dev (`CORS_ORIGINS`).
- The web app reads API base URLs from `VITE_*_API_BASE` at build time: `http://localhost:800x` in dev, `/api/<service>` in the image.
- `docker-compose.yml` runs the same image locally on :7860.
- HF builds from a `Dockerfile` at the Space repo root, and its README needs Space front matter. The deploy script (P5) assembles that bundle; this repo keeps the Dockerfile in `deploy/`.

## Public demo safety

- `DEMO_PASSCODE`: the web app asks for it once and sends it as the `X-Demo-Passcode` header; every mutating endpoint requires it and answers 401 without it. Unset means no gate (local dev). The web app keeps the passcode in `sessionStorage`, so it lasts for one browser tab.
- Per-IP rate limit on endpoints that call the LLM (`LLM_RATE_LIMIT_PER_MINUTE`). Behind Caddy and the HF proxy the client IP comes from `X-Forwarded-For`; only the proxy hops we control are trusted.
- Daily spend cap (`DAILY_LLM_SPEND_CAP_USD`, default $2) computed from recorded token usage and `config/pricing.json`. A model with no price configured is refused rather than treated as free.

## LLM usage and budget

Total API spend for the project must stay under $5, so cost is designed in rather than watched.

- **Providers.** `LLM_PROVIDER=stub|anthropic`. The stub generates deterministic, schema-valid output from the requested schema, with every string marked `[stub]`. Every service, endpoint, screen and test works on it; switching to real calls is an `.env` change. Eval runners refuse to run on the stub because its scores would mean nothing.
- **Two tiers.** `LLM_MODEL_MAIN` (`claude-sonnet-5-5`) for answers, drafts and scope documents, where quality is the product. `LLM_MODEL_FAST` (`claude-haiku-5-5`) for classification, image descriptions and eval judging. Opus is not used.
- **Caching.** Each prompt version's system text and tool schema form a stable prefix with a cache breakpoint; untrusted per-call data comes after it.
- **Caps.** Image descriptions are capped at `KNOWLEDGE_MAX_IMAGE_DESCRIPTIONS` (100). Retries are capped at 3 attempts and recorded, so a retry storm shows up in spend.
- **One ledger.** All three services write call records to one SQLite file (`LLM_LEDGER_PATH`) with an identical `llm_calls` table, and each checks today's total across all services before calling. This is the one piece of state the services share. It is a data contract, not shared code; it exists so the cap is a true total rather than three separate caps.
- **Limits of the cap.** It is daily, and in production the ledger lives in `/tmp`, so a Space restart resets it. It does not enforce the lifetime $5. Set a spend limit on the Anthropic account as the hard backstop.

## Retrieval

- **Chunks.** The default `sections` strategy splits on headings and keeps a section whole when it fits in 500 estimated tokens (4 characters per token). Short neighbouring sections are merged up to 350 tokens. Long sections are split on natural boundaries: a heading stays with what follows, a lead-in ("To change the logo:") stays with its numbered list or table, tables split by rows with the header repeated, then list items, then sentences. Only pieces of a long section carry a 60-token overlap. A `fixed` 500-token strategy exists for comparison in evals. Each chunk's id is a hash of article id, section path and position, so re-chunking an unchanged section gives the same id.
- **Vectors in SQLite, searched with numpy, instead of Chroma.** The help center is about 1,560 articles and a few thousand chunks. At 384 dimensions that is a few MB of float32, and a brute-force cosine search over it (one matrix-vector product) takes milliseconds. A vector database adds a dependency, its own on-disk format and a second store to keep consistent with the keyword index, without any benefit at this size. With vectors in the same SQLite file as the chunks and the FTS5 table, an article's chunks, vectors and keyword rows change in one transaction, so a removed article can never be cited from one index while gone from the other. The snapshot is one file. Revisit if the corpus grows past roughly a few hundred thousand chunks.
- **Embeddings.** `BAAI/bge-small-en-v1.5` through fastembed (ONNX, CPU, no API cost). Queries get the bge retrieval instruction; passages do not.
- **Search.** Keyword search is FTS5 BM25 over the chunk text with its title and section path. Hybrid takes the vector top 20 and the keyword top 20 and fuses them with reciprocal rank fusion (`k=60`). Every hit records which retriever found it and at what rank.
- **Incremental indexing.** The indexer reads the crawl database read-only, so it runs while a crawl is writing. It compares each article's content hash with what it last indexed, re-embeds only chunks whose text changed, deletes chunks that disappeared, and deletes every chunk of an article that is no longer active. A change to the chunking settings or embedding model triggers a full rebuild.
- **Images.** Screenshots are described by the FAST model into a fixed structure (summary, UI labels, fields or settings, steps shown, uncertainty), cached by the hash of the image bytes, and indexed as their own chunk linked to the article and the image URL. Images in articles with more numbered steps and settings words go first, up to `KNOWLEDGE_MAX_IMAGE_DESCRIPTIONS`. On the stub provider nothing is described or indexed, because placeholder text would pollute search; the command reports how many are pending.

## Open decisions

- Whether autonomy thresholds are per category or per sender domain. Decide in P2.
