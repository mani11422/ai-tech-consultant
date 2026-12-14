# AI Tech Consultant

An internal tool for a small software company, in one web app with three services behind it:

- **Knowledge** answers product questions from the Brilliant Directories help center with citations, and escalates to a person when the evidence is weak.
- **Inbox** drafts replies to customer email using Knowledge. A person reviews every draft until a category earns autonomy.
- **Scopes** turns client meeting transcripts into requirements, estimates and a proposal, and compares follow-up meetings with the approved baseline.
- **Evals** shows the results of the last evaluation run.

It runs on localhost. It has not been deployed.

## Reviewer quick start

Needs Node 22 or later and Python 3.12 or later (`PYTHON` selects the interpreter used by setup).

```powershell
npm run setup                    # creates .env, installs Node packages and one venv per Python service
```

In `.env`, set `LLM_PROVIDER=anthropic` and `ANTHROPIC_API_KEY=...`. Skip this to run without a key.

```powershell
npm run ingest -- --limit 200    # crawls 200 help-center articles, about one a second
npm run index                    # chunks and embeds them; downloads the embedding model once
npm run dev                      # knowledge :8001, inbox :8002, scoping :8003, web :5173
```

Open http://localhost:5173. In a second terminal:

```powershell
npm run eval                     # rewrites evals/summary.* and results.csv
```

The numbers in [EVALS.md](EVALS.md) come from the full index (`npm run ingest -- --full`, then `npm run index`, which takes much longer). With 200 articles many expected articles are missing, so retrieval scores will be lower. With a key, `npm run eval` also runs the model suites, which cost money; `DAILY_LLM_SPEND_CAP_USD` (default 2) stops calls once reached.

Things to try:

- Knowledge: ask "How do I change my logo?"
- Inbox: open an email, press "Draft reply", then approve, edit or escalate it.
- Scopes: open Pune Tuition Finder, draft a scope from the first meeting, approve it, then run the follow-up.

## Without a key

The default `LLM_PROVIDER=stub` calls no model and costs nothing.

| Area      | Works                                                                               | Does not                                                                                                               |
| --------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Knowledge | real retrieval; shows the matching help-center passages with links; escalation      | no written answer                                                                                                      |
| Inbox     | pattern checks in code (refunds, dates, injection), review, autonomy, audit, outbox | category, summary and reply are `[stub]` placeholders; every email comes out as How-to, so category locks do not apply |
| Scopes    | the pipeline runs, approval and sending work                                        | requirements, estimates and proposal are marked stub output                                                            |
| Evals     | retrieval, inbox rule and scoping checks                                            | model suites are skipped                                                                                               |

## More

- [DESIGN.md](DESIGN.md): architecture, decisions, security and limitations
- [docs/build-notes.md](docs/build-notes.md): build notes
- [EVALS.md](EVALS.md): what was measured and what was not
- [docs/api/](docs/api/): contracts for [Knowledge](docs/api/knowledge.md), [Inbox](docs/api/inbox.md) and [Scoping](docs/api/scoping.md)
- [PLAN.md](PLAN.md): status by phase. [docs/design-system.md](docs/design-system.md): UI rules

Development: `npm run test`, `npm run lint`, `npm run format`, `npm run smoke` (health of a running stack).
