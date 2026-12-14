# AI log

Record of work done with an AI assistant: what it did, what a human decided, what was checked.

## 2026-12-14 P0 scaffold

- Assistant: Claude Code (claude-opus-5-5).
- Human decided: product scope, service layout and ports, Windows-first tooling, coding standards, design direction, single-container Hugging Face deployment.
- Assistant wrote: CLAUDE.md, DESIGN.md, PLAN.md, design system and tokens, service skeletons with health endpoints, tooling config, deploy skeleton.
- Assistant chose: honcho as process supervisor (stops the container if any process dies), npm workspaces for inbox and web, self-hosted fonts via Fontsource, `claude-opus-5-5` as default model.
- Checked: `npm run setup`, `npm run lint` (clean), `npm run test` (13 passing), `npm run dev` plus `npm run smoke` (all four up, dev CORS present), production image built and smoked on :7860 through Caddy as uid 1000.
- Not checked: deploy to a real Space (P5); LLM calls (none exist yet).

## 2026-12-14 LLM providers and budget

- Human decided: no API key yet, so a `stub` provider for every service; total API budget under $5; Sonnet 5.5 for answers, drafts and scope, Haiku 5.5 for classification, image descriptions and eval judging; daily cap $2; at most 100 image descriptions; no local Docker rebuilds until deploy.
- Assistant chose: one shared SQLite ledger so the daily cap is a single total across services (DESIGN.md explains the trade-off); retries in the wrapper with SDK retries off, so every attempt is recorded; the stub generates output from the request's JSON schema.
- Assistant filled `config/pricing.json` from the Claude API reference's cached price table (2026-11-03). Needs human verification before real runs.
- Checked: wrapper tests in all three services, including the real Anthropic SDK against a mocked HTTP transport (request shape, cache breakpoint, strict tool, 429 retry). No real API call was made.
