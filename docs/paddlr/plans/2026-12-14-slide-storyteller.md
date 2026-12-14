---
task_id: "pdl-2026-12-14-01"
title: "Implement slide-storyteller skill across all 5 stages"
classification: 2
status: "completed"
playbook: "feature"
active_phase: "completed"
done_predicate: "npx tsc --noEmit exits 0, npx vitest run passes all suites, E2E --dry-run smoke test covering all 4 visual routes succeeds with verified manifest and TODO_USER_ASSETS.md, and independent code-review reports no Critical or Important issues"
created_at: "2026-12-14T22:21:12+07:00"
updated_at: "2026-12-14T22:48:00+07:00"
---

# Implementation Plan: `slide-storyteller` Skill

- **Date:** 2026-12-14
- **Specification:** [2026-12-14-slide-storyteller.md](../specs/2026-12-14-slide-storyteller.md)
- **Status:** `completed`

---

## 1. Objective & Scope

Implement the complete `slide-storyteller` skill (docs, references, templates, Zod schemas, 5 CLI scripts, Vitest test suite, and E2E `--dry-run` smoke test) strictly in English while keeping presentation outputs language-agnostic (`--lang`).

### Throughput Checkpoint

- **Blocking first steps:** `package.json`, `npm install`, `tsconfig.json`, and `schemas/types.ts` (every script and test depends on these types).
- **Independent workstreams:** Stage 2 markdown docs (`SKILL.md`, `references/*`, `templates/*`) are decoupled from Stage 3–4 script internals; each script exports pure/testable functions with a thin CLI wrapper.
- **Shared mutable state:** `final/04-asset-manifest.json` is mutated by `fetch-web-image.ts`, `generate-ai-image.ts`, and `build-bundle.ts`. Consolidated manifest summary calculation and atomic file writes into `scripts/lib/manifest.ts` and re-read manifest immediately before async persistence to avoid lost updates.
- **Smallest safe decomposition:** Executed the 5 specification stages in order; verified `npx tsc --noEmit` after Stage 1 and test-first Red-Green cycles across Stages 3–4 before the Stage 5 E2E smoke test and independent code reviews.

---

## 2. Tasks

### Task 1: Stage 1 — Scaffold & Schemas
- **Consumes:** `slide_storyteller_skill_specification.md` Sections 1, 3, 7
- **Produces:** `package.json`, `tsconfig.json`, `.env.example`, `.gitignore`, `schemas/types.ts`
- [x] Step 1.1: Create `package.json`, `tsconfig.json`, `.env.example`, `.gitignore`, and install dependencies (`zod`, `tsx`, `sharp`, `dotenv`, `typescript`, `@types/node`, `vitest`).
- [x] Step 1.2: Implement `schemas/types.ts` matching Section 3 schemas and exported TypeScript types.
- [x] Step 1.3: Verify `npx tsc --noEmit` exits 0.

### Task 2: Stage 2 — Skill Docs & Templates
- **Consumes:** `slide_storyteller_skill_specification.md` Sections 2, 4
- **Produces:** `SKILL.md`, `references/01-strategy-and-angles.md`, `references/02-visual-routing-rules.md`, `references/03-quality-checklist.md`, `templates/working-draft.template.md`, `templates/visual-tracker.template.md`, `templates/art-direction.template.md`, `templates/todo-user-assets.template.md`
- [x] Step 2.1: Author `SKILL.md` with valid frontmatter and phase/CLI instructions.
- [x] Step 2.2: Author all 3 reference guides in `references/`.
- [x] Step 2.3: Author all 4 English Markdown templates in `templates/`.
- [x] Step 2.4: Verify all referenced paths in `SKILL.md` exist on disk.

### Task 3: Stage 3 — Core CLI Scripts (TDD)
- **Consumes:** `schemas/types.ts`, `templates/*`, spec Sections 5.1, 5.2, 5.5, 6
- **Produces:** `scripts/lib/manifest.ts`, `scripts/init-project.ts`, `scripts/validate-deck.ts`, `scripts/build-bundle.ts`, `tests/validate-deck.test.ts`, `tests/core-scripts.test.ts`
- [x] Step 3.1: Write failing tests for `validate-deck.ts`, `init-project.ts`, and `build-bundle.ts` (verified RED).
- [x] Step 3.2: Implement `scripts/lib/manifest.ts`, `scripts/init-project.ts`, `scripts/validate-deck.ts`, and `scripts/build-bundle.ts` (verified GREEN).
- [x] Step 3.3: Verify `npx tsc --noEmit` and `npx vitest run`.

### Task 4: Stage 4 — Asset Scripts (TDD)
- **Consumes:** `schemas/types.ts`, `scripts/lib/manifest.ts`, spec Sections 5.3, 5.4, 6
- **Produces:** `scripts/fetch-web-image.ts`, `scripts/generate-ai-image.ts`, `tests/fetch-web-image.test.ts`, `tests/generate-ai-image.test.ts`
- [x] Step 4.1: Write failing tests for `fetch-web-image.ts` and `generate-ai-image.ts` (verified RED).
- [x] Step 4.2: Implement `scripts/fetch-web-image.ts` (quality gate, watermark blocklist, SSRF/redirect checks, size cap, auto-fallback, `--url` and `--search-provider` adapters) and `scripts/generate-ai-image.ts` (art-direction lock, prompt assembly, multi-provider adapter + `--dry-run`) (verified GREEN).
- [x] Step 4.3: Verify `npx tsc --noEmit` and `npx vitest run`.

### Task 5: Stage 5 — Verification, E2E Dry-Run Smoke Test & Code Review
- **Consumes:** All skill files, scripts, and tests
- **Produces:** `workspace/demo-smoke-test/` verified E2E bundle, full verification logs, independent code review approval
- [x] Step 5.1: Execute full E2E `--dry-run` smoke test in `workspace/demo-smoke-test/` covering `AI_GENERATE`, `WEB_SEARCH`, `DATA_DIAGRAM`, and `USER_REQUEST`.
- [x] Step 5.2: Run `npx tsc --noEmit` and `npx vitest run` and record verbatim results.
- [x] Step 5.3: Dispatch independent read-only code-review subagent, fix all Critical and Important findings, and confirm final approval.
- [x] Step 5.4: Update canonical plan status to `completed` with complete evidence.

---

## 3. Verification & Evidence

- **Typecheck (`npx tsc --noEmit`):** `PASS` (exit code 0, zero diagnostics).
- **Unit & Regression Suite (`npx vitest run`):** `PASS` — 4 test files, 42 passed / 0 failed in 453ms:
  - `tests/validate-deck.test.ts` (9 tests)
  - `tests/core-scripts.test.ts` (11 tests)
  - `tests/generate-ai-image.test.ts` (7 tests)
  - `tests/fetch-web-image.test.ts` (15 tests)
- **End-to-End `--dry-run` Smoke Test (`workspace/demo-smoke-test/`):** `PASS`:
  - `npx tsx scripts/init-project.ts --slug demo-smoke-test --topic "Fixing Retrieval Precision Before Scaling Frontier LLMs" --lang en --lens BUSINESS_STRATEGY,RESEARCH_TECH --force` -> `INITIALIZED`
  - `npx tsx scripts/validate-deck.ts workspace/demo-smoke-test` -> `passed: true`, `issues: []`, 5-slide `headlineStory`
  - `npx tsx scripts/generate-ai-image.ts --project workspace/demo-smoke-test --id slide-01-hero --dry-run` -> `status: "APPROVED"`, wrote `assets/slide-01-prompt.txt`
  - `npx tsx scripts/fetch-web-image.ts --project workspace/demo-smoke-test --id slide-03-datacenter --url https://media.gettyimages.com/id/999/datacenter.jpg` -> `status: "FALLBACK_USER_REQUEST"` (`Blocked watermarked stock domain`)
  - `npx tsx scripts/build-bundle.ts workspace/demo-smoke-test` -> `passed: true`, `diagramsWritten: ["assets/slide-02-diagram.mmd"]`, `missingReadyFiles: []`, `summary: { total: 5, ready: 1, needsUserAction: 2, pending: 2 }`; `final/TODO_USER_ASSETS.md` renders Slide 03 (downgraded web asset) and Slide 04 (direct user asset) with drop-in paths.
- **Independent Read-Only Code Review:** `PASS` — Final reviewer verdict `Approve with Nits` (0 Critical, 0 Important).

---

## 4. Decisions & Trade-offs

- **Shared manifest helper (`scripts/lib/manifest.ts`):** Consolidates summary recomputation, crypto-random atomic temp-and-rename persistence, safe path boundary checks, and ESM direct-execution detection.
- **Node `util.parseArgs` strict CLI parsing:** Replaced custom flag parsing after review #1 so `--force=false`, `--dry-run=false`, unknown flags, and mutually exclusive `--url` + `--search-provider` fail fast instead of silently coercing or deleting workspaces.
- **Manual redirect validation & private-host blocking (`scripts/fetch-web-image.ts`):** Uses `redirect: "manual"` up to 5 hops and validates every target against watermark domains and RFC 1918 / loopback / IPv6 private ranges before issuing the request.
- **Manifest re-read before async writes (`scripts/generate-ai-image.ts`):** Prevents concurrent asset scripts from losing updates during long provider API calls.
