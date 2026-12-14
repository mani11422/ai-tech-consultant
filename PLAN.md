# Plan

Each phase ends with `npm run lint`, `npm run test`, verify commands, and a stop for review.

## P0 Scaffold

- [x] Layout, settings, health endpoints, tooling, deploy skeleton, docs
- [x] LLM wrapper per service with `anthropic` and `stub` providers, shared spend ledger, MAIN/FAST tiers

## P1A Knowledge: ingest

- [x] Obey robots.txt
- [x] `sitemap.py`: sitemap and sitemap index, validated, deduped, article URLs only
- [x] `manifest.py`: page manifest in SQLite, diff against sitemap, removed pages deactivated
- [x] `crawler.py`: bounded concurrency, delay, retries with backoff, resumable, unchanged pages skipped
- [x] `parser.py`: article title, markdown body, images with context; articles stored in SQLite
- [x] CLI `python -m knowledge.ingest --limit N | --full | --resume` with a one-line run report

## P1B Knowledge: index

- [x] Image descriptions with FAST, cached by image hash, at most `KNOWLEDGE_MAX_IMAGE_DESCRIPTIONS` (code done; not run on the real model yet)
- [x] Chunker that respects headings, plus a fixed-size chunker for comparison
- [x] SQLite FTS5 keyword index and vectors in SQLite searched with numpy (see DESIGN.md)
- [x] Hybrid retrieval with reciprocal rank fusion (`rrf.py`)
- [x] CLIs: `npm run index`, `npm run search`, `npm run describe-images`
- [x] Snapshot build command that writes `deploy/data/knowledge`

## P1C Knowledge: answer and escalate

- [x] Answer endpoint with citations to source URLs and screenshots
- [x] Confidence and refusal rules; escalation records with reason
- [ ] Retrieval and answer eval sets, first measured results in EVALS.md
- [x] Daily incremental refresh job (off by default) and `python -m knowledge.snapshot`

## P2 Inbox Agent

- [x] Email intake and classification (checked on the stub only)
- [x] Draft via the Knowledge client, code policy checks, `needs_human` passthrough
- [ ] Review queue: approve, edit, reject, escalate are done; edit distance captured as feedback is not
- [x] Earned autonomy: per-category streaks, reset on edit or reject, threshold from settings

## P3 Meeting to Scope

- [x] Transcript intake; requirements extraction
- [x] Feasibility (via Knowledge), scope, estimates, proposal
- [x] Approved baseline; approval gate on each version
- [ ] Separate approval gates per pipeline stage (only the finished version is gated today)
- [x] Follow-up transcripts diffed against the baseline; `BaselineNotApproved` when there is none

## PW Web app

- [x] Shell: sidebar, top bar with service health
- [x] Passcode screen on 401 (server side is in PX)
- [x] Knowledge workspace: ask with citations and screenshots, escalations with expert answers
- [x] Inbox workspace against the contract in `docs/api/inbox.md` (mocked; backend is P2)
- [x] Scopes workspace against `docs/api/scoping.md`, and the Evals screen over `evals/summary.json`
- [ ] Empty, loading and error states on every screen

## P4 Evals

- [x] `npm run eval` runs every suite it can and writes results
- [x] Evals workspace reads stored results
- [ ] Model suites run with a real key
- [ ] Answer-quality suite for Knowledge

## PX Demo safety and cost

- [ ] Passcode gate in web and on mutating endpoints
- [ ] Per-IP rate limit on LLM endpoints
- [ ] Spend ledger and daily cap from `config/pricing.json`

## PR Review

- [ ] Full lint, test and eval run
- [ ] Code review pass against CLAUDE.md; docs pass

## P5 Deploy

- [ ] Seeds for runtime data
- [ ] `scripts/deploy.py`: assemble the Space bundle and push
- [ ] `npm run smoke` against the Space URL
- [ ] Knowledge runtime paths in the image: copy the snapshot to `/tmp/data/knowledge`, set the index, escalations and model cache paths and `KNOWLEDGE_TRUSTED_PROXY_HOPS`, bake the embedding model in
- [ ] Scoping in the image: ship the seed transcripts and set `SCOPING_TRANSCRIPTS_DIR`
