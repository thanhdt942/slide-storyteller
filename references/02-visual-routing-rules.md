# Reference 02 — Visual Routing Rules & Visual Style Lock

Load this reference during **`ITERATE`** (Visual Radar) and **`FINALIZE`** (Art Direction & Asset Execution).

---

## 1. The 4-Way Visual Decision Tree

Assign exactly one route to every slide visual in `drafts/visual-tracker.md` and `final/04-asset-manifest.json`. Never default blindly to AI image generation.

| Route | Use When | Never Use When | Target Output |
|---|---|---|---|
| **`DATA_DIAGRAM`** | Quantitative charts, system architectures, workflows, timelines, comparison tables, MECE issue trees, process loops. | Emotional portraits or photographic proof. | `assets/slide-XX-diagram.mmd` (+ `assets/slide-XX-diagram.svg` when `mmdc` is installed) |
| **`WEB_SEARCH`** | Real-world people, physical products, historical events, real locations, hardware, recognizable public scenes. | Proprietary internal UI, abstract metaphors, or confidential customer data. | `assets/slide-XX-web.<jpg\|png>` + attribution row in `assets/credits.md` |
| **`USER_REQUEST`** | Internal company photos, proprietary product screenshots, private metrics dashboards, branded team photos, hyper-local context unavailable as clean stock. | Generic editorial metaphors that AI can illustrate cleanly. | `assets/slide-XX-user.<png\|jpg>` + actionable entry in `final/TODO_USER_ASSETS.md` |
| **`AI_GENERATE`** | Conceptual metaphors, abstract tension, editorial illustrations, future scenarios, atmospheric hero imagery requiring cohesive deck-wide art direction. | **NEVER** use for charts, bar graphs, UI mockups, architecture boxes, or anything requiring readable text/numbers. | `assets/slide-XX-gen.png` (or `assets/slide-XX-prompt.txt` in `--dry-run`) |
| **`NONE`** | Intentional typography-only breather slides, single-number impact slides, or section dividers where an image would add noise. | Slides with dense logic that need a visual anchor to reduce cognitive load. | None |

### Fast Routing Heuristic

1. Does it show **data, hierarchy, or process flow**? -> **`DATA_DIAGRAM`**
2. Must it depict a **real-world public person, place, or object**? -> **`WEB_SEARCH`**
3. Does it require **private/internal/proprietary reality**? -> **`USER_REQUEST`**
4. Is it a **conceptual metaphor or editorial illustration**? -> **`AI_GENERATE`**
5. Is clean typography stronger alone? -> **`NONE`**

---

## 2. Visual Style Lock (`assets/art-direction.md`)

Before running `scripts/generate-ai-image.ts` on any slide during `FINALIZE`, you **must** lock `workspace/<slug>/assets/art-direction.md` using `templates/art-direction.template.md`. The CLI script fails fast if this file is missing.

All 5 parameters must be concrete and unambiguous:

1. **Art Medium / Style** — One consistent rendering medium across the whole deck (e.g., *editorial flat risograph illustration*, *minimalist architectural 3D clay render*, *documentary warm-tone photography*). Never mix cartoon, photoreal, and 3D neon styles in the same deck.
2. **Color Palette (Hex Codes)** — Exact primary, secondary, neutral canvas, and accent Hex codes (3–5 colors max) so slides look designed as one system.
3. **Lighting & Mood** — Consistent light direction, contrast level, and emotional register (e.g., *soft diffused morning daylight, calm analytical confidence*).
4. **Composition & Negative Space** — Explicit framing guidance leaving clean negative space for slide typography (e.g., *subject anchored on right third, clean uncluttered left third for headline placement, 16:9 widescreen framing*).
5. **Mandatory Negative Constraints** — Always enforced by `generate-ai-image.ts`:
   `Strict rules: no text, no letters, no numbers, no UI labels, no watermark, clean presentation-ready composition.`

---

## 3. Web Image Quality Gate & Automatic Fallback Policy

Every `WEB_SEARCH` asset passes through `scripts/fetch-web-image.ts`:

- **Resolution Gate:** Minimum `1000x560px` (prefer `>= 1200px` wide for crisp 16:9 projection). Lower-resolution images are rejected automatically.
- **Watermark Domain Blocklist:** Any URL from these domains (or any of their subdomains, e.g., `media.gettyimages.com`) is rejected immediately:
  - `shutterstock.com`
  - `gettyimages.com`
  - `istockphoto.com`
  - `alamy.com`
  - `123rf.com`
  - `dreamstime.com`
  - `depositphotos.com`
  - `vecteezy.com`
- **Content-Type & Integrity Check:** Non-image HTTP responses, HTTP errors (4xx/5xx), timeouts, or unreadable image payloads are rejected.
- **Multi-Candidate Search:** When using `--search-provider <unsplash|pexels|serper|tavily>`, the script tests up to the top 5 candidate URLs sequentially and accepts the first clean high-resolution match.
- **Automatic Fallback:** If direct fetch or all 5 search candidates fail, the script automatically mutates the manifest entry to:
  - `route: "USER_REQUEST"`
  - `status: "NEEDS_USER_ACTION"`
  - `fallbackReason: "<exact failure cause>"`
  It then flows directly into `final/TODO_USER_ASSETS.md` during `build-bundle.ts`.
- **Attribution Logging:** Every passing web image appends a credit record to `assets/credits.md`.

---

## 4. Phase Discipline for Visuals

- **During `ITERATE`:**
  - Surface visual ideas proactively in the **Visual Radar** block and track them in `drafts/visual-tracker.md`.
  - Accept user-supplied assets mid-loop, evaluate whether they reinforce the slide's message, store/link them under `assets/slide-XX-user.<ext>`, and mark them `READY`.
  - **Never** run batch AI image generation during `ITERATE` (generate at most 1 style sample if the user explicitly asks to preview an aesthetic).
- **During `FINALIZE`:**
  - Validate the deck first (`validate-deck.ts`).
  - Lock `assets/art-direction.md`.
  - Execute `generate-ai-image.ts` and `fetch-web-image.ts`, then finalize diagrams and `TODO_USER_ASSETS.md` with `build-bundle.ts`.
