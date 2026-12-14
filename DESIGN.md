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

**Checks do not depend on the model.** Patterns flag refund amounts, prices, dates and commitments, requests for passwords or account access, and text aimed at the assistant, each with the exact excerpt. Any flag, a high risk, a locked category, a question Knowledge had no evidence for, or a link Knowledge did not return sends the draft to a person. Cited URLs must be among Knowledge's sources. This is deliberately strict: a draft wrongly held costs a click, a draft wrongly sent costs a customer. The rules alone miss many emails that should escalate (measured in EVALS.md), so they back up the classifier and the reviewer rather than replace them.

**When Knowledge is down** the draft is still written, marked as written without Knowledge, and never auto-sent. "No product claims" in that state is a prompt instruction backed by mandatory review; code does not verify it.

**Autonomy is earned per category.** 20 approvals in a row with no edits makes a category eligible; a person still has to switch it on. One edit or rejection resets the streak to zero and switches it off. An escalation leaves the streak alone, because routing an email elsewhere says nothing about the draft. Refunds and cancellations, complaints, quote requests and project requests are locked and can never be enabled, since they involve money, an unhappy customer or work a person has to scope. Per category, not per sender, because the draft quality being measured depends on the kind of question.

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

- **Not deployed, and the image is untested.** `deploy/Dockerfile` was updated to copy the files the web build and Scoping now read from `evals/` and `services/scoping/transcripts`, but the image has not been rebuilt since.
- **No live LLM run by the author.** No answer, draft, extraction or estimate from a real model has been seen or measured. Token limits, prompt quality, cost and latency are unverified.
- **Stub output is not a result.** It is marked `[stub]`. On the stub every email classifies the same way, so category locks do not engage, and drafting sends placeholder questions to Knowledge, which can show up in the escalation list.
- **No form to paste a new transcript.** The web app can only run the seeded meetings; the API accepts new ones.
- **The index is not in git.** It has to be crawled and built before Knowledge can answer.
- **Feedback is not captured.** Edits and reasons are stored, but edit distance is not computed or used.
- **Small eval sets**, written by the AI assistant and not reviewed by a person.
- **Single-process demo design.** SQLite files and in-memory rate limits assume one instance of each service.

Build notes are in [docs/build-notes.md](docs/build-notes.md).
