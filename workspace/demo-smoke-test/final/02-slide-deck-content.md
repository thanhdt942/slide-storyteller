# Slide Deck Content — Fixing Retrieval Precision Before Scaling Frontier LLMs

## Slide 01 — PART 1: HOOK
**Headline:** Spending 3x more on frontier models cannot fix answers grounded in broken retrieval chunks
- **On-Slide Copy:**
  - Frontier model upgrades lifted accuracy by only 4 points on internal evals.
  - 71% of failed answers traced back to missing or truncated source passages.
- **Visual:** `assets/slide-01-prompt.txt` (`slide-01-hero`, dry-run prompt ready; target `assets/slide-01-gen.png`)
- **Speaker Notes:** Open by contrasting the proposed model-tier upgrade against our internal failure audit. Even the strongest reasoning model cannot synthesize facts that never entered its context window.

## Slide 02 — PART 2: INSIGHT
**Headline:** Decoupling semantic chunking from hybrid reranking removes the dominant retrieval bottleneck
- **On-Slide Copy:**
  - Structure-aware chunking preserves table headers alongside numeric rows.
  - BM25 plus dense hybrid scoring lifts top-3 recall before LLM synthesis.
  - Cross-encoder reranking prunes noisy context and trims prompt tokens.
- **Visual:** `assets/slide-02-diagram.mmd` (`slide-02-pipeline`, Mermaid source ready for SVG render)
- **Speaker Notes:** Walk left to right through the decoupled ingestion and query stages. Highlight that reranking runs in under 45ms on existing CPU nodes.

## Slide 03 — PART 3: CONFLICT
**Headline:** On-premise GPU expansion stalls unless corpus indexing eliminates duplicate policy versions
- **On-Slide Copy:**
  - Legacy regional mirrors inject conflicting policy drafts into top-k results.
  - Deduplicating canonical versions resolves 34% of contradictory citations.
- **Visual:** `assets/slide-03-user.png` (`slide-03-datacenter`, downgraded from `WEB_SEARCH` — see `TODO_USER_ASSETS.md`)
- **Speaker Notes:** Connect physical infrastructure spending directly to corpus hygiene. Adding GPUs accelerates retrieval of stale documents unless version governance runs first.

## Slide 04 — PART 4: EVIDENCE
**Headline:** Staging telemetry exposes a 900ms tail spike concentrated in unindexed metadata filters
- **On-Slide Copy:**
  - p99 latency jumps from 140ms to 900ms when tenant ACL filters scan full shards.
- **Visual:** `assets/slide-04-user.png` (`slide-04-dashboard`, pending user drop-in — see `TODO_USER_ASSETS.md`)
- **Speaker Notes:** Point to the staging latency breakdown captured during Tuesday's load test. Pre-filtering tenant partitions eliminates the tail spike completely.

## Slide 05 — PART 5: TAKEAWAY
**Headline:** Approving a 6-week retrieval sprint doubles answer precision while cutting token spend by 40%
- **On-Slide Copy:**
  - Reallocate two platform engineers for six weeks starting Monday.
  - Gate any frontier model upgrade behind 85% top-3 retrieval precision.
- **Visual:** `assets/slide-05-user.png` (`slide-05-workshop`, `READY`)
- **Speaker Notes:** Close with the concrete staffing and gating decision. Show the team sprint roadmap photographed during last week's architecture workshop.
