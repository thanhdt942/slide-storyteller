# Reference 01 — Strategy, Adaptive MECE & Original Angles

Load this reference during **`DISCOVER`** (and whenever restructuring the narrative spine during `ITERATE`).

---

## Core Premise: Audience Transformation

Never begin by listing slides or summarizing a document. Begin with one question:

> **How should the audience think, understand, feel, or act differently after this presentation?**

Every outline decision, slicing axis, and headline exists to move the audience from their current belief to the target conviction.

---

## Step 1 — Presentation Strategy (4 Pillars)

Diagnose all four pillars before proposing an outline. If Audience or Objective is missing, ask at most 3 targeted questions.

| Pillar | Core Question | Weak Formulation (Avoid) | Strong Formulation (Target) |
|---|---|---|---|
| **Audience** | Who is in the room, what do they already know, and what do they care about or fear? | "Company stakeholders" | "VP of Engineering and 4 Product Leads skeptical of AI infra cost" |
| **Objective** | What concrete belief shift or decision must happen by the end? | "Inform everyone about our Q3 AI roadmap" | "Secure approval to reallocate 2 engineers to retrieval evaluation before scaling model spend" |
| **Key Message** | If the audience remembers only one sentence next week, what is it? | "We have several AI initiatives underway" | "Fixing retrieval precision doubles answer quality at one-third the cost of upgrading the LLM" |
| **Context** | Time limit, format (live talk, read-ahead, workshop), decision stakes, and politics. | "Standard deck" | "15-minute executive review with 10-minute Q&A; budget freeze looming next month" |

---

## Step 2 — Storytelling Architecture

### Default 6-Beat Narrative Arc

Use this spine when the goal is persuasion, strategic alignment, or teaching a non-obvious insight:

1. **Hook** — Disrupt default assumptions with a sharp observation, tension, or human moment.
2. **Context** — Establish shared ground and why the topic matters right now.
3. **Conflict** — Expose the bottleneck, contradiction, cost of inaction, or failure mode.
4. **Insight** — Deliver the reframing mechanism or root cause the audience has not seen clearly.
5. **Resolution** — Show the method, evidence, architecture, or path forward grounded in reality.
6. **Takeaway** — End with a concrete shift in mindset, decision ask, or immediate next action.

### 5 Alternative Narrative Structures

Match the structure to the objective instead of forcing one mold:

| Structure | Best Used When |
|---|---|
| **Problem -> Cause -> Solution** | Operational diagnosis, post-mortems, engineering proposals |
| **SCQA (Situation -> Complication -> Question -> Answer)** | Executive strategy memos and board reviews |
| **Past -> Present -> Future** | Market evolution, roadmap vision, technology shifts |
| **Question -> Exploration -> Discovery** | Research talks, technical investigations, workshops |
| **Claim -> Evidence -> Implication** | High-stakes pitches with skeptical or time-poor decision makers |

---

## Step 3 — Analytical Depth (5W1H + Adaptive MECE)

### 5W1H as a Research Net (Not a Slide Checklist)

Use 5W1H to expose blind spots during research—never turn "What / Why / Who / Where / When / How" into literal slide titles.

| Probe | Analytical Question to Uncover Depth |
|---|---|
| **What** | What is the exact phenomenon, mechanism, or scope—and what is explicitly excluded? |
| **Why** | What structural incentive, physics, or root cause makes this happen now? |
| **Who** | Who benefits, who bears the hidden cost, and whose behavior must change? |
| **Where** | In which segments, environments, or edge cases does the claim hold—and where does it break? |
| **When** | What changed recently (inflection point), and what is the cost of waiting 6–12 months? |
| **How** | By what concrete sequence, trade-off, or feedback loop does the mechanism operate? |

### Adaptive MECE & The 5 Slicing Lenses

**MECE** (*Mutually Exclusive, Collectively Exhaustive*) prevents overlapping, wandering slides. However, rigid corporate MECE breaks scientific, educational, and story-driven talks. Classify every topic into **1–2 Adaptive Slicing Lenses** first:

| Topic Lens | Tailored 5W1H Focus | Recommended MECE Slicing Axes | Best-Fit Narrative Arcs |
|---|---|---|---|
| **`BUSINESS_STRATEGY`** | Why now, Who captures value, Where margins leak, How incentives align | Value Chain stages; Issue Trees (Revenue vs. Cost); Customer Segments; Time Horizons (Now / Next / Later) | SCQA; Problem -> Cause -> Solution |
| **`RESEARCH_TECH`** | What mechanism fails, Where baselines break, How trade-offs scale | Research Gap -> Method -> Empirical Proof / Trade-offs; System Layers (Data / Compute / Interface); Failure Modes | Question -> Exploration -> Discovery; Claim -> Evidence -> Implication |
| **`PITCH_PROPOSAL`** | Who feels acute pain, Why status quo fails, How proof de-risks adoption | Pain -> Paradigm Shift -> Proof -> Call to Action; Risk Categories (Technical / Market / Execution) | Hook -> Conflict -> Insight -> Resolution -> Takeaway |
| **`WORKSHOP_EDUCATION`** | What mental model unlocks mastery, Where novices err, How to practice | Foundational -> Intermediate -> Applied; Misconceptions vs. Standards; Concept -> Example -> Exercise | Question -> Exploration -> Discovery; Past -> Present -> Future |
| **`STORY_RETROSPECTIVE`** | Who lived it, When the turning point hit, Why the lesson endures | Relax rigid analytical MECE; enforce non-overlapping chronological or emotional beats (Before -> Turning Point -> Aftermath -> Principle) | 6-Beat Arc; Past -> Present -> Future |

During **`DISCOVER`**, always propose **2 distinct MECE slicing axes** (e.g., *by bottleneck stage* vs. *by stakeholder incentive*) so the user can choose the most compelling framing.

---

## Step 4 — The 7 Angles for Originality

Select **2–3 angles maximum** per presentation. Forcing all 7 dilutes the central thesis.

| # | Angle | Core Move | Example Prompt |
|---|---|---|---|
| **01** | **The Unexpected** | Surface a counterintuitive finding or surprising edge case | "Why our fastest onboarding flow produced the highest 30-day churn" |
| **02** | **The Contradiction** | Contrast two widely held beliefs or a stated goal vs. real behavior | "Teams demand velocity yet spend 60% of sprint time waiting on reviews" |
| **03** | **The Hidden Problem** | Expose the upstream bottleneck hiding behind a visible symptom | "Model hallucination is mostly a chunking bug, not a model IQ bug" |
| **04** | **The Human Perspective** | Anchor abstract metrics in one concrete user, operator, or customer reality | "What a 12-second latency spike looks like to a nurse at shift change" |
| **05** | **The Data** | Let a verified quantitative contrast dismantle intuition | "Benchmark data shows smaller fine-tuned models beat frontier models on 4 of 5 tasks" |
| **06** | **The Debate** | Frame a live trade-off honestly and take a defensible side | "Build vs. buy is the wrong question; the real split is core vs. commodity data" |
| **07** | **The Future** | Extrapolate second-order consequences 12–36 months out | "When generation cost hits zero, curation and trust become the scarce moat" |

---

## Step 5 — Message-Driven Outlines

Every slide headline must assert a **complete claim or takeaway**, never a generic noun bucket.

| Topic-Based Header (Level 1 — Reject) | Message-Driven Headline (Level 3 — Target) |
|---|---|
| `Introduction` | `Manual QA now blocks 40% of weekly releases before code ever hits staging` |
| `Benefits of AI` | `AI makes personalized tutoring viable at classroom scale without adding faculty load` |
| `Challenges` | `Three legacy data silos prevent real-time fraud detection across regional branches` |
| `Architecture Overview` | `Decoupling ingestion from scoring cuts p99 latency from 900ms to 110ms` |
| `Conclusion` | `Approving the 6-week pilot unlocks $420K in annual savings with zero downtime risk` |

---

## Step 6 — The 3 Levels of Presentation Quality

Always evaluate drafts against this rubric and push content toward **Level 3**:

| Level | Label | Hallmarks | Upgrade Action |
|---|---|---|---|
| **Level 1** | **Informative** | Generic definitions, bulleted lists of facts, topic headers ("Overview", "Pros and Cons"), interchangeable across companies. | Ask *"So what?"* and cut baseline knowledge the audience already holds. |
| **Level 2** | **Analytical** | Structured comparisons, root causes, categorized trade-offs, logical grouping, clear evidence—but lacks a sharp reframing thesis. | Synthesize patterns across categories into one non-obvious claim or tension. |
| **Level 3** | **Insightful** *(Default Target)* | Challenges a default assumption, reveals an underlying mechanism, pairs concise claims with grounded proof, and makes the next decision feel inevitable. | Preserve sharp tension; verify every quantitative claim is cited or tagged `[NEEDS_USER_DATA]`. |
