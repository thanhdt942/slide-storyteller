# Reference 03 — Quality Checklist & Anti-AI-Slop Standards

Load this reference before entering **`FINALIZE`** and whenever critiquing drafts during **`ITERATE`**.

---

## 1. The 5 QC Criteria

Evaluate every draft and revision against all five criteria:

| Criterion | Question to Ask | Failure Signal | Fix |
|---|---|---|---|
| **Relevance** | Does every slide directly serve the stated Audience and Objective? | Tangential background history, generic industry stats the audience already knows. | Cut the slide or compress it into 1 line of context in `speakerNotes`. |
| **Depth** | Does the slide explain *why* or *how* (Level 2–3), not merely *what* (Level 1)? | Surface-level lists, textbook definitions, obvious platitudes. | Add root cause, mechanism, trade-off, or concrete contrast. |
| **Logic** | Does each slide flow inevitably from the previous one without gaps or overlap? | Non-MECE buckets, sudden leaps from problem to solution, contradictory claims. | Re-slice along one clean MECE axis and sharpen transition notes. |
| **Engagement** | Does the deck vary visual/structural rhythm and maintain narrative tension? | Identical 3-bullet templates across 4+ consecutive slides; flat monotone delivery. | Alternate visual anchors, data diagrams, single-claim breather slides, and human examples. |
| **Takeaway** | Is the audience's required belief shift or action unmistakable? | Vague closing ("Thank you / Questions?"), missing decision ask or next step. | Close with a sharp decision/action headline tied back to the opening conflict. |

---

## 2. The Headline-Only Read Test

Before approving any outline or final deck, extract **only the slide headlines from Slide 1 to Slide N** and read them in order without body bullets or speaker notes:

1. **Coherent Story:** Do the headlines alone tell a complete, persuasive argument from Hook to Takeaway?
2. **Zero Bucket Labels:** If any headline reads like a table-of-contents label (*"Background"*, *"Benefits"*, *"Architecture"*), rewrite it as a full claim.
3. **Causal Chain:** Can you mentally insert *"therefore"*, *"however"*, or *"specifically"* between adjacent headlines? If the connector feels like *"and also..."*, tighten the narrative logic.

`scripts/validate-deck.ts` prints `headlineStory` automatically so you can inspect the full headline spine in one glance.

---

## 3. Banned AI-Slop Patterns

Reject and rewrite any slide exhibiting these failure patterns:

1. **Generic Noun-Only Headers:**
   - English: `Introduction`, `Overview`, `Agenda`, `Background`, `Applications`, `Benefits`, `Challenges`, `Pros and Cons`, `Solution`, `Solutions`, `Conclusion`, `Summary`, `References`, `Thank You`, `Q&A`.
   - Vietnamese: `Giới thiệu`, `Tổng quan`, `Mở đầu`, `Nội dung`, `Ứng dụng`, `Ưu điểm`, `Nhược điểm`, `Thách thức`, `Giải pháp`, `Kết luận`, `Tài liệu tham khảo`, `Cảm ơn`.
   - Any ultra-short (< 3 words) topic stub lacking a claim.
2. **Mechanical 3-Bullet Repetition:** Four or more consecutive slides using identical 3-bullet layouts. Vary pacing with diagrams, full-bleed visuals, 2-column contrasts, or single-stat callouts.
3. **Walls of Text on Slide:** Exceeding **50 words** of `onSlideCopy` (hard warning above **60 words**). Keep slides scannable; move nuance, anecdotes, and caveats into `speakerNotes`.
4. **Fabricated or Uncited Evidence:** Inventing percentages, dollar impacts, customer names, or research citations. Every factual claim must carry a `factTags` entry (`VERIFIED`, `HYPOTHESIS`, `OPINION`, or `NEEDS_USER_DATA`).
5. **Orphaned Visual References:** Slides pointing to a `visualRefId` absent from `04-asset-manifest.json`, or `READY` manifest entries missing physical files on disk.

---

## 4. Deterministic Validation Gate (`scripts/validate-deck.ts`)

Run `npx tsx scripts/validate-deck.ts workspace/<slug>` before locking art direction or generating assets:

| Rule Code | Severity | Meaning | Required Action |
|---|---|---|---|
| `MISSING_DECK` / `SCHEMA_INVALID` | `ERROR` | Missing or malformed `03-deck-structured.json` / `04-asset-manifest.json`. | Fix JSON schema violations immediately. |
| `GENERIC_HEADLINE` | `ERROR` | Headline matches banned EN/VI generic patterns or has fewer than 3 words. | Rewrite as a message-driven claim. |
| `BROKEN_ASSET_REF` | `ERROR` | `slide.visualRefId` does not exist in `04-asset-manifest.json`. | Add the asset entry or set `visualRefId: null`. |
| `SLIDE_OVERLOADED` | `WARN` | `onSlideCopy` exceeds 60 words. | Trim on-slide bullets to 30–50 words; move detail to `speakerNotes`. |
| `REPETITIVE_THREE_PART` | `WARN` | 4+ consecutive slides have exactly 3 bullets. | Vary slide structure and visual rhythm. |
| `UNRESOLVED_DATA` | `WARN` | One or more claims are still tagged `NEEDS_USER_DATA`. | Confirm with the user whether to fill real data or keep flagged intentionally. |

All `ERROR` findings **must** be resolved (`passed: true`) before running asset scripts or `build-bundle.ts`.
