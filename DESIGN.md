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

## Build notes

What was decided, built and checked in each phase.

### 2026-12-14 P0 scaffold

- Assistant: Claude Code (claude-opus-5-5).
- Human decided: product scope, service layout and ports, Windows-first tooling, coding standards, design direction, single-container Hugging Face deployment.
- Assistant wrote: CLAUDE.md, DESIGN.md, PLAN.md, design system and tokens, service skeletons with health endpoints, tooling config, deploy skeleton.
- Assistant chose: honcho as process supervisor (stops the container if any process dies), npm workspaces for inbox and web, self-hosted fonts via Fontsource, `claude-opus-5-5` as default model.
- Checked: `npm run setup`, `npm run lint` (clean), `npm run test` (13 passing), `npm run dev` plus `npm run smoke` (all four up, dev CORS present), production image built and smoked on :7860 through Caddy as uid 1000.
- Not checked: deploy to a real Space (P5); LLM calls (none exist yet).

### 2026-12-14 LLM providers and budget

- Human decided: no API key yet, so a `stub` provider for every service; total API budget under $5; Sonnet 5.5 for answers, drafts and scope, Haiku 5.5 for classification, image descriptions and eval judging; daily cap $2; at most 100 image descriptions; no local Docker rebuilds until deploy.
- Assistant chose: one shared SQLite ledger so the daily cap is a single total across services (DESIGN.md explains the trade-off); retries in the wrapper with SDK retries off, so every attempt is recorded; the stub generates output from the request's JSON schema.
- Assistant filled `config/pricing.json` from the Claude API reference's cached price table (2026-11-03). Needs human verification before real runs.
- Checked: wrapper tests in all three services, including the real Anthropic SDK against a mocked HTTP transport (request shape, cache breakpoint, strict tool, 429 retry). No real API call was made.

### 2026-12-14 P1A ingest

- Human decided: scope of P1A (robots, sitemap, manifest, crawler, parser, CLI), crawl defaults (3 workers, 1s delay, 20s timeout, 3 attempts), test list.
- Assistant checked robots.txt first: articles under `/support/solutions/` are allowed; search, tickets, login and `/helpdesk/` (except attachments) are not; no Crawl-delay.
- Assistant chose: own RFC 9309 robots matcher because `urllib.robotparser` ignores the `*` and `$` wildcards the site uses; a global request pacer (1 request start per second) rather than a per-worker delay; hashing the parsed article rather than raw HTML because pages carry rotating banners; a `seq` column on `pages` to keep sitemap order; test fixtures trimmed to the article element plus one banner.
- Found and fixed during the real run: images wrapped in `<strong>` produced `**![](...)**`.
- Checked: 51 knowledge tests; real run `--limit 20` (20 stored, 0 failed, 79 images); a second run skipped the 20 unchanged pages.

### 2026-12-14 PW-1 web shell and Knowledge workspace

- Human decided: stack (react-router, TanStack Query, CSS modules on tokens.css, no component library), the Knowledge API contract, the screens and states, a mock layer behind `VITE_USE_MOCKS`, the passcode gate behaviour.
- Assistant chose: `X-Demo-Passcode` as the header name (recorded in DESIGN.md for the backend); one `Transport` seam shared by `fetch`, the mock layer and tests, so mocks exercise the real typed client; zod checks on every response, shown as "sent a response this app does not understand" rather than a broken render; citation markers that point past the received sources stay literal text; mock answers paraphrase real help center articles from the P1A crawl, with their real URLs and screenshots.
- Found while checking screenshots and fixed: a trailing full stop wrapped alone after `[1][2]`; "now ago" in the escalation panel; the open-escalation count did not refresh after an escalated answer.
- Checked: `npm run lint` (clean), `npm run test` (web 27, inbox 16, knowledge 51, scoping 17 passing), `npm run build --workspace web`, screenshots of the mocked app at 1280x800 in headless Chrome.
- Not checked: against the real Knowledge API (not built yet); the 401 path against a real server; browsers other than Chrome.

### 2026-12-14 PW-2 Inbox workspace and inbox API contract

- Human decided: the endpoint list, the three-pane layout, the review actions and that edit, reject and escalate need a reason, the kb_unavailable banner text, the locked categories, the mocks built from `emails.json`, and that the contract is written before the backend so P2 implements it as written.
- Assistant wrote `docs/api/inbox.md`. Choices there: `draft.status` (`drafted`, `kb_unavailable`, `needs_human`) is fixed at drafting so the UI can explain why a draft needs a person after it is reviewed; `GET /v1/emails/{id}` returns `{email, thread, draft, review}` so one request fills the reading and draft panes; `process` answers 200 with `kb_unavailable` when Knowledge is down and 503 only when the LLM is down; approve with changed text is a 422, not a silent edit; escalate leaves the streak unchanged, edit and reject reset it and switch autonomy off; enabling autonomy on a locked or ineligible category is a 409 with a reason; unknown policy flag kinds must be tolerated by clients.
- Assistant chose: the list fetches all email once and filters on the client, so the filter tabs show counts without four requests; the reviewer name is typed once and kept in localStorage, sent as `reviewer` on every review; the mock transport now dispatches to one mock per service, and the inbox mock is an in-memory mailbox that applies the contract's validation and streak rules, so tests exercise the real client against it; email bodies, including the prompt-injection email, render as plain text.
- Also: `services/inbox/data/` is now tracked via `.gitignore` exceptions; the shared age formatting moved to `web/src/ui/time.ts`; a shared `Switch` replaced the escalation panel's own.
- Found while checking screenshots and fixed: two sibling components shared a React key, the draft header shrank when the draft was long, history timestamps wrapped.
- Checked: `npm run lint` (clean), `npm run test` (web 44, inbox 16, knowledge 72, scoping 17 passing), `npm run build --workspace web`, screenshots of the mocked Inbox at 1280x800 in headless Chrome (`docs/screenshots/inbox/`).
- Not checked: against a real inbox service (P2 not built); keyboard shortcuts beyond j/k, a and e in tests; browsers other than Chrome.

### 2026-12-14 P1B index and retrieval

- Human decided: two chunking strategies (sections, fixed 500) behind one interface; numpy brute-force cosine over vectors in SQLite instead of ChromaDB; fastembed `BAAI/bge-small-en-v1.5` locally; FTS5 BM25; RRF with k=60 over vector top 20 and keyword top 20; image descriptions with FAST, cached by image hash, capped, and never indexed on the stub; deactivated articles lose all chunks; index while the crawl runs, reading its database without writing.
- Assistant chose: 4 characters per token as the size estimate (no tokenizer dependency); a lead-in paragraph is kept with the following numbered list or table when it ends with ":" or is at most 80 tokens; tables split by rows with the header repeated; vectors, chunks and FTS rows in one SQLite file so an article changes in one transaction; a config key (strategy, sizes, model) that forces a rebuild when it changes; re-embedding only chunks whose content hash changed; image priority = 2 x numbered steps + settings words; keyword queries drop stopwords and OR the remaining terms.
- Found and fixed: the search CLI crashed on the Windows console code page on characters like "←"; it now writes UTF-8.
- Checked: 72 knowledge tests (21 new); full index of the finished crawl, 1,560 articles into 5,054 chunks in 1,037 s on CPU; a second run indexed nothing in 0.3 s; `describe-images` on the stub reported 6,295 candidate images and 100 pending, wrote nothing; 5 email queries in all three modes.
- Seen in those 5 queries, not yet measured: vector search put a relevant article first for all 5; keyword search was often thrown off by numbers ("10", "5") matching numbered steps and by long API reference pages, and in 3 of 5 queries it pulled hybrid below vector. To be decided with retrieval evals, not by tuning on 5 queries.
- Not checked: real image descriptions (no API key); the fixed strategy on real data.

### 2026-12-14 P1C answer and escalate

- Human decided: the endpoints and web contract; threshold then MAIN model; citation ids mapped by code, the model never writes URLs; resolve indexes only general answers; passcode, per-IP limit, stub answer, snapshot command, daily refresh. Also weighted RRF (vector 2, keyword 1) and no digits in keyword queries.
- Assistant chose: the threshold applies to cosine similarity (RRF scores are not comparable across questions); 0.70 after measuring 8 on-topic questions (0.71 to 0.78) and 7 off-topic ones (0.52 to 0.72); an answer citing nothing escalates; expert answers are searched as extra evidence with an empty URL; endpoints are async so shared SQLite connections stay on one thread.
- Checked: knowledge tests, and a live stub server: an answered query, an escalated one, the escalation list, refresh scheduler start, snapshot copy (32.8 MB).
- Not checked: real model answers (no API key); the web app against this server; the daily job actually firing; the Docker image.

### 2026-12-14 P2 Inbox service

- Human decided: implement `docs/api/inbox.md` exactly, the classify, Knowledge, draft, policy pipeline, the flag types, the test list, and a 17:30 deadline.
- Assistant chose: any policy flag or an `insufficient_evidence` answer sends the draft to a person; a prompt injection raises the risk to high; `kb_unavailable` drafts are never sent by autonomy (contract line added); an autonomy send is recorded as a review by `autonomy`; "no product claims" without Knowledge is a prompt instruction backed by mandatory review, not verified in code.
- Found in the live check and fixed: the stub provider could not generate nullable fields, so `process` failed; the tests had used a scripted provider only. Also Knowledge expert answers have an empty source `url`, which the client would have rejected.
- Checked: `npm run lint` and tests in `services/inbox` (37 passing); `npm run dev:inbox` on the stub with the web app on real data (list and detail on screen); the web client's schemas against the live service for list, detail, process, review, autonomy and audit.
- Not checked: the anthropic provider (no key); a live Knowledge call (it was not running); the Docker image.

### 2026-12-14 P3 meeting to scope

- Human decided: the pipeline stages and the API shape; 1,500-token chunks with overlap; quotes verified in code; feasibility through Knowledge over HTTP; totals and a 15% buffer computed in code; FAST model for follow-up matching; approval gates sending and follow-ups.
- Assistant chose: the proposal is assembled in code from the structured scope, so it cannot promise or price anything outside it; requirements needing clarification are removed from deliverables and listed as open questions; each extraction chunk sees earlier requirements and can mark a revision; a failed Knowledge call marks the remaining requirements unchecked; an extra transcript endpoint so the UI can submit seeded meetings; the stub builds marked output from the request.
- Placeholder, not a real price: INR 1,500 per hour.
- Checked: 26 scoping tests; live stub run of both services on meetings A and C (10 then 14 requirements, all quotes verified, 409 before approval).
- Not checked: any real model output (extraction quality, matching, estimates against `scope_reference.json`); the web UI against this service.

### 2026-12-14 PW-3 Scopes and Evals screens, local demo

- Human decided: no deployment, the demo runs on localhost; the screens, tabs and gating; mocks seeded from the transcripts and the reference scope.
- Assistant chose: `npm run setup` creates `.env` from the example; loopback calls without `X-Forwarded-For` skip the Knowledge rate limit; the proposal is rendered by a small headings-and-lists renderer rather than a Markdown library; the Evals screen reads `evals/summary.json` at build or dev-server time.
- Checked: web lint, 49 tests and build; 90 Knowledge tests; `npm run setup` and `npm run dev` from a clean clone (on D:, web moved to port 5174); the scoping client's schemas against the live stub service.
- Not checked: the Scopes and Evals screens in a real browser; a real model; the follow-up flow by hand.

### 2026-12-14 Evals and no-model mode

- Human decided: no API key today; the system must work for a reviewer with their own key and degrade honestly without one; no stub or hand-written output presented as model output.
- Assistant chose: an extractive answer when no model is configured; a notice on stub proposals; hand-written retrieval, quote and diff cases, labelled as unreviewed; model suites skip with a reason, and `--dry-run` executes them without keeping scores.
- Found: rules alone catch 13 of 31 emails that should escalate; hybrid retrieval did not beat vector search on the 21 answerable cases.
- Not checked: any real model output.
