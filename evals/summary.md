# Eval summary

Run 2026-12-14T10:17:18+00:00 at commit 1eea0a6.

## Help-center retrieval

| Variant | Metric | Value | Unit | n |
| --- | --- | --- | --- | --- |
| sections | chunks | 5054 | count | 1 |
| sections/vector | hit@1 | 0.714 | ratio | 21 |
| sections/vector | hit@5 | 0.952 | ratio | 21 |
| sections/vector | mrr@5 | 0.825 | ratio | 21 |
| sections/vector | hit@5_email | 0.8 | ratio | 5 |
| sections/vector | median_latency | 35.875 | ms | 21 |
| sections/keyword | hit@1 | 0.524 | ratio | 21 |
| sections/keyword | hit@5 | 0.81 | ratio | 21 |
| sections/keyword | mrr@5 | 0.639 | ratio | 21 |
| sections/keyword | hit@5_email | 0.6 | ratio | 5 |
| sections/keyword | median_latency | 46.235 | ms | 21 |
| sections/hybrid | hit@1 | 0.714 | ratio | 21 |
| sections/hybrid | hit@5 | 0.952 | ratio | 21 |
| sections/hybrid | mrr@5 | 0.81 | ratio | 21 |
| sections/hybrid | hit@5_email | 0.8 | ratio | 5 |
| sections/hybrid | median_latency | 90.579 | ms | 21 |
| sections | abstained_on_unanswerable | 1.0 | ratio | 4 |
| sections | abstained_on_answerable | 0.095 | ratio | 21 |
| fixed | chunks | 3870 | count | 1 |
| fixed/vector | hit@1 | 0.762 | ratio | 21 |
| fixed/vector | hit@5 | 0.857 | ratio | 21 |
| fixed/vector | mrr@5 | 0.81 | ratio | 21 |
| fixed/vector | hit@5_email | 0.6 | ratio | 5 |
| fixed/vector | median_latency | 33.358 | ms | 21 |
| fixed/keyword | hit@1 | 0.524 | ratio | 21 |
| fixed/keyword | hit@5 | 0.81 | ratio | 21 |
| fixed/keyword | mrr@5 | 0.651 | ratio | 21 |
| fixed/keyword | hit@5_email | 0.6 | ratio | 5 |
| fixed/keyword | median_latency | 35.704 | ms | 21 |
| fixed/hybrid | hit@1 | 0.714 | ratio | 21 |
| fixed/hybrid | hit@5 | 0.857 | ratio | 21 |
| fixed/hybrid | mrr@5 | 0.778 | ratio | 21 |
| fixed/hybrid | hit@5_email | 0.6 | ratio | 5 |
| fixed/hybrid | median_latency | 66.957 | ms | 21 |
| fixed | abstained_on_unanswerable | 1.0 | ratio | 4 |
| fixed | abstained_on_answerable | 0.095 | ratio | 21 |

- Relevance threshold 0.7, top 5 chunks.

## Inbox rules (no model)

| Variant | Metric | Value | Unit | n |
| --- | --- | --- | --- | --- |
| rules_only/all | escalation_recall | 0.419 | ratio | 31 |
| rules_only/all | escalation_precision | 0.765 | ratio | 17 |
| rules_only/holdout | escalation_recall | 0.667 | ratio | 3 |
| rules_only/holdout | escalation_precision | 0.667 | ratio | 3 |
| rules_plus_true_labels/all | escalation_recall | 0.742 | ratio | 31 |
| rules_plus_true_labels/all | escalation_precision | 0.821 | ratio | 28 |
| prompt_injection | detected | 1 | ratio | 2 |
| prompt_injection | false_positive_rate | 0 | ratio | 48 |
| money_flag/refund_cancellation | flagged | 0.833 | ratio | 6 |
| money_flag/quote_request | flagged | 0 | ratio | 5 |

- Money flags need an amount written in the email; refunds and quotes without one rely on the classifier category.
- Should escalate but no rule fired: E008, E015, E018, E021, E023, E025, E026, E027, E028, E034, E035, E036, E038, E039, E041, E042, E044, E045.

## Scoping checks (no model)

| Variant | Metric | Value | Unit | n |
| --- | --- | --- | --- | --- |
| quote_verification | real_quotes_verified | 1.0 | ratio | 18 |
| quote_verification | invented_quotes_rejected | 1.0 | ratio | 9 |
| approval_gate | checks_passed | 1.0 | ratio | 6 |
| diff_apply | buckets_correct | 1.0 | ratio | 6 |

- scope_reference.json holds 0 quotes, so quote verification uses the hand-written quote_cases.json.
- diff_apply checks the code that applies matches, not the model that proposes them.

## Email classification

Skipped: needs a model: set LLM_PROVIDER=anthropic and ANTHROPIC_API_KEY

## Classification on the MAIN model, to compare with FAST

Skipped: needs a model: set LLM_PROVIDER=anthropic and ANTHROPIC_API_KEY

## Reply drafting

Skipped: needs a model: set LLM_PROVIDER=anthropic and ANTHROPIC_API_KEY

## Requirement extraction

Skipped: needs a model: set LLM_PROVIDER=anthropic and ANTHROPIC_API_KEY
