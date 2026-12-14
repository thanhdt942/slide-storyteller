# Slide Storyteller

An iterative AI presentation strategist and visual asset architect. `slide-storyteller` transforms raw topics or source materials into **Level 3 (Insightful)** slide narratives and a standardized media bundle through a gated 3-phase human-in-the-loop workflow (`DISCOVER` -> `ITERATE` -> `FINALIZE`) and a 4-way visual asset router.

All skill instructions, templates, schemas, and CLI scripts are authored in English, while generated presentation decks remain language-agnostic via `--lang` (with built-in generic-headline linting for both English and Vietnamese outputs).

> **Scope Boundary:** `slide-storyteller` is an **Upstream Content & Asset Architect**. It outputs a validated content and media bundle (`workspace/<slug>/final/` + `assets/`) ready for manual slide design or downstream slide compilers (such as `slide-generator`).

> **Path convention:** All `references/`, `templates/`, `schemas/`, and `scripts/` paths below are relative to the directory containing `SKILL.md` (for example `.agents/skills/slide-storyteller/scripts/...` when installed as a workspace skill, or `scripts/...` when running from the repository root).

---

## Prerequisites & Setup

- **Node.js 20+** (TypeScript ESM via `tsx`)
- Optional: `@mermaid-js/mermaid-cli` (`mmdc` in `PATH`) for automatic `.mmd` -> `.svg` diagram rendering
- Optional: API keys in `.env` for live AI image generation or web image search (all workflows run 100% offline with `--dry-run`)

```bash
npm install
cp .env.example .env   # Optional: configure providers; defaults to IMAGE_GEN_PROVIDER=dry-run
```

---

## Three-Phase Workflow

The skill operates as a strict 3-state machine and never skips gates. Each deck lives in an isolated workspace directory (`./workspace/<slug>/`).

### Phase 1: `DISCOVER` (Strategy & Angle Framing)

1. Read `references/01-strategy-and-angles.md`.
2. Scaffold the isolated project workspace:
   ```bash
   npx tsx scripts/init-project.ts \
     --slug <slug> \
     --topic "<topic>" \
     --lang <en|vi|...> \
     [--lens BUSINESS_STRATEGY,RESEARCH_TECH] \
     [--force]
   ```
3. Diagnose the 4 Strategy pillars (**Audience, Objective, Key Message, Context**), classify the topic into 1–2 **Adaptive Slicing Lenses**, and propose **2 MECE axes**, **2–3 angles** from the 7 Angles, and **1 Storytelling Arc**.
4. Wait for user direction before drafting full slides.

### Phase 2: `ITERATE` (Co-Creation Loop)

Repeats until explicit user sign-off (`"Lock this"`, `"Finalize"`, `"Export"`). On each turn:

1. **Critique & Level 3 Upgrade:** Evaluate against Relevance, Depth, Logic, Engagement, and Takeaway; flag missing facts with `[NEEDS_USER_DATA]`.
2. **Live Draft Delta:** Update `workspace/<slug>/drafts/working-draft.md` and increment `iterationCount` in `state.json`.
3. **Visual Radar:** Read `references/02-visual-routing-rules.md`, track slide visuals in `drafts/visual-tracker.md`, and save any user-supplied visuals under `assets/slide-XX-user.<ext>`. Never batch-generate AI images during `ITERATE`.
4. **Next Nudge:** Close with 1–2 focused questions or the single weakest logical gap.

### Phase 3: `FINALIZE` (Validation, Visual Production & Packaging)

Triggered **only** after explicit user approval.

1. Read `references/03-quality-checklist.md` and write finalized files under `workspace/<slug>/final/`:
   - `01-strategy-and-outline.md`
   - `02-slide-deck-content.md`
   - `03-deck-structured.json` (`DeckStructuredSchema`)
   - `04-asset-manifest.json` (`AssetManifestSchema`)
2. Run deterministic quality validation and resolve every `ERROR` before producing assets:
   ```bash
   npx tsx scripts/validate-deck.ts workspace/<slug>
   ```
3. Lock deck-wide visual consistency in `workspace/<slug>/assets/art-direction.md` (using `templates/art-direction.template.md`). `generate-ai-image.ts` fails fast if this file is missing.
4. Execute the 4-way visual asset router for items in `04-asset-manifest.json`:
   - **`AI_GENERATE` (style-locked generation or offline `--dry-run` prompt export):**
     ```bash
     npx tsx scripts/generate-ai-image.ts \
       --project workspace/<slug> \
       --id <asset_id> \
       [--provider gemini|openai|fal|dry-run] \
       [--dry-run]
     ```
   - **`WEB_SEARCH` (resolution >= 1000x560px + watermark blocklist + auto-fallback):**
     ```bash
     npx tsx scripts/fetch-web-image.ts \
       --project workspace/<slug> \
       --id <asset_id> \
       [--url <direct_url> | --search-provider unsplash|pexels|serper|tavily] \
       [--query "<override query>"] \
       [--credit "<attribution>"]
     ```
   - **`DATA_DIAGRAM` & `USER_REQUEST`:** Processed in Step 5.
5. Package diagrams, generate `final/TODO_USER_ASSETS.md`, recalculate manifest summary counts, and verify physical files for every `READY` asset:
   ```bash
   npx tsx scripts/build-bundle.ts workspace/<slug>
   ```
6. Reconcile visual paths in `final/02-slide-deck-content.md` with finalized `targetFile` paths in `final/04-asset-manifest.json`.

---

## 4-Way Visual Asset Router

| Route | Use When | CLI / Output |
|---|---|---|
| `DATA_DIAGRAM` | Charts, architectures, workflows, timelines, MECE matrices | `build-bundle.ts` -> `assets/slide-XX-diagram.mmd` (+ `.svg` via `mmdc` if installed) |
| `WEB_SEARCH` | Real people, physical products, locations, public scenes | `fetch-web-image.ts` -> `assets/slide-XX-web.<png\|jpg>` + `assets/credits.md` (auto-downgrades to `USER_REQUEST` on watermarked domains, private hosts, HTTP errors, or < 1000x560px) |
| `USER_REQUEST` | Internal dashboards, proprietary UI screenshots, private photos | Aggregated into `final/TODO_USER_ASSETS.md` with drop-in path `assets/slide-XX-user.png` |
| `AI_GENERATE` | Conceptual metaphors and editorial illustrations under one style lock | `generate-ai-image.ts` -> `assets/slide-XX-gen.png` (or `assets/slide-XX-prompt.txt` in `--dry-run`) |
| `NONE` | Typography-only breather or divider slides | No image file required |

---

## Repository & Output Layout

```text
slide-storyteller/
├── SKILL.md                              # Primary agent orchestrator (3-state machine & CLI guide)
├── README.md
├── package.json
├── tsconfig.json
├── .env.example
├── references/
│   ├── 01-strategy-and-angles.md         # 6-step strategy, 5W1H + 5 Adaptive MECE Lenses, 7 Angles, Level 1-3 rubric
│   ├── 02-visual-routing-rules.md        # 4-way decision tree, Visual Style Lock, web image quality gate
│   └── 03-quality-checklist.md           # 5 QC criteria, Headline-Only Read Test, anti-AI-slop rules
├── templates/
│   ├── working-draft.template.md         # Live ITERATE draft template
│   ├── visual-tracker.template.md        # Per-slide visual ledger template
│   ├── art-direction.template.md         # 5-parameter Visual Style Lock template
│   └── todo-user-assets.template.md      # Actionable user asset checklist template
├── schemas/
│   └── types.ts                          # Single-source-of-truth Zod schemas & TypeScript types
├── scripts/
│   ├── lib/manifest.ts                   # Shared atomic persistence, summary calculation & path safety
│   ├── init-project.ts                   # Workspace scaffolder
│   ├── validate-deck.ts                  # Deterministic deck quality linter (EN + VI generic headline checks)
│   ├── fetch-web-image.ts                # Web image downloader, SSRF/watermark/resolution gate & fallback
│   ├── generate-ai-image.ts              # Style-locked AI image generator (gemini, openai, fal, dry-run)
│   └── build-bundle.ts                   # Mermaid exporter, TODO_USER_ASSETS.md generator & file verifier
├── tests/                                # Vitest unit & regression suites
└── workspace/
    └── demo-smoke-test/                  # Verified end-to-end --dry-run example covering all 4 routes
```

---

## Configuration (`.env`)

All keys are optional; omit them to run offline with `--dry-run`.

| Variable | Purpose |
|---|---|
| `IMAGE_GEN_PROVIDER` | Default AI provider: `dry-run` (default), `gemini`, `openai`, or `fal` |
| `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL` | Google Imagen / Gemini image generation (default `imagen-3.0-generate-002`) |
| `OPENAI_API_KEY`, `OPENAI_IMAGE_MODEL` | OpenAI image generation (default `gpt-image-1`) |
| `FAL_KEY`, `FAL_IMAGE_MODEL` | fal.ai Flux generation (default `fal-ai/flux-pro/v1.1`) |
| `WEB_SEARCH_PROVIDER` | Optional default search provider: `unsplash`, `pexels`, `serper`, or `tavily` |
| `UNSPLASH_ACCESS_KEY`, `PEXELS_API_KEY`, `SERPER_API_KEY`, `TAVILY_API_KEY` | Provider API keys for `fetch-web-image.ts --search-provider` |

---

## Development & Verification

```bash
npm run typecheck   # Runs tsc --noEmit
npm test            # Runs vitest run
```

---

## Reference Documents

- `SKILL.md` — Primary orchestrator instructions for AI coding agents.
- `references/01-strategy-and-angles.md` — Read in `DISCOVER` for audience transformation, 5 Adaptive MECE Lenses, 7 Angles, and Level 3 quality criteria.
- `references/02-visual-routing-rules.md` — Read in `ITERATE` and `FINALIZE` for visual routing, Visual Style Lock, and fallback rules.
- `references/03-quality-checklist.md` — Read before `FINALIZE` for the 5 QC criteria, Headline-Only Read Test, and anti-AI-slop gates.
- `schemas/types.ts` — Authoritative Zod schemas for `state.json`, `03-deck-structured.json`, and `04-asset-manifest.json`.
