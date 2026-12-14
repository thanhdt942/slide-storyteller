# Spec: `slide-storyteller` Skill Implementation

- **Date:** 2026-12-14
- **Authoritative Source:** [slide_storyteller_skill_specification.md](../../../slide_storyteller_skill_specification.md)
- **Classification:** Level 2 (Standard greenfield skill & CLI tooling feature)

## 1. Problem & Goal

Build the complete `slide-storyteller` skill and deterministic TypeScript CLI suite so an AI agent can co-create Level 3 (Insightful) slide decks through a 3-state loop (`DISCOVER` -> `ITERATE` -> `FINALIZE`) and a 4-way visual asset router (`AI_GENERATE`, `WEB_SEARCH`, `USER_REQUEST`, `DATA_DIAGRAM`).

## 2. Scope & Constraints

- **In scope:**
  - Package scaffold (`package.json`, `tsconfig.json`, `.env.example`, `.gitignore`) and single-source-of-truth Zod schemas (`schemas/types.ts`).
  - English skill documentation (`SKILL.md`, `references/01-strategy-and-angles.md`, `references/02-visual-routing-rules.md`, `references/03-quality-checklist.md`) and 4 Markdown templates (`templates/*.template.md`).
  - Five TypeScript (ESM) CLI scripts: `init-project.ts`, `validate-deck.ts`, `build-bundle.ts`, `fetch-web-image.ts`, and `generate-ai-image.ts`.
  - Automated Vitest suites (`tests/validate-deck.test.ts`, `tests/fetch-web-image.test.ts`, plus script coverage for `init-project`, `build-bundle`, and `generate-ai-image`).
  - Verified end-to-end `--dry-run` smoke test in `workspace/demo-smoke-test/` covering all 4 visual routes.
- **Out of scope:**
  - Downstream PPTX/HTML/Slide rendering engines.
  - Paid external API execution (verified via provider adapters, unit fakes, and `--dry-run`).
- **Language rule:** All skill files, templates, code, CLI output, and tests are in English; presentation deck outputs remain language-agnostic via `--lang` (with EN + VI generic headline detection in `validate-deck.ts`).

## 3. Recorded Assumptions

1. **Initial lenses on `init-project.ts`:** Because `ProjectStateSchema.lenses` requires 1–2 `TopicLens` values, `init-project.ts` accepts optional `--lens` (repeatable or comma-separated) and defaults to `["BUSINESS_STRATEGY"]` so `state.json` validates against `ProjectStateSchema` immediately on creation.
2. **Art-direction gate:** `init-project.ts` intentionally omits `assets/art-direction.md` so `generate-ai-image.ts` enforces the Visual Style Lock fail-fast contract until `FINALIZE`.
3. **Mermaid CLI availability:** `mmdc` is not installed in the current host `PATH`; `build-bundle.ts` writes `assets/slide-XX-diagram.mmd`, checks `mmdc` dynamically at runtime, renders `.svg` + marks `READY` when `mmdc` succeeds, and keeps `.mmd` + non-`READY` pending status when `mmdc` is absent.
4. **Search candidate recovery:** When `fetch-web-image.ts` iterates up to 5 candidate URLs from a search provider, a later valid candidate clears any prior candidate's temporary `USER_REQUEST` downgrade (`route: "WEB_SEARCH"`, `fallbackReason: undefined`, `status: "READY"`).
5. **Summary synchronization:** Manifest-mutating commands (`fetch-web-image.ts`, `generate-ai-image.ts`, `build-bundle.ts`) recompute `summary` (`total`, `ready`, `needsUserAction`, `pending`) via one shared helper and write files atomically.
6. **ESM entrypoint detection:** All CLI scripts compare resolved `fileURLToPath(import.meta.url)` against `path.resolve(process.argv[1])` so relative `npx tsx scripts/<name>.ts` invocations execute reliably.

## 4. Acceptance Criteria

1. `npx tsc --noEmit` exits 0 with zero errors.
2. `npx vitest run` passes all test suites, including all required assertions from Section 6 of `slide_storyteller_skill_specification.md`.
3. End-to-end `--dry-run` smoke test in `workspace/demo-smoke-test/` executes `init-project.ts`, `validate-deck.ts`, `generate-ai-image.ts --dry-run`, `fetch-web-image.ts` (watermark fallback), and `build-bundle.ts` across all 4 visual routes, confirming `final/TODO_USER_ASSETS.md` and `final/04-asset-manifest.json` summary counts match exact item states.
