# Design system

The web app is an internal tool people keep open all day. It should feel calm and dense, closer to Linear, Front or the Stripe dashboard than to a demo or a landing page. Tokens live in `web/src/styles/tokens.css`; components use role tokens (`--color-border`), never raw palette values (`--gray-200`).

## Principles

- Information first. Tables, lists and split panes over cards and hero sections.
- Restraint. One accent color. Semantic colors only where they carry meaning.
- Explicit state. Every screen has a designed empty, loading and error state. A failure is a sentence, never a blank panel.
- No decoration: no gradients, glassmorphism, glow, sparkle "AI" icons or emoji.

## Type

- Inter for UI text. JetBrains Mono for ids, timestamps, hours, token counts, money and anything compared character by character.
- Base size 14px; tables 13px; labels and metadata 12px.
- Scale: 12 / 13 / 14 / 16 / 20. 20px is the largest size in the app (page titles only).
- Weights: 400 body, 500 emphasis and active nav, 600 titles. No bold in running text.
- Tabular figures for numeric columns (`font-variant-numeric: tabular-nums`), right-aligned.

## Color

Light theme only.

| Role                  | Token                   | Use                                          |
| --------------------- | ----------------------- | -------------------------------------------- |
| Page background       | `--color-bg`            | behind surfaces                              |
| Surface               | `--color-surface`       | panels, tables, inputs                       |
| Muted surface         | `--color-surface-muted` | sidebar, table headers                       |
| Border                | `--color-border`        | all dividers and outlines                    |
| Text / muted / subtle | `--color-text*`         | primary, secondary, metadata                 |
| Accent                | `--color-accent`        | primary button, links, focus ring, selection |
| Approved              | `--color-approved(-bg)` | approved drafts, approved baselines, healthy |
| Needs review          | `--color-review(-bg)`   | awaiting human review, degraded              |
| Escalated / failed    | `--color-failed(-bg)`   | escalations, errors, service down            |

Semantic colors appear as a small dot or a text badge with a tinted background, never as large fills. Status is always also stated in text; color alone never carries meaning.

## Layout

- Fixed left sidebar (`--sidebar-width`) with the four workspaces: Knowledge, Inbox, Scopes, Evals.
- Top bar (`--topbar-height`) with the workspace title and one health dot per service (knowledge, inbox, scoping) with its name in a tooltip and in text on hover.
- Content uses tables and split panes: list on the left, detail on the right.
- 4px spacing grid; use `--space-*` only.
- Radius 4px for small controls, 6px maximum anywhere.
- 1px borders separate things. Shadows only on overlays (menus, popovers, dialogs) via `--shadow-overlay`.
- Row height 32px in tables; control height 28px.

## States

| State   | Treatment                                                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Empty   | One line saying what is missing and, where possible, how to fill it: "No escalations yet."                                           |
| Loading | Skeleton rows that match the final layout. No spinners for content areas. Pulse disabled under `prefers-reduced-motion`.             |
| Error   | Plain text naming the failure and the affected service: "Knowledge service unavailable." Show a retry action when retrying can help. |
| Partial | Render what loaded; mark the failed part inline rather than failing the whole screen.                                                |

## Components

- Buttons: primary (accent fill), secondary (surface with border), ghost (text only). One primary per view.
- Badges: 12px text, tinted semantic background, `--radius-sm`.
- Tables: sticky header on `--color-surface-muted`, 13px text, hover row `--color-surface-hover`, selected row `--color-accent-subtle`.
- Ids, timestamps and hours in mono, 12px.
- Focus: 2px accent outline on every interactive element, visible on keyboard focus only.

## Writing in the UI

- Sentence case. Short, specific labels: "Approve draft", not "Submit".
- Say what happened and what to do next. No exclamation marks, no "Oops".
- Model output is labelled as a draft or suggestion until a human approves it.
