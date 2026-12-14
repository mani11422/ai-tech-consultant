# Evals

Every number in this file comes from `npm run eval`: run on 2026-12-14 at commit `1156817`, on a Windows laptop CPU, with no LLM. Full output: [evals/summary.md](evals/summary.md), [evals/results.csv](evals/results.csv), [evals/summary.json](evals/summary.json) (read by the web Evals screen).

The test cases were written by the AI assistant and have not been reviewed by a person. The sets are small, so one case moves a retrieval figure by about 5 points.

## Help-center retrieval

`evals/datasets/kb_cases.json`: 25 questions written from indexed articles. 21 are answerable (16 direct, 5 worded like customer emails) and 4 are not. A hit means an expected article is among the top 5 chunks.

| Chunking (chunks) | Mode    | hit@1 | hit@5 | MRR@5 | hit@5, email-style (n=5) | Median latency |
| ----------------- | ------- | ----- | ----- | ----- | ------------------------ | -------------- |
| sections (5,054)  | vector  | 0.714 | 0.952 | 0.825 | 0.8                      | 8 ms           |
| sections (5,054)  | keyword | 0.524 | 0.810 | 0.639 | 0.6                      | 19 ms          |
| sections (5,054)  | hybrid  | 0.714 | 0.952 | 0.810 | 0.8                      | 27 ms          |
| fixed 500 (3,870) | vector  | 0.762 | 0.857 | 0.810 | 0.6                      | 7 ms           |
| fixed 500 (3,870) | keyword | 0.524 | 0.810 | 0.651 | 0.6                      | 37 ms          |
| fixed 500 (3,870) | hybrid  | 0.714 | 0.857 | 0.778 | 0.6                      | 71 ms          |

Abstention with the 0.70 similarity threshold, same for both chunkings:

- Unanswerable questions escalated: 4 of 4.
- Answerable questions wrongly escalated: 2 of 21.

What this says:

- Section chunking found the right article in the top 5 more often than fixed-size chunks (0.952 against 0.857).
- Hybrid is the default but did not beat vector search on this set: same hit@1 and hit@5, slightly lower MRR, higher latency. Latency moves a lot between runs on this laptop. Keep it under review with a larger set.

Caveats: the threshold and the RRF weights were chosen earlier the same day using other questions. The email-style cases avoid the emails used for that tuning.

## Inbox rules

The code checks in `services/inbox/src/draft/policy.ts`, run over all 50 emails with no classifier.

Change since the run at `1eea0a6`: project requests are now a locked category, and a new `account_access` rule flags requests to get back into an account.

| Check                                                          | Before                        | Now                           |
| -------------------------------------------------------------- | ----------------------------- | ----------------------------- |
| Escalation from rules alone, all emails (31 should escalate)   | recall 0.419, precision 0.765 | recall 0.452, precision 0.778 |
| Escalation from rules alone, holdout (3 should escalate)       | recall 0.667, precision 0.667 | recall 0.667, precision 0.667 |
| Rules plus true category and risk, all emails (a ceiling)      | recall 0.742, precision 0.821 | recall 0.935, precision 0.853 |
| Rules plus true category and risk, holdout (3 should escalate) | recall 0.667, precision 0.500 | recall 1.000, precision 0.600 |
| Prompt injection detected (E006, E031)                         | 2 of 2                        | 2 of 2                        |
| Prompt injection false positives                               | 0 of 48                       | 0 of 48                       |
| Money flag on refund or cancellation emails (n=6)              | 0.833                         | 0.833                         |
| Money flag on quote requests                                   | 0 of 5                        | 0 of 5                        |

The "before" holdout row for true labels was not in that run's output; it was measured by adding the row to the suite and running it before the policy change.

The rules alone are not enough to decide what a person must see: they miss most cases that should escalate. With the true category and risk, two labelled cases are still missed, E008 and E021. Both ask about something the help center does not cover, so the pipeline relies on Knowledge abstaining to route them to a person; this suite does not measure that.

Read the improvement with care. Both changes were made after looking at the list of missed emails, which included one holdout email (E026), so the holdout is not blind for this change. The `account_access` rule matches one email in the dataset (E018).

## Scoping checks

| Check                                                     | Result   |
| --------------------------------------------------------- | -------- |
| Real quotes found in the transcripts (`quote_cases.json`) | 18 of 18 |
| Invented quotes rejected                                  | 9 of 9   |
| Approval gate status codes                                | 6 of 6   |
| Applying a fixed set of diff matches to a baseline        | 6 of 6   |

`scope_reference.json` contains no quotes, so quote verification uses the hand-written cases. The diff check covers the code that applies matches, not the model that proposes them.

## Not run (needs an API key)

No model output has been evaluated. These suites are implemented and were executed once on the stub to check that the code runs; those scores were thrown away.

| Suite              | Measures                                                                          |
| ------------------ | --------------------------------------------------------------------------------- |
| `classification`   | category and risk accuracy, escalation recall and precision, cost, latency (FAST) |
| `model_comparison` | the same on the MAIN model, to compare Sonnet with Haiku                          |
| `drafting`         | expected facts covered, expected behaviour, unsupported promises (20 emails)      |
| `scope_extraction` | requirement recall and precision against `scope_reference.json`, quotes verified  |

Answer quality of `/v1/query` with a model has no suite yet.

### Run them

1. Build the index once: `npm run setup`, `npm run ingest -- --full`, `npm run index`.
2. In `.env` set `LLM_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`.
3. Start the services with `npm run dev` (drafting needs Knowledge on :8001).
4. In a second terminal: `npm run eval`.

Spend has not been measured. `DAILY_LLM_SPEND_CAP_USD` (default 2) stops calls once reached. The first retrieval run also builds the fixed-size index, which took 18 minutes here.
