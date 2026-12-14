# Strategy & Narrative Outline — Fixing Retrieval Precision Before Scaling Frontier LLMs

- **Audience:** VP of Engineering and Product Platform Leads
- **Objective:** Approve a 6-week retrieval evaluation sprint before expanding model inference budget
- **Key Message:** Fixing retrieval precision doubles answer accuracy at one-third the cost of upgrading to frontier LLMs
- **Narrative Arc:** Hook -> Context -> Conflict -> Insight -> Resolution -> Takeaway
- **MECE Axis:** RAG Failure Modes by Pipeline Stage (Ingestion, Retrieval, Grounding, Evaluation)

## Headline-Only Read Test

1. Spending 3x more on frontier models cannot fix answers grounded in broken retrieval chunks
2. Decoupling semantic chunking from hybrid reranking removes the dominant retrieval bottleneck
3. On-premise GPU expansion stalls unless corpus indexing eliminates duplicate policy versions
4. Staging telemetry exposes a 900ms tail spike concentrated in unindexed metadata filters
5. Approving a 6-week retrieval sprint doubles answer precision while cutting token spend by 40%
