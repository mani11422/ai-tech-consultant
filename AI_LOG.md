# AI log

Record of work done with an AI assistant: what it did, what a human decided, what was checked.

## 2026-12-14 P0 scaffold

- Assistant: Claude Code (claude-opus-5-5).
- Human decided: product scope, service layout and ports, Windows-first tooling, coding standards, design direction, single-container Hugging Face deployment.
- Assistant wrote: CLAUDE.md, DESIGN.md, PLAN.md, design system and tokens, service skeletons with health endpoints, tooling config, deploy skeleton.
- Assistant chose: honcho as process supervisor (stops the container if any process dies), npm workspaces for inbox and web, self-hosted fonts via Fontsource, `claude-opus-5-5` as default model.
- Checked: `npm run setup`, `npm run lint` (clean), `npm run test` (13 passing), `npm run dev` plus `npm run smoke` (all four up, dev CORS present), production image built and smoked on :7860 through Caddy as uid 1000.
- Not checked: deploy to a real Space (P5); LLM calls (none exist yet).
