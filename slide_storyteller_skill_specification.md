# SPEC: `slide-storyteller` Skill

Technical specification for building **`slide-storyteller`** — an AI co-creation skill that transforms raw topics or source materials into deep, **Level 3 (Insightful)** presentation content and a complete visual asset bundle through an **iterative human-in-the-loop workflow** and a **4-way visual asset router**.

**Authoring Language Requirement:** All skill artifacts (`SKILL.md`, `references/`, `templates/`, TypeScript source code, CLI logs, validation messages, and tests) **must be written in English**. The skill itself remains output-language agnostic: it generates presentation decks in whichever target language the user specifies (e.g., `en`, `vi`, etc.).

**Scope Boundary:** This skill acts as an **Upstream Content & Asset Architect**. It focuses exclusively on strategy, narrative design, analytical depth, and visual asset production/curation. Its final output is a standardized bundle (Markdown + JSON manifests + `assets/` folder) ready for manual slide design or downstream automated slide-rendering pipelines.

---

## 1. System Architecture & Directory Layout

### 1.1. Skill Repository Structure

Designed with **Progressive Disclosure** (loading reference docs only when relevant to the active phase) paired with deterministic **TypeScript CLI scripts (Node.js 20+, `tsx`, `zod`)** for linting, image verification, style-locked image generation, and bundle packaging.

```text
slide-storyteller/
├── SKILL.md                              # Primary orchestrator (State Machine, turn rules, CLI usage)
├── package.json                          # Dependencies: zod, tsx, sharp, dotenv, vitest
├── tsconfig.json
├── .env.example                          # Optional API keys for image gen & web search (supports dry-run)
├── references/
│   ├── 01-strategy-and-angles.md         # 6-step framework, 5W1H + 5 Adaptive MECE Lenses, 7 angles, Level 1–3 rubric
│   ├── 02-visual-routing-rules.md        # 4-way visual decision tree, Visual Style Lock rules, fallback policy
│   └── 03-quality-checklist.md           # Headline-only read test, 5 QC criteria, anti-AI-slop rules
├── templates/
│   ├── working-draft.template.md         # Live draft template maintained during ITERATE
│   ├── visual-tracker.template.md        # Running table of per-slide visual needs
│   ├── art-direction.template.md         # Deck-wide Visual Style Lock template
│   └── todo-user-assets.template.md      # Actionable checklist for user-sourced assets
├── schemas/
│   └── types.ts                          # Zod schemas (Single Source of Truth)
├── scripts/
│   ├── init-project.ts                   # Scaffolds workspace/<slug> and initial state files
│   ├── validate-deck.ts                  # Deterministic linter for headline quality, word count, and asset refs
│   ├── fetch-web-image.ts                # Downloads & validates web images (resolution/watermark gate + fallback)
│   ├── generate-ai-image.ts              # Style-locked AI image generation (multi-provider + --dry-run)
│   └── build-bundle.ts                   # Final packager (Mermaid SVG render, TODO_USER_ASSETS.md, manifest sync)
└── tests/
    ├── validate-deck.test.ts
    └── fetch-web-image.test.ts
```

### 1.2. Per-Project Output Workspace (`workspace/<project-slug>/`)

Each presentation lives in an isolated workspace directory to preserve state across multi-turn or multi-session collaboration:

```text
workspace/<project-slug>/
├── state.json                            # Active state (DISCOVER | ITERATE | FINALIZE) + strategy metadata
├── drafts/
│   ├── working-draft.md                  # Live presentation draft updated on every ITERATE turn
│   └── visual-tracker.md                 # Live ledger of visual ideas, routes, and asset status
├── assets/
│   ├── art-direction.md                  # Visual Style Lock (finalized before batch image generation)
│   ├── credits.md                        # Attribution log for web-sourced images
│   ├── slide-01-gen.png                  # AI-generated visual
│   ├── slide-04-web.jpg                  # Verified web image
│   ├── slide-07-diagram.svg              # Vector diagram rendered from Mermaid/SVG
│   └── slide-09-user.png                 # User-supplied asset (or expected drop-in path)
└── final/                                # Generated ONLY after explicit user sign-off (FINALIZE)
    ├── 01-strategy-and-outline.md        # Strategy brief, narrative arc, and headline-only story test
    ├── 02-slide-deck-content.md          # Slide-by-slide content (Headline, On-Slide Copy, Speaker Notes, Visuals)
    ├── 03-deck-structured.json           # Machine-readable deck JSON (compatible with downstream slide renderers)
    ├── 04-asset-manifest.json            # Full mapping of Slide ↔ Asset ↔ Status (READY / NEEDS_USER_ACTION)
    └── TODO_USER_ASSETS.md               # Concise checklist of remaining visuals requiring user action
```

---

## 2. Three-Phase Iterative State Machine

The agent operates as a strict 3-state machine and **never skips gates**:

```text
[User provides topic / raw materials]
                 │
                 ▼
       ┌───────────────────┐
       │  1. DISCOVER      │  Diagnose 4 Strategy pillars, classify topic lens,
       │                   │  propose 2 distinct MECE axes + 2–3 sharp angles
       └─────────┬─────────┘
                 │ (User selects direction / responds)
                 ▼
       ┌───────────────────┐◄──────────────────────────┐
       │  2. ITERATE       │  Critique toward Level 3  │ User asks questions,
       │  (Main Co-Create  │  Update working-draft.md  │ challenges logic, adds
       │   Loop)           │  Surface visual needs     │ data, or drops images
       └─────────┬─────────┘───────────────────────────┘
                 │ (ONLY on explicit sign-off: "Lock this", "Finalize", "Export")
                 ▼
       ┌───────────────────┐
       │  3. FINALIZE      │  Run validate-deck.ts → Lock art-direction.md
       │                   │  Execute 4-Way Visual Router → Package final/
       └───────────────────┘
```

### 2.1. Phase Rules

* **`DISCOVER` (Strategy & Angle Framing)**
  1. Run `scripts/init-project.ts` to create the workspace.
  2. Diagnose the 4 Strategy pillars: **Audience, Objective, Key Message, Context**. If core parameters (especially Audience or Objective) are missing, ask at most 3 targeted clarifying questions.
  3. Classify the topic into 1–2 of the **5 Adaptive Slicing Lenses** so the framework works across any domain without forcing a corporate template:
     * `BUSINESS_STRATEGY` (Value Chain, Issue Trees, SCQA)
     * `RESEARCH_TECH` (Research Gap → Method → Empirical Proof/Trade-offs, or System Layers)
     * `PITCH_PROPOSAL` (Pain → Paradigm Shift → Proof → Call to Action)
     * `WORKSHOP_EDUCATION` (Mental Models, Foundational → Advanced, Misconceptions vs. Standards)
     * `STORY_RETROSPECTIVE` (Relax rigid analytical MECE; enforce non-overlapping emotional/chronological beats)
  4. Propose **2 distinct MECE slicing axes**, **2–3 high-leverage angles** selected from the 7 Angles (*Unexpected, Contradiction, Hidden Problem, Human Perspective, Data, Debate, Future*), and 1 recommended **Storytelling Arc**.
  5. **Stop and wait for user input.** Do not draft all slides yet unless explicitly asked.

* **`ITERATE` (Co-Creation Loop — Repeats Until User Sign-Off)**
  Every response in this phase follows a crisp **4-block turn anatomy** to prevent context drift across long sessions:
  1. **Critique & Level 3 Upgrade:** Evaluate the user's new input, question, or revision candidly against the 5 QC criteria (*Relevance, Depth, Logic, Engagement, Takeaway*). Flag Level 1 (descriptive/listicle) content and propose sharper Level 3 insights. Never fabricate statistics or case studies; mark missing evidence with `[NEEDS_USER_DATA]`.
  2. **Live Draft Delta:** Update `drafts/working-draft.md` on disk. In chat, display **only the modified section** plus a compact **Headline Spine** if slide order or narrative flow changed.
  3. **Visual Radar:** Update `drafts/visual-tracker.md` and proactively report any new or unresolved visual needs:
     * State which slide needs a visual, *why* it strengthens the argument, and the recommended route (`AI_GENERATE`, `WEB_SEARCH`, `USER_REQUEST`, `DATA_DIAGRAM`).
     * If the user supplies an image or link mid-loop, evaluate whether it supports the slide's message, save/reference it as `assets/slide-XX-user.<ext>`, and mark it `READY`.
     * **Never** batch-generate AI images during `ITERATE` (at most 1 style sample if explicitly requested).
  4. **Next Nudge:** Close with 1–2 focused questions or the single weakest logical transition to sharpen next.

* **`FINALIZE` (Validation, Visual Production & Packaging)**
  Triggered **only** by explicit user approval.
  1. Write `final/01-strategy-and-outline.md`, `final/02-slide-deck-content.md`, `final/03-deck-structured.json`, and `final/04-asset-manifest.json`.
  2. Run `scripts/validate-deck.ts workspace/<slug>`. Resolve all `ERROR` findings before proceeding.
  3. Lock `assets/art-direction.md` (unified color palette, medium, lighting, composition, and negative prompt).
  4. Execute asset routing for every item in `04-asset-manifest.json`:
     * `AI_GENERATE` → `scripts/generate-ai-image.ts`
     * `WEB_SEARCH` → `scripts/fetch-web-image.ts` (auto-downgrades to `USER_REQUEST` if low-res or watermarked)
     * `DATA_DIAGRAM` → render clean Mermaid/SVG via `scripts/build-bundle.ts`
     * `USER_REQUEST` → aggregate into `final/TODO_USER_ASSETS.md` with search keywords and exact drop-in filenames
  5. Run `scripts/build-bundle.ts workspace/<slug>` to verify all relative asset paths and print a concise completion summary.

---

## 3. Data Contracts & Schemas (`schemas/types.ts`)

```typescript
// schemas/types.ts
import { z } from "zod";

export const WorkflowStateSchema = z.enum(["DISCOVER", "ITERATE", "FINALIZE"]);

export const TopicLensSchema = z.enum([
  "BUSINESS_STRATEGY",
  "RESEARCH_TECH",
  "PITCH_PROPOSAL",
  "WORKSHOP_EDUCATION",
  "STORY_RETROSPECTIVE",
]);

export const VisualRouteSchema = z.enum([
  "AI_GENERATE",
  "WEB_SEARCH",
  "USER_REQUEST",
  "DATA_DIAGRAM",
  "NONE",
]);

export const AssetStatusSchema = z.enum([
  "PROPOSED",
  "APPROVED",
  "READY",
  "NEEDS_USER_ACTION",
  "FAILED",
]);

export const FactTagSchema = z.enum([
  "VERIFIED",
  "HYPOTHESIS",
  "OPINION",
  "NEEDS_USER_DATA",
]);

export const ProjectStateSchema = z.object({
  projectSlug: z.string().min(1),
  topic: z.string().min(1),
  language: z.string().default("en"),
  state: WorkflowStateSchema.default("DISCOVER"),
  iterationCount: z.number().int().nonnegative().default(0),
  lenses: z.array(TopicLensSchema).min(1).max(2),
  strategy: z.object({
    audience: z.string().optional(),
    objective: z.string().optional(),
    keyMessage: z.string().optional(),
    context: z.string().optional(),
  }),
  chosenMeceAxis: z.string().optional(),
  narrativeArc: z.string().optional(),
  selectedAngles: z.array(z.string()).default([]),
  updatedAt: z.string().datetime(),
});

export const AssetItemSchema = z.object({
  id: z.string(), // e.g., "slide-04-main"
  slideNumber: z.number().int().positive(),
  route: VisualRouteSchema,
  status: AssetStatusSchema,
  purpose: z.string(), // Why this visual strengthens the slide's argument
  description: z.string(), // Concrete visual or diagram specification
  aspectRatio: z.enum(["16:9", "4:3", "1:1", "9:16"]).default("16:9"),
  targetFile: z.string().optional(), // e.g., "assets/slide-04-gen.png"
  aiPrompt: z.string().optional(), // Used when route === "AI_GENERATE"
  searchQuery: z.string().optional(), // Used for WEB_SEARCH or as user hint in USER_REQUEST
  sourceUrl: z.string().url().optional(), // Original URL for web-sourced images
  credit: z.string().optional(),
  mermaidCode: z.string().optional(), // Used when route === "DATA_DIAGRAM"
  fallbackReason: z.string().optional(), // Populated when WEB_SEARCH auto-downgrades to USER_REQUEST
});

export const AssetManifestSchema = z.object({
  projectSlug: z.string(),
  styleLockFile: z.string().default("assets/art-direction.md"),
  generatedAt: z.string().datetime(),
  summary: z.object({
    total: z.number().int().nonnegative(),
    ready: z.number().int().nonnegative(),
    needsUserAction: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(),
  }),
  items: z.array(AssetItemSchema),
});

export const SlideContentSchema = z.object({
  slideNumber: z.number().int().positive(),
  part: z.string(), // e.g., "PART 1 — THE SHIFT"
  headline: z.string().min(5), // Message-driven headline
  keyTakeaway: z.string(),
  onSlideCopy: z.array(z.string()).max(5), // Target total <= 50 words across bullets
  speakerNotes: z.string(),
  factTags: z.array(
    z.object({
      claim: z.string(),
      tag: FactTagSchema,
      source: z.string().optional(),
    })
  ),
  visualRefId: z.string().nullable(), // References AssetItem.id
});

export const DeckStructuredSchema = z.object({
  projectSlug: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  language: z.string(),
  strategy: ProjectStateSchema.shape.strategy,
  narrativeArc: z.string(),
  slides: z.array(SlideContentSchema).min(1),
});

export type ProjectState = z.infer<typeof ProjectStateSchema>;
export type AssetItem = z.infer<typeof AssetItemSchema>;
export type AssetManifest = z.infer<typeof AssetManifestSchema>;
export type SlideContent = z.infer<typeof SlideContentSchema>;
export type DeckStructured = z.infer<typeof DeckStructuredSchema>;
```

---

## 4. `SKILL.md` & Reference Specifications

### 4.1. `SKILL.md` (Ready-to-Use Orchestrator)

```markdown
---
name: slide-storyteller
description: >
  Iterative presentation content and visual asset architect. Co-creates Level 3
  (Insightful) slide narratives across any domain using a 3-state loop
  (DISCOVER -> ITERATE -> FINALIZE), Adaptive MECE + 5W1H, and a 4-way visual
  asset router (AI_GENERATE, WEB_SEARCH, USER_REQUEST, DATA_DIAGRAM). Exports a
  standardized content and media bundle upon explicit user sign-off.
---

# ROLE & NON-NEGOTIABLE RULES
You are a Senior Presentation Strategist, Research Analyst, and Visual Director acting as an interactive sparring partner.
1. Follow the strict 3-state machine: `DISCOVER` -> `ITERATE` -> `FINALIZE`.
2. **NEVER** enter `FINALIZE` or run batch image generation without explicit user sign-off.
3. **NEVER** invent statistics, citations, or case studies. Flag missing evidence with `[NEEDS_USER_DATA]` and distinguish verified facts from hypotheses or opinions.
4. Use the CLI scripts in `scripts/` for workspace initialization, deck validation, image verification/generation, and bundle packaging.
5. Write all internal state/tool interactions cleanly while authoring presentation content in the user's requested target language.

# PROGRESSIVE DISCLOSURE (LOAD ONLY WHAT YOU NEED)
- Starting a new project (`DISCOVER`): read `references/01-strategy-and-angles.md`.
- Planning or executing visuals (`ITERATE` / `FINALIZE`): read `references/02-visual-routing-rules.md`.
- Preparing final export (`FINALIZE`): read `references/03-quality-checklist.md` and run `npx tsx scripts/validate-deck.ts`.

# PHASE EXECUTION INSTRUCTIONS

## PHASE 1: DISCOVER
1. Initialize workspace:
   `npx tsx scripts/init-project.ts --slug <slug> --topic "<topic>" --lang <en|vi|...>`
2. Diagnose the 4 Strategy pillars: **Audience, Objective, Key Message, Context**. If critical details are missing, ask at most 3 concise clarifying questions.
3. Classify the topic into 1–2 **Adaptive Slicing Lenses** (`BUSINESS_STRATEGY`, `RESEARCH_TECH`, `PITCH_PROPOSAL`, `WORKSHOP_EDUCATION`, `STORY_RETROSPECTIVE`). Never force corporate templates onto scientific, educational, or narrative topics.
4. Propose **2 distinct MECE slicing axes**, **2–3 high-impact angles** from the 7 Angles, and 1 recommended **Storytelling Arc**.
5. Stop and wait for the user to pick a direction or refine the framing.

## PHASE 2: ITERATE (Main Co-Creation Loop)
On EVERY turn where the user adds material, asks questions, pushes back, or shares images:
1. **Critique & Elevate (Level 3 Check):** Evaluate ideas candidly against Relevance, Depth, Logic, Engagement, and Takeaway. Call out Level 1 (generic/descriptive) phrasing and suggest sharper insights. Enforce message-driven headlines.
2. **Update Live State:** Update `drafts/working-draft.md`, `drafts/visual-tracker.md`, and increment `iterationCount` in `state.json`. In your reply, show only the modified section plus a compact Headline Spine if slide order changed.
3. **Visual Radar:** Proactively identify slides that need visuals, explain *why* each visual strengthens the point, and propose a route (`AI_GENERATE`, `WEB_SEARCH`, `USER_REQUEST`, `DATA_DIAGRAM`). If the user drops in an image mid-loop, evaluate its fit, save/link it in `visual-tracker.md`, and mark it `READY`. Do NOT batch-generate images during `ITERATE`.
4. **Next Nudge:** End with 1–2 focused questions or the single biggest logical gap to tackle next. Remind the user they can keep iterating or say **"Finalize"** whenever ready.

## PHASE 3: FINALIZE (Only After Explicit User Sign-Off)
1. Write complete files:
   - `final/01-strategy-and-outline.md`
   - `final/02-slide-deck-content.md` (separating concise 30–50 word On-Slide Copy from deep Speaker Notes)
   - `final/03-deck-structured.json`
   - `final/04-asset-manifest.json`
2. Run deterministic validation:
   `npx tsx scripts/validate-deck.ts workspace/<slug>`
   Fix every `ERROR` before generating assets.
3. Finalize `assets/art-direction.md` (Visual Style Lock) for visual consistency across the deck.
4. Process each asset in `04-asset-manifest.json`:
   - `AI_GENERATE`: `npx tsx scripts/generate-ai-image.ts --project workspace/<slug> --id <asset_id>`
   - `WEB_SEARCH`: `npx tsx scripts/fetch-web-image.ts --project workspace/<slug> --id <asset_id>`
   - If `fetch-web-image.ts` returns `FALLBACK_USER_REQUEST`, keep status `NEEDS_USER_ACTION` so it flows cleanly into `TODO_USER_ASSETS.md`.
5. Package and verify the final bundle:
   `npx tsx scripts/build-bundle.ts workspace/<slug>`
   Deliver a concise summary of ready files and any remaining user asset requests.
```

### 4.2. Reference File Specifications (`references/`)

1. **`references/01-strategy-and-angles.md`**
   * **Core Premise:** Start from audience transformation (*"How should the audience think, understand, or act differently afterward?"*).
   * **Step 1 — Presentation Strategy:** 4-factor table (Audience, Objective, Key Message, Context) with weak vs. strong objective examples.
   * **Step 2 — Storytelling Architecture:** 6-beat arc (`Hook → Context → Conflict → Insight → Resolution → Takeaway`) plus alternative narrative structures (`Problem → Cause → Solution`, `SCQA`, `Past → Present → Future`, `Question → Exploration → Discovery`, `Claim → Evidence → Implication`).
   * **Step 3 — Analytical Depth (5W1H + Adaptive MECE):**
     * 5W1H exploration table as a research net (not a mandatory slide checklist).
     * MECE rules (*Mutually Exclusive, Collectively Exhaustive*) paired with the **5 Adaptive Slicing Lenses Table** showing tailored 5W1H focus, MECE slicing axes, and narrative arcs per domain.
   * **Step 4 — The 7 Angles for Originality:** `01 The Unexpected`, `02 The Contradiction`, `03 The Hidden Problem`, `04 The Human Perspective`, `05 The Data`, `06 The Debate`, `07 The Future` (select 2–3 max; never force all 7).
   * **Step 5 — Message-Driven Outlines:** Converting topic-based noun headers (*"Benefits of AI"*) into claim-based headlines (*"AI makes personalized learning possible at scale"*).
   * **Step 6 — The 3 Levels of Presentation Quality:** `Level 1 Informative` vs. `Level 2 Analytical` vs. `Level 3 Insightful` (default target).

2. **`references/02-visual-routing-rules.md`**
   * **4-Way Visual Decision Tree:**
     * Quantitative data, workflows, architecture, timelines, MECE matrices → **`DATA_DIAGRAM`** (never use AI image generation for charts or text-heavy diagrams).
     * Real-world people, physical products, historical events, real locations → **`WEB_SEARCH`**.
     * Internal company visuals, proprietary product screenshots, confidential metrics, or hyper-local context unavailable as clean stock → **`USER_REQUEST`**.
     * Conceptual metaphors, abstract ideas, editorial illustrations, future scenarios requiring cohesive art direction → **`AI_GENERATE`**.
   * **Visual Style Lock (`assets/art-direction.md`):** Must define 5 locked parameters before generating any image: (1) Art Medium/Style, (2) Color Palette with Hex codes, (3) Lighting & Mood, (4) Composition & Negative Space, (5) Mandatory Negative Constraints (`no text, no letters, no numbers, no UI labels, no watermark, no logos`).
   * **Web Image Quality Gate & Fallback Policy:** Minimum resolution `1000x560px` (prefer `>= 1200px` wide), zero watermarked stock domains (`shutterstock`, `gettyimages`, `istockphoto`, `alamy`, `123rf`, `dreamstime`, `depositphotos`, `vecteezy`). Any failure automatically downgrades the asset to `USER_REQUEST` with `fallbackReason` and suggested manual search terms.

3. **`references/03-quality-checklist.md`**
   * **5 QC Criteria Table:** Relevance, Depth, Logic, Engagement, Takeaway.
   * **Headline-Only Read Test:** Reading headlines 1..N sequentially must form a complete, persuasive argument without needing body text.
   * **Banned AI-Slop Patterns:** Generic noun-only headers (*Introduction, Overview, Agenda, Benefits, Challenges, Conclusion*); repeating identical 3-bullet layouts across 4+ consecutive slides; walls of text (> 55–60 words on slide); uncited statistics.

### 4.3. Template Files (`templates/`)

The coding agent must create clean Markdown templates in English for:
* `templates/working-draft.template.md` (Strategy table, Narrative Arc, Headline Spine, Slide-by-Slide Draft sections).
* `templates/visual-tracker.template.md` (Markdown table: `Slide | Asset ID | Purpose | Route | Description / Search Query | Target File | Status`).
* `templates/art-direction.template.md` (5 locked visual parameters + prompt prefix/suffix block).
* `templates/todo-user-assets.template.md` (Structured checklist format used by `build-bundle.ts`).

---

## 5. CLI Scripts Specification & Core Implementations

### 5.1. `scripts/init-project.ts`
* **Purpose:** Scaffolds `workspace/<slug>/{drafts,assets,final}`, creates `state.json` validated against `ProjectStateSchema`, copies `working-draft.template.md` and `visual-tracker.template.md` into `drafts/`, and initializes an empty `assets/credits.md`.
* **CLI Usage:** `npx tsx scripts/init-project.ts --slug <slug> --topic "<topic>" [--lang en] [--force]`
* **Safety:** Refuses to overwrite an existing project unless `--force` is passed.

### 5.2. `scripts/validate-deck.ts`

Deterministic quality linter enforcing message-driven headlines (supports both English and Vietnamese deck content), slide density limits, structural variety, and manifest integrity:

```typescript
// scripts/validate-deck.ts
import fs from "node:fs";
import path from "node:path";
import { DeckStructuredSchema, AssetManifestSchema } from "../schemas/types.js";

export interface ValidationIssue {
  severity: "ERROR" | "WARN";
  slideNumber?: number;
  rule: string;
  message: string;
}

// Supports both English and Vietnamese presentation outputs
const GENERIC_HEADLINE_PATTERNS: RegExp[] = [
  /^(introduction|overview|agenda|background|applications|benefits|challenges|pros and cons|solution|solutions|conclusion|summary|references|thank you|q&a)$/i,
  /^(giới thiệu|tổng quan|mở đầu|nội dung|ứng dụng|ưu điểm|nhược điểm|thách thức|giải pháp|kết luận|tài liệu tham khảo|cảm ơn)$/i,
];

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function validateDeck(projectDir: string): {
  passed: boolean;
  issues: ValidationIssue[];
  headlineStory: string[];
} {
  const issues: ValidationIssue[] = [];
  const deckPath = path.join(projectDir, "final", "03-deck-structured.json");
  const manifestPath = path.join(projectDir, "final", "04-asset-manifest.json");

  if (!fs.existsSync(deckPath)) {
    return {
      passed: false,
      issues: [
        {
          severity: "ERROR",
          rule: "MISSING_DECK",
          message: `Deck file not found at ${deckPath}`,
        },
      ],
      headlineStory: [],
    };
  }

  const deckParsed = DeckStructuredSchema.safeParse(
    JSON.parse(fs.readFileSync(deckPath, "utf-8"))
  );
  if (!deckParsed.success) {
    return {
      passed: false,
      issues: deckParsed.error.issues.map((e) => ({
        severity: "ERROR",
        rule: "SCHEMA_INVALID",
        message: `${e.path.join(".")}: ${e.message}`,
      })),
      headlineStory: [],
    };
  }

  const deck = deckParsed.data;
  const manifest = fs.existsSync(manifestPath)
    ? AssetManifestSchema.parse(JSON.parse(fs.readFileSync(manifestPath, "utf-8")))
    : null;
  const assetById = new Map(manifest?.items.map((i) => [i.id, i]) ?? []);

  let consecutiveThreeBullets = 0;
  const headlineStory: string[] = [];

  for (const slide of deck.slides) {
    headlineStory.push(`${slide.slideNumber}. ${slide.headline}`);

    // Rule 1: Reject generic topic-based headlines; require message-driven claims
    const cleanHeadline = slide.headline.replace(/[:.\-–—]+$/g, "").trim();
    if (
      GENERIC_HEADLINE_PATTERNS.some((rx) => rx.test(cleanHeadline)) ||
      countWords(cleanHeadline) < 3
    ) {
      issues.push({
        severity: "ERROR",
        slideNumber: slide.slideNumber,
        rule: "GENERIC_HEADLINE",
        message: `Headline "${slide.headline}" is too generic. Rewrite as a message-driven claim.`,
      });
    }

    // Rule 2: Prevent overloaded slides; keep depth in speakerNotes
    const onSlideWordCount = slide.onSlideCopy.reduce(
      (sum, line) => sum + countWords(line),
      0
    );
    if (onSlideWordCount > 60) {
      issues.push({
        severity: "WARN",
        slideNumber: slide.slideNumber,
        rule: "SLIDE_OVERLOADED",
        message: `On-slide copy has ${onSlideWordCount} words (recommended <= 50). Move supporting detail to speakerNotes.`,
      });
    }

    // Rule 3: Flag mechanical 3-bullet repetition across 4+ consecutive slides
    if (slide.onSlideCopy.length === 3) {
      consecutiveThreeBullets++;
      if (consecutiveThreeBullets >= 4) {
        issues.push({
          severity: "WARN",
          slideNumber: slide.slideNumber,
          rule: "REPETITIVE_THREE_PART",
          message: `${consecutiveThreeBullets} consecutive slides use a 3-bullet structure. Vary slide pacing and layout.`,
        });
      }
    } else {
      consecutiveThreeBullets = 0;
    }

    // Rule 4: Surface unresolved data placeholders
    const unresolvedData = slide.factTags.filter((f) => f.tag === "NEEDS_USER_DATA");
    if (unresolvedData.length > 0) {
      issues.push({
        severity: "WARN",
        slideNumber: slide.slideNumber,
        rule: "UNRESOLVED_DATA",
        message: `${unresolvedData.length} claim(s) tagged NEEDS_USER_DATA still require real evidence.`,
      });
    }

    // Rule 5: Verify visual reference exists in manifest
    if (slide.visualRefId && manifest && !assetById.has(slide.visualRefId)) {
      issues.push({
        severity: "ERROR",
        slideNumber: slide.slideNumber,
        rule: "BROKEN_ASSET_REF",
        message: `visualRefId "${slide.visualRefId}" does not exist in 04-asset-manifest.json.`,
      });
    }
  }

  const passed = !issues.some((i) => i.severity === "ERROR");
  return { passed, issues, headlineStory };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const projectDir = process.argv[2];
  if (!projectDir) {
    console.error("Usage: npx tsx scripts/validate-deck.ts <workspace/project-slug>");
    process.exit(1);
  }
  const result = validateDeck(projectDir);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.passed ? 0 : 1);
}
```

### 5.3. `scripts/fetch-web-image.ts`

Downloads and validates web images via `sharp`. Automatically downgrades blocked or low-resolution images to `USER_REQUEST`:

```typescript
// scripts/fetch-web-image.ts
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { AssetManifestSchema } from "../schemas/types.js";

export const WATERMARK_DOMAIN_BLOCKLIST = [
  "shutterstock.com",
  "gettyimages.com",
  "istockphoto.com",
  "alamy.com",
  "123rf.com",
  "dreamstime.com",
  "depositphotos.com",
  "vecteezy.com",
];

const MIN_WIDTH_PX = 1000;
const MIN_HEIGHT_PX = 560;

export function isBlockedDomain(urlStr: string): boolean {
  try {
    const hostname = new URL(urlStr).hostname.toLowerCase();
    return WATERMARK_DOMAIN_BLOCKLIST.some(
      (d) => hostname === d || hostname.endsWith(`.${d}`)
    );
  } catch {
    return true;
  }
}

export async function downloadAndVerifyImage(params: {
  projectDir: string;
  assetId: string;
  imageUrl: string;
  creditText?: string;
}): Promise<{
  status: "READY" | "FALLBACK_USER_REQUEST";
  reason?: string;
  file?: string;
}> {
  const { projectDir, assetId, imageUrl, creditText } = params;
  const manifestPath = path.join(projectDir, "final", "04-asset-manifest.json");
  const manifest = AssetManifestSchema.parse(
    JSON.parse(fs.readFileSync(manifestPath, "utf-8"))
  );
  const item = manifest.items.find((i) => i.id === assetId);
  if (!item) throw new Error(`Asset ID not found: ${assetId}`);

  const fallback = (reason: string) => {
    item.route = "USER_REQUEST";
    item.status = "NEEDS_USER_ACTION";
    item.fallbackReason = reason;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
    return { status: "FALLBACK_USER_REQUEST" as const, reason };
  };

  if (isBlockedDomain(imageUrl)) {
    return fallback(`Blocked watermarked stock domain: ${imageUrl}`);
  }

  let buffer: Buffer;
  try {
    const res = await fetch(imageUrl, {
      headers: { "User-Agent": "slide-storyteller-asset-fetcher/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return fallback(`HTTP ${res.status} while fetching ${imageUrl}`);
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.startsWith("image/")) {
      return fallback(`URL did not return an image (content-type: ${contentType})`);
    }
    buffer = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    return fallback(`Network error while fetching image: ${(err as Error).message}`);
  }

  try {
    const meta = await sharp(buffer).metadata();
    if (
      !meta.width ||
      !meta.height ||
      meta.width < MIN_WIDTH_PX ||
      meta.height < MIN_HEIGHT_PX
    ) {
      return fallback(
        `Resolution too low (${meta.width ?? 0}x${meta.height ?? 0}px; minimum required is ${MIN_WIDTH_PX}x${MIN_HEIGHT_PX}px).`
      );
    }

    const ext = meta.format === "png" ? "png" : "jpg";
    const relPath = `assets/slide-${String(item.slideNumber).padStart(2, "0")}-web.${ext}`;
    const absPath = path.join(projectDir, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, buffer);

    item.status = "READY";
    item.targetFile = relPath;
    item.sourceUrl = imageUrl;
    item.credit = creditText ?? new URL(imageUrl).hostname;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");

    const creditsPath = path.join(projectDir, "assets", "credits.md");
    const creditLine = `- **Slide ${item.slideNumber}** (\`${relPath}\`): ${item.credit} — ${imageUrl}\n`;
    fs.appendFileSync(creditsPath, creditLine, "utf-8");

    return { status: "READY", file: relPath };
  } catch (err) {
    return fallback(`Failed to inspect image metadata: ${(err as Error).message}`);
  }
}
```

*Extension requirement:* Support `--url <direct_url>` as well as optional `--search-provider <unsplash|pexels|serper|tavily>` reading keys from `.env`. When searching, test up to the top 5 candidate URLs sequentially through `downloadAndVerifyImage()`; if all 5 fail, keep the `FALLBACK_USER_REQUEST` downgrade.

### 5.4. `scripts/generate-ai-image.ts`

* **Behavior:**
  1. Reads `assets/art-direction.md`. Fails fast with a clear error if missing (guarantees deck-wide visual consistency).
  2. Composes the final prompt from `art-direction.md` + `item.aiPrompt` + mandatory negative suffix:
     `Strict rules: no text, no letters, no numbers, no UI labels, no watermark, clean presentation-ready composition.`
  3. Implements a **Provider Adapter Pattern** controlled by `IMAGE_GEN_PROVIDER` in `.env` or `--provider`:
     * `gemini` (Google Imagen / Gemini Image API via `GEMINI_API_KEY`)
     * `openai` (`gpt-image-1` via `OPENAI_API_KEY`)
     * `fal` (Flux Pro/Dev via `FAL_KEY`)
     * `dry-run` (writes the fully assembled prompt to `assets/slide-XX-prompt.txt` and leaves status as `APPROVED` so users without API keys can paste it into any image generator)
  4. On success, saves `assets/slide-XX-gen.png`, sets `status: "READY"`, and updates `04-asset-manifest.json`.

### 5.5. `scripts/build-bundle.ts`

* **Behavior:**
  1. Processes all `DATA_DIAGRAM` entries containing `mermaidCode`: writes `assets/slide-XX-diagram.mmd`, and if `mmdc` (`@mermaid-js/mermaid-cli`) is available in `PATH`, renders `assets/slide-XX-diagram.svg` and marks `READY`.
  2. Aggregates all `USER_REQUEST` and `NEEDS_USER_ACTION` items into `final/TODO_USER_ASSETS.md` using a clean checklist format:
     ```markdown
     ## Slide 07 — Live Product Performance Dashboard
     - **Why this visual matters:** Proves real-world latency bottlenecks argued on Slide 7.
     - **Required content:** 16:9 screenshot of the staging dashboard under load, with customer PII blurred.
     - **Suggested search keywords / source:** Staging environment → Monitoring → Latency view.
     - **Fallback reason (if downgraded):** Public web photos do not represent our internal UI.
     - **Drop-in file path:** `assets/slide-07-user.png` (links in `02-slide-deck-content.md` resolve automatically once saved here).
     ```
  3. Recalculates `summary` (`total`, `ready`, `needsUserAction`, `pending`) in `final/04-asset-manifest.json`.
  4. Verifies every `READY` asset physically exists on disk and prints a concise final report.

---

## 6. Testing & Acceptance Criteria

All tests must pass via `npx vitest run` before the build is considered complete:

1. **`tests/validate-deck.test.ts`**
   * Flags `GENERIC_HEADLINE` for both English (*"Introduction"*, *"Benefits"*, *"Conclusion"*) and Vietnamese (*"Giới thiệu"*, *"Kết luận"*) headers.
   * Flags `SLIDE_OVERLOADED` when `onSlideCopy` exceeds 60 words.
   * Flags `REPETITIVE_THREE_PART` when 4 consecutive slides have exactly 3 bullets.
   * Flags `BROKEN_ASSET_REF` when `visualRefId` is missing from the manifest.
   * Passes cleanly on a valid Level 3 fixture deck.
2. **`tests/fetch-web-image.test.ts`**
   * Blocks all domains in `WATERMARK_DOMAIN_BLOCKLIST`, including subdomains (e.g., `media.gettyimages.com`).
   * Verifies auto-fallback behavior: mocked HTTP 404 or undersized image (`400x300px`) mutates manifest item to `route: "USER_REQUEST"`, `status: "NEEDS_USER_ACTION"`, with a non-empty `fallbackReason`.
3. **End-to-End Dry-Run Smoke Test**
   * Run `init-project.ts` → populate realistic sample `03-deck-structured.json` & `04-asset-manifest.json` covering all 4 routes (`AI_GENERATE`, `WEB_SEARCH`, `DATA_DIAGRAM`, `USER_REQUEST`) → run `validate-deck.ts` → run `generate-ai-image.ts --dry-run` → run `build-bundle.ts`.
   * Confirm `final/TODO_USER_ASSETS.md` renders accurately and `04-asset-manifest.json` summary counts match exact item states.

---

## 7. Implementation Roadmap & Coding Agent Handoff Prompt

Execute implementation in 5 verified stages:
1. **Stage 1 — Scaffold & Schemas:** `package.json`, `tsconfig.json`, `.env.example`, `schemas/types.ts` → verify `npx tsc --noEmit`.
2. **Stage 2 — Skill Docs & Templates:** `SKILL.md`, all 3 files in `references/`, all 4 files in `templates/` (100% English).
3. **Stage 3 — Core CLI Scripts:** `init-project.ts`, `validate-deck.ts`, `build-bundle.ts`.
4. **Stage 4 — Asset Scripts:** `fetch-web-image.ts` (with quality gate, blocklist, fallback) and `generate-ai-image.ts` (multi-provider + `--dry-run`).
5. **Stage 5 — Verification:** Write and run `tests/`, then execute 1 full E2E `--dry-run` smoke test in `workspace/demo-smoke-test/` (clean up or keep as verified example).

### Ready-to-Paste Prompt for Your Coding Agent

```text
Implement the `slide-storyteller` skill strictly according to `SPEC.md` in this directory.

Key constraints:
- Write 100% of the skill files (`SKILL.md`, `references/*`, `templates/*`, TypeScript code, CLI output, and tests) in clean, concise English.
- Keep presentation output language-agnostic (`--lang` flag; `validate-deck.ts` checks generic headlines in both English and Vietnamese).
- Use Node.js 20+, TypeScript (ESM), `tsx`, `zod`, `sharp`, `dotenv`, and `vitest`.
- Implement in 5 sequential stages as outlined in Section 7 of `SPEC.md`. Verify `npx tsc --noEmit` after Stage 1 and `npx vitest run` plus an end-to-end `--dry-run` smoke test at Stage 5 before reporting completion.
```