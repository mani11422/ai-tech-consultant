# Inbox API contract

Version 1. The Inbox service (`services/inbox`, port 8002) implements exactly this; the web app's client (`web/src/api/inbox.ts`) validates every response against it and shows an error rather than guessing when a response does not match. Change this file first, then both sides.

Conventions follow the Knowledge API:

- JSON in and out, `snake_case` fields, timestamps as ISO 8601 with offset (`2026-11-08T11:15:00+05:30`), dates as `YYYY-MM-DD`.
- Ids are opaque strings. Emails keep the dataset ids (`E013`); drafts are `dr_…`, outbox entries `ob_…`.
- `null` means "not set"; fields are never omitted.
- Mutating endpoints (every `POST`) require the `X-Demo-Passcode` header when `DEMO_PASSCODE` is set, and answer `401` without it.
- Email bodies are untrusted customer text. The service passes them to the model inside delimited tags; the web app renders them as plain text only.

## Enums

| Name          | Values                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `category`    | `how_to`, `troubleshooting`, `project_request`, `refund_cancellation`, `complaint`, `quote_request`, `follow_up`, `other` |
| `risk`        | `low`, `medium`, `high`                                                                                                   |
| `status`      | `new`, `drafted`, `kb_unavailable`, `needs_human`, `approved`, `sent`, `rejected`, `escalated`                            |
| `kb_status`   | `answered`, `insufficient_evidence`, `unavailable`                                                                        |
| `action`      | `approve`, `edit`, `reject`, `escalate`                                                                                   |
| `next_action` | `reply`, `reply_and_follow_up`, `escalate`, `no_reply_needed`                                                             |

Email `status` is the single workflow state:

| Status           | Meaning                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------- |
| `new`            | Received, not processed yet. No draft.                                                      |
| `drafted`        | Draft ready for review; Knowledge answered the product questions it was asked.              |
| `kb_unavailable` | Draft ready, but Knowledge could not be reached. The draft makes no product claims.         |
| `needs_human`    | Draft ready, and the service says a person must decide (`requires_human_reasons` says why). |
| `approved`       | A reviewer approved; the outbox write has not completed yet. Transient.                     |
| `sent`           | Reply written to the outbox (approved as is, edited, or sent under autonomy).               |
| `rejected`       | Reviewer rejected the draft; nothing was sent.                                              |
| `escalated`      | Reviewer handed it to an expert; nothing was sent.                                          |

"Needs review" in the UI means `new`, `drafted`, `kb_unavailable` or `needs_human`.

## Objects

### EmailSummary

```json
{
  "id": "E013",
  "thread_id": "T013",
  "from_name": "Sneha Kulkarni",
  "from_email": "sneha.k@example.com",
  "subject": "Signup emails going to spam",
  "received_at": "2026-11-08T11:15:00+05:30",
  "preview": "Hi Arjun, New tutors who sign up on Pune Tuition Finder say they never got the confirmation email.",
  "category": "troubleshooting",
  "risk": "medium",
  "status": "kb_unavailable"
}
```

`preview` is the start of the body with whitespace collapsed, at most 160 characters. `category` and `risk` are `null` until the email is processed.

### Email

`EmailSummary` plus `body` (full plain text).

### Draft

```json
{
  "id": "dr_013a",
  "status": "kb_unavailable",
  "reply": "Hi Sneha, ...",
  "category": "troubleshooting",
  "risk": "medium",
  "summary": "New tutor signup confirmations land in Gmail spam or never arrive.",
  "requires_human": false,
  "requires_human_reasons": [],
  "policy_flags": [],
  "kb": [
    {
      "question": "Why do signup confirmation emails go to spam?",
      "status": "unavailable",
      "sources": []
    }
  ],
  "cited_urls": [],
  "next_action": "reply",
  "follow_up_date": null,
  "model": "claude-sonnet-5-5",
  "prompt_version": "draft.v1",
  "latency_ms": 2140,
  "created_at": "2026-11-08T11:16:02+05:30"
}
```

- `status` is the state drafting left the email in: `drafted`, `kb_unavailable` or `needs_human`. It never changes; the email's `status` moves on after review.
- `requires_human_reasons` are short sentences shown to the reviewer as is ("Refunds and cancellations always need a person.").
- `policy_flags[]` is `{kind, excerpt}`: `excerpt` is the exact text from the email or draft that raised the flag. Known kinds: `refund_amount`, `pricing`, `legal`, `credentials_request`, `account_access`, `prompt_injection`, `personal_data`, `commitment`. Clients must tolerate kinds they do not know.
- `kb[]` is one entry per product question sent to Knowledge: `{question, status: kb_status, sources: [{title, url, section}]}`. Empty when the email asks no product question.
- `cited_urls` are the help center URLs the reply links to; each must appear in some `kb[].sources[].url`.

### Review

```json
{
  "action": "edit",
  "final_text": "Hi Sneha, ...",
  "reason": "Added the DNS records she needs.",
  "reviewer": "Arjun Mehra",
  "at": "2026-11-08T12:02:00+05:30"
}
```

`final_text` is the text that was sent (`approve`: the draft reply; `edit`: the edited text) and `null` for `reject` and `escalate`. `reason` is `null` only for `approve`.

### AutonomyRow

```json
{
  "category": "how_to",
  "streak": 20,
  "threshold": 20,
  "eligible": true,
  "enabled": false,
  "locked": false,
  "locked_reason": null
}
```

- `streak` counts consecutive `approve` reviews in the category. `edit` and `reject` reset it to 0 and switch autonomy off; `escalate` leaves it unchanged (routing, not a judgement on the draft).
- `threshold` comes from settings (default 20). `eligible` is `streak >= threshold && !locked`.
- `refund_cancellation`, `complaint`, `quote_request` and `project_request` are always `locked`, with a `locked_reason`.
- With autonomy `enabled`, `process` sends a draft in that category straight to the outbox unless `requires_human` is true or the draft is `kb_unavailable`; the audit log records actor `autonomy`, and `review` is `{action: "approve", reviewer: "autonomy", ...}`.

### AuditEntry

`{at, actor, event, detail}`. `actor` is `system`, `model`, `autonomy` or the reviewer's name. `event` is one of `received`, `processed`, `kb_unavailable`, `approved`, `edited`, `rejected`, `escalated`, `sent`, `autonomy_enabled`, `autonomy_disabled`, `streak_reset`. `detail` is a sentence or `null`.

## Endpoints

### `GET /v1/emails?status=`

Returns `EmailSummary[]`, newest `received_at` first. `status` is optional and takes a comma-separated list (`?status=drafted,needs_human`); omitted means all.

### `GET /v1/emails/{id}`

```text
{ "email": Email, "thread": Email[], "draft": Draft | null, "review": Review | null }
```

`thread` holds the earlier emails with the same `thread_id`, oldest first, without the email itself. `draft` is the latest draft. `review` is the review that closed the email, or `null` while it is open.

### `POST /v1/emails/{id}/process`

No body. Classifies the email, asks Knowledge, writes a draft and returns the `Draft`. Processing an email that already has a draft replaces it (status must be `new`, `drafted`, `kb_unavailable` or `needs_human`, else `409`).

If Knowledge is down or times out, this still returns `200` with a `Draft` whose `status` is `kb_unavailable`, every `kb[].status` is `unavailable`, `cited_urls` is empty and the reply makes no product claims. `503` is reserved for the model itself being unavailable.

### `POST /v1/drafts/{id}/review`

```json
{ "action": "edit", "final_text": "...", "reason": "...", "reviewer": "Arjun Mehra" }
```

- `reviewer` is required.
- `edit` requires `final_text`, and it must differ from the draft reply.
- `edit`, `reject` and `escalate` require a non-empty `reason`.

Returns:

```json
{
  "status": "sent",
  "sent": { "outbox_id": "ob_0042" },
  "autonomy": { "category": "how_to", "streak": 0, "threshold": 20 }
}
```

`status` is the email's new status. `sent` is `null` unless something was written to the outbox. `409` if the draft is not the email's latest draft or the email is no longer awaiting review.

### `GET /v1/autonomy`

Returns `AutonomyRow[]`, one per category except `other`.

### `POST /v1/autonomy/{category}`

```json
{ "enabled": true, "reviewer": "Arjun Mehra" }
```

Returns the updated `AutonomyRow`. `409` with a `detail` explaining why when the category is locked or (for `enabled: true`) not eligible.

### `GET /v1/emails/{id}/audit`

Returns `AuditEntry[]`, oldest first.

### `GET /health`

`{"status": "ok", "service": "inbox", ...}`.

## Errors

Error bodies are `{"error": "<ClassName>", "detail": "<sentence for a person>"}`.

| Status | When                                                                  |
| ------ | --------------------------------------------------------------------- |
| 401    | Passcode missing or wrong on a `POST`.                                |
| 404    | Unknown email, draft or category.                                     |
| 409    | State conflict: stale draft, email already reviewed, autonomy locked. |
| 422    | Body fails validation (missing reason, unchanged edit, no reviewer).  |
| 429    | Daily LLM spend cap reached (`SpendCapReached`).                      |
| 503    | The model is unavailable. Knowledge being down is not an error.       |
