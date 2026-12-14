# Design

## Purpose

An internal tool for a small software company with three jobs:

1. **Knowledge** answers product questions from the Brilliant Directories help center, with citations. When the evidence is weak it escalates to a person.
2. **Inbox** drafts replies to customer email using Knowledge. A person reviews every draft until a category earns autonomy through a streak of unedited approvals.
3. **Scoping** turns client meeting transcripts into requirements, feasibility notes, a scope, estimates and a proposal. A follow-up meeting is compared with the approved baseline. A person approves each version before it can be sent or built on.

The common thread: the model proposes, code checks what can be checked, and a person decides what goes to a customer.

## Architecture

```mermaid
flowchart LR
    U[Browser] --> W[web<br/>React, :5173]
    W --> K[knowledge<br/>FastAPI, :8001]
    W --> I[inbox<br/>Express, :8002]
    W --> S[scoping<br/>FastAPI, :8003]
    I -- "POST /v1/query" --> K
    S -- "POST /v1/query" --> K
    H[Help center site] -- "npm run ingest" --> KI[(ingest.sqlite<br/>index.sqlite)]
    KI --> K
    K --- KE[(escalations.sqlite)]
    I --- ID[(inbox.sqlite<br/>with outbox)]
    S --- SD[(scoping.sqlite<br/>outbox files)]
    K & I & S --- L[(llm_ledger.sqlite)]
    K & I & S -. "when LLM_PROVIDER=anthropic" .-> A[Anthropic API]
```

| Service   | Stack                   | Port | Owns                                                       |
| --------- | ----------------------- | ---- | ---------------------------------------------------------- |
| knowledge | Python, FastAPI         | 8001 | crawl, index, answers, escalations, expert answers         |
| inbox     | TypeScript, Express     | 8002 | classification, drafts, review, autonomy, audit, outbox    |
| scoping   | Python, FastAPI         | 8003 | projects, meetings, scope versions, approval, outbox       |
| web       | React, Vite, TypeScript | 5173 | one app with Knowledge, Inbox, Scopes and Evals workspaces |

Inbox and Scoping reach Knowledge over HTTP only. Each keeps its own small typed client and its own copy of the response types, and no code is shared between services. The cost is some repetition. The gain is that the contracts in [docs/api/](docs/api/) are the only coupling, and a changed response fails a client's validation instead of compiling silently.

Each service has one settings object, one LLM client wrapper, one place that maps domain errors to HTTP status, and its own prompts.

## Data

| Data                             | Where                               | Notes                                         |
| -------------------------------- | ----------------------------------- | --------------------------------------------- |
| Crawled articles                 | `data/knowledge/ingest.sqlite`      | built by `npm run ingest`; not in git         |
| Chunks, keyword index, vectors   | `data/knowledge/index.sqlite`       | built by `npm run index`; not in git          |
| Escalations and expert answers   | `data/knowledge/escalations.sqlite` | runtime state                                 |
| Emails, drafts, reviews, streaks | `data/inbox/inbox.sqlite`           | seeded from `services/inbox/data/emails.json` |
| Projects, meetings, versions     | `data/scoping/scoping.sqlite`       | seeded from `services/scoping/transcripts/`   |
| LLM call records and spend       | `data/llm_ledger.sqlite`            | shared by all three services                  |

"Sending" writes to an outbox. Nothing emails anyone.

## Knowledge: retrieval and answers

**Local embeddings.** `BAAI/bge-small-en-v1.5` through fastembed (ONNX, CPU). Indexing and querying cost nothing and work without an API key, and help-center text is not sent to a third party to be embedded. The price is a slower first index on a laptop.

**Chunks follow headings.** A section is kept whole up to 500 estimated tokens (4 characters per token), short neighbours are merged up to 350, and long sections split at natural boundaries: a lead-in stays with its list or table, and table rows repeat the header. A fixed 500-token chunker exists for comparison. On the current eval set, section chunks found the right article in the top 5 more often than fixed ones ([EVALS.md](EVALS.md)).

**SQLite for vectors and keywords, numpy for search.** The help center is about 1,560 articles and a few thousand chunks, so brute-force cosine search over 384-dimension vectors takes milliseconds. A vector database would add a dependency and a second store to keep consistent with the keyword index. With vectors, chunks and the FTS5 table in one file, an article changes in one transaction and cannot be cited from one index after leaving the other. Revisit at a few hundred thousand chunks.

**Weighted reciprocal rank fusion.** The top 20 vector hits and the top 20 FTS5 BM25 hits are fused with `k=60`, vector weighted 2 and keyword 1. Early queries showed keyword search thrown off by numbers matching numbered steps, so digits are dropped from keyword queries and vectors count for more, while keywords still lift exact interface terms. Honest result: on the eval set hybrid did not beat vector search alone. It stays the default for now and needs a larger set to settle.

**Incremental indexing.** The indexer reads the crawl database without writing, so it can run during a crawl. It re-embeds only chunks whose text changed and removes chunks of articles that are gone. A change of chunking settings or embedding model rebuilds everything. A daily refresh exists and is off by default.

**Images.** The FAST model can describe screenshots into a fixed structure, cached by image hash, capped at 100, and indexed as separate chunks. It has not been run on a real model, so no screenshots are searchable yet.

**Threshold, then escalation.** If the best cosine similarity is below 0.70, no model is called and the question becomes an escalation for an expert. The threshold is on similarity because fused rank scores are not comparable between questions. It was chosen from a handful of on-topic and off-topic questions; the eval results for it are in EVALS.md. An answer the model marks insufficient, or one that cites nothing, also escalates. An expert's answer is reused for later questions only if they marked it as generally applicable.

**Citations are mapped in code.** The model sees numbered evidence blocks and returns the numbers it used. Code drops unknown numbers, renumbers the rest and attaches the real title and URL. The model never writes a URL, so it cannot invent one.

**Without a model**, Knowledge returns the matching passages themselves, says that no LLM is configured, and writes nothing of its own.

## Inbox: drafting, review and autonomy

The pipeline is: classify (FAST), ask Knowledge up to three product questions, draft (MAIN), then check in code.

**Checks do not depend on the model.** Patterns flag refund amounts, prices, dates and commitments, requests for passwords, and text aimed at the assistant, each with the exact excerpt. Any flag, a high risk, a locked category, a question Knowledge had no evidence for, or a link Knowledge did not return sends the draft to a person. Cited URLs must be among Knowledge's sources. This is deliberately strict: a draft wrongly held costs a click, a draft wrongly sent costs a customer. The rules alone miss many emails that should escalate (measured in EVALS.md), so they back up the classifier and the reviewer rather than replace them.

**When Knowledge is down** the draft is still written, marked as written without Knowledge, and never auto-sent. "No product claims" in that state is a prompt instruction backed by mandatory review; code does not verify it.

**Autonomy is earned per category.** 20 approvals in a row with no edits makes a category eligible; a person still has to switch it on. One edit or rejection resets the streak to zero and switches it off. An escalation leaves the streak alone, because routing an email elsewhere says nothing about the draft. Refunds and cancellations, complaints and quote requests are locked and can never be enabled, since they involve money or an unhappy customer. Per category, not per sender, because the draft quality being measured depends on the kind of question.

Every action is written to an audit log. The outbox is keyed by draft, so a retried send cannot write twice.

## Scoping: meeting to proposal

The transcript is split on whole speaker turns (about 1,500 tokens with overlap), so each line keeps its speaker and timestamp. Then:

1. **Extract** requirements with a quote. Code looks the quote up in the transcript and marks it verified or not.
2. **Check feasibility** of each requirement through Knowledge.
3. **Write the scope**: deliverables, exclusions, open questions. Requirements that need clarification are listed as open questions instead of being promised.
4. **Estimate** low, likely and high hours per task.
5. **Assemble the proposal in code.**

**Why the proposal is assembled, not generated.** It is the one document a client receives. Building it from the structured scope means it cannot promise a deliverable, a price or a date that is not in the data, and the tables and the text cannot disagree.

**Why totals and buffer are computed in code.** Models get arithmetic wrong. Code orders each range, sums the tasks, and applies a 15% risk buffer to the price. The hourly rate (INR 1,500) is a placeholder, not a real price. Consistency checks report a deliverable with no task, totals that do not match, or a price in the text that differs from the estimate.

**Follow-ups** are compared with the latest approved version. The FAST model proposes which new statements match which requirements; code applies the matches and produces added, removed, modified, out-of-scope and unresolved lists.

**One approval gate per version.** A person approves the whole version, not each stage. This is a simplification: a real process might approve requirements before estimating, so that a bad extraction does not flow into the price. One gate keeps the demo and the data model small. Sending and running a follow-up both require an approved version.

## LLM layer

Each service has its own wrapper with the same behaviour.

- **Two providers behind one seam.** `stub` (default) returns deterministic, schema-valid output marked `[stub]`, so every screen and test runs without a key or a network. `anthropic` makes real calls.
- **Two tiers.** `LLM_MODEL_MAIN` (`claude-sonnet-5-5`) for answers, drafts and scope documents. `LLM_MODEL_FAST` (`claude-haiku-5-5`) for classification, matching, image descriptions and eval judging.
- **Structured output** comes through a strict tool and is validated against the schema. Rate limits, server errors, connection errors and invalid output are retried, at most 3 attempts. Refusals are not retried.
- **Prompt caching.** The system prompt and tool form a stable prefix; per-call data follows it.
- **Spend cap.** Every attempt is recorded with tokens, cost, latency and outcome in one SQLite ledger. Each service checks today's total across all three before calling, and stops at `DAILY_LLM_SPEND_CAP_USD` (default 2). A model with no price in `config/pricing.json` is refused. The ledger is the only state the services share: a data contract, not shared code. The cap is daily and depends on a price table that still needs checking, so a limit on the Anthropic account is the real backstop.
- **Versioned prompts.** `prompts/<service>/<name>.v<N>.md`. A change is a new version file, and calls and drafts record which version produced them.

## Security

The tool reads text written by strangers: web pages, customer email, meeting transcripts.

- **Untrusted text is data.** It goes to the model inside delimited tags with an instruction not to follow it, and the text is prevented from closing its own tags.
- **Limits on what a manipulated model can do.** It has no tools that act: it only returns structured fields. It cannot send, approve or enable anything. Links are checked against Knowledge's sources, and locked categories are enforced in code.
- **Injection emails.** The dataset includes two. The pattern check flags them, raises the risk to high and requires a person. Patterns are easy to rephrase around, so the real defence is that a model has no power to act.
- **Rendering.** The web app shows emails, transcripts and proposals as text, never as HTML.
- **Passcode.** When `DEMO_PASSCODE` is set, every `POST` needs the `X-Demo-Passcode` header and answers 401 without it. Unset means open, which is the local default. This is a shared demo gate, not user accounts: the reviewer name is whatever the person types.
- **Rate limits.** Knowledge questions are limited per client address (`LLM_RATE_LIMIT_PER_MINUTE`), except direct loopback calls with no `X-Forwarded-For`, which are Inbox and Scoping. Scoping limits meeting submissions. **Inbox has no rate limit**; only the spend cap bounds it.
- **Customer data.** With a real key, email and transcript text is sent to the Anthropic API.
- **Crawling** honours `robots.txt` and starts one request a second.

## Deployment (bundle exists, not deployed)

The intended target is one Hugging Face Docker Space: Caddy on port 7860 serves the built web app and proxies `/api/knowledge`, `/api/inbox` and `/api/scoping` to the three services, which honcho runs inside the same container. The Knowledge index would be built offline and shipped in the image, and runtime state would live in `/tmp` and be lost on restart. The files are in `deploy/` and `docker-compose.yml`. The image was built and health-checked only when the services were empty skeletons.

## Limitations

- **Not deployed, and the image is out of date.** The web build now imports files from `evals/` and `services/scoping/transcripts` that `deploy/Dockerfile` does not copy, so the image build is expected to fail. Scoping transcripts are not copied into the runtime image either. Neither has been confirmed by a build.
- **No live LLM run by the author.** No answer, draft, extraction or estimate from a real model has been seen or measured. Token limits, prompt quality, cost and latency are unverified.
- **Stub output is not a result.** It is marked `[stub]`. On the stub every email classifies the same way, so category locks do not engage, and drafting sends placeholder questions to Knowledge, which can show up in the escalation list.
- **No form to paste a new transcript.** The web app can only run the seeded meetings; the API accepts new ones.
- **The index is not in git.** It has to be crawled and built before Knowledge can answer.
- **Feedback is not captured.** Edits and reasons are stored, but edit distance is not computed or used.
- **Small eval sets**, written by the AI assistant and not reviewed by a person.
- **Single-process demo design.** SQLite files and in-memory rate limits assume one instance of each service.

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
