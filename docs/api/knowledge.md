# Knowledge API contract

Version 1. The Knowledge service (`services/knowledge`, port 8001) implements this; the web app's client is `web/src/api/knowledge.ts` and validates responses against it. Change this file first, then both sides.

- JSON in and out, `snake_case` fields, timestamps as ISO 8601 with offset. Ids are opaque strings.
- Every `POST` requires the `X-Demo-Passcode` header when `DEMO_PASSCODE` is set, and answers `401` without it.
- Errors are `{"error": "<name>", "detail": "<text>"}`. Request validation errors use FastAPI's `422` shape.
- Question text and help center content are untrusted; both reach the model inside delimited tags.

| Status   | When                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------- |
| 401      | missing or wrong passcode                                                                         |
| 404      | unknown escalation                                                                                |
| 409      | escalation already resolved                                                                       |
| 422      | invalid body, question over 2000 characters, or the model refused                                 |
| 429      | more than `LLM_RATE_LIMIT_PER_MINUTE` questions a minute from one address, or the daily spend cap |
| 502, 503 | invalid model output, or the model is unavailable                                                 |

## GET /health

```json
{ "status": "ok", "service": "knowledge", "llm_provider": "stub" }
```

## POST /v1/query

```json
{ "question": "How do I connect my domain?", "top_k": 5 }
```

`top_k` is optional (default 5, capped at 10).

```json
{
  "request_id": "req_d04f7f86f638",
  "status": "answered",
  "answer": "Point the domain at the site [1].",
  "sources": [
    {
      "id": "402a141205245d94cb25cd31",
      "title": "How to Point a Root Domain to a Brilliant Directories Website",
      "url": "https://support.brilliantdirectories.com/support/solutions/articles/12000110337-...",
      "section": "GoDaddy",
      "snippet": "GoDaddy does not allow a CNAME record on the root of a domain.",
      "score": 0.77
    }
  ],
  "images": [{ "url": "https://s3.amazonaws.com/...", "summary": "Domain Manager screen." }],
  "escalation_id": null,
  "model": "claude-sonnet-5-5",
  "prompt_version": "answer.v1",
  "latency_ms": 1840
}
```

- `[n]` in `answer` refers to `sources[n-1]`. Sources are only those the answer cites.
- `score` is the cosine similarity between the question and the source.
- `images` are screenshots whose descriptions were in the evidence; empty until images are described.
- An expert answer used as evidence has an id starting `expert:` and an empty `url`.
- `status` is `insufficient_evidence` when the best similarity is below `KNOWLEDGE_RELEVANCE_THRESHOLD`, the model says the evidence is insufficient, or its answer cites nothing. Then `sources` and `images` are empty, `escalation_id` is set, and `model` is `none` if no model was called.
- With `LLM_PROVIDER=stub` (no model) the answer is extractive: it starts with "No LLM configured: showing the most relevant help-center passages." and quotes up to 3 retrieved passages with `[n]` markers. `model` is `none` and `prompt_version` is `extractive.v1`. `status` follows the same relevance threshold.

## GET /v1/escalations

Newest first.

```json
[
  {
    "id": "esc_e3ea3f2b1009",
    "question": "Do you offer quarterly billing?",
    "reason": "Best evidence similarity 0.53 is below the 0.70 relevance threshold.",
    "status": "open",
    "created_at": "2026-12-14T09:43:05+00:00"
  }
]
```

## POST /v1/escalations/{id}/resolve

```json
{ "answer": "Yes, from the Plans page.", "expert": "Meera", "applies_generally": true }
```

```json
{ "id": "esc_e3ea3f2b1009", "status": "resolved", "indexed": true }
```

The expert answer is always stored. It is used to answer later questions only when `applies_generally` is true.
