# Working Draft — Fixing Retrieval Precision Before Scaling Frontier LLMs

- **Project Slug:** `demo-smoke-test`
- **Target Deck Language:** `en`
- **Created:** `2026-12-14`
- **Current Phase:** `FINALIZE`

---

## 1. Presentation Strategy

| Pillar | Definition |
|---|---|
| **Audience** | VP of Engineering and Product Platform Leads |
| **Objective** | Approve a 6-week retrieval evaluation sprint before expanding model inference budget |
| **Key Message** | Fixing retrieval precision doubles answer accuracy at one-third the cost of upgrading to frontier LLMs |
| **Context** | 15-minute Q4 architecture budget review |

- **Topic Lens(es):** `BUSINESS_STRATEGY`, `RESEARCH_TECH`
- **Chosen MECE Axis:** RAG Failure Modes by Pipeline Stage (Ingestion, Retrieval, Grounding, Evaluation)
- **Selected Angles (2–3 max):** `03 The Hidden Problem`, `05 The Data`, `06 The Debate`
- **Narrative Arc:** `Hook -> Context -> Conflict -> Insight -> Resolution -> Takeaway`

---

## 2. Headline Spine (Headline-Only Read Test)

1. Spending 3x more on frontier models cannot fix answers grounded in broken retrieval chunks
2. Decoupling semantic chunking from hybrid reranking removes the dominant retrieval bottleneck
3. On-premise GPU expansion stalls unless corpus indexing eliminates duplicate policy versions
4. Staging telemetry exposes a 900ms tail spike concentrated in unindexed metadata filters
5. Approving a 6-week retrieval sprint doubles answer precision while cutting token spend by 40%

---

## 3. Finalization Note

Draft locked after 3 iterations and exported to `final/01-strategy-and-outline.md`, `final/02-slide-deck-content.md`, `final/03-deck-structured.json`, and `final/04-asset-manifest.json`.
