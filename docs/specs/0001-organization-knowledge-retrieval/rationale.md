# Rationale: Organization knowledge retrieval with citations

## Context

Omshukla already stores every workspace as a paired doc and canvas. The workspace agent sees only the current workspace's live doc and canvas, so it cannot answer a question that spans projects. The product has Clerk organizations with many workspaces, a Postgres database with readable doc JSON and canvas snapshots, and a Vercel deployment that cannot host a long running indexing worker. The feature needs cross workspace answers, exact citations, organization isolation, and a cost guard. The existing `/api/agent` route and its client side tool execution must remain unchanged.

The scope first chose to reuse the existing Postgres for vector storage. During the design conversation the engineer chose Qdrant instead. That is a deliberate tradeoff: it adds an external service and a second data store, but gives a dedicated vector index and a clearer portfolio demonstration. This spec keeps Postgres as the source of truth so the decision stays reversible.

> Premise note: Qdrant adds a service, an API key, and a second failure domain. If operational simplicity becomes more important than the dedicated vector index, pgvector in the existing Postgres is the fallback. In that case the data model drops `qdrantPointId`, restores a vector column, and uses the same chunking, prompt, citation, and UI design. Proceed with Qdrant only if the free tier and the extra setup are acceptable.

## Options considered

### Option 1: pgvector in the existing Postgres

Store chunk vectors in a Postgres vector column and query them with SQL. Keep one database and one access control path.

**Pros**:
- No new service, key, or failure domain.
- Vectors, chunk text, and access filters live in the same database.
- Free and simple to operate.
- The existing Prisma and Postgres setup is already familiar.

**Cons**:
- Less distinctive for a portfolio that wants to show a dedicated vector store.
- Vector search shares the primary database and its connection limits.
- The extension must be enabled and the index tuned.
- The design conversation explicitly moved away from this option.

### Option 2: Qdrant Cloud with Postgres as the source of truth

Store chunk text, citations, and query logs in Postgres. Store vectors and a small payload in Qdrant. Query Qdrant for dense candidates, then hydrate from Postgres.

**Pros**:
- Dedicated vector index with strong payload filtering by workspace.
- Qdrant Cloud has a free tier that fits a personal project.
- Postgres remains the source of truth, so Qdrant can be rebuilt and access checks stay in one place.
- The vector store is visible in the architecture and in the portfolio story.

**Cons**:
- New service, API key, setup, and failure domain.
- Free tier limits and possible card requirements need verification.
- Qdrant downtime must fail closed, so search is unavailable during an outage.
- Two stores need a clear reindex and cleanup process.

### Option 3: Qdrant as the source of truth

Store chunk text and vectors in Qdrant payloads. Keep only source state in Postgres.

**Pros**:
- Fewer Postgres reads.
- One write path for chunk content and vectors.

**Cons**:
- Qdrant becomes a content store and a single point of failure for citations.
- Keyword search, audit, and access checks would depend on Qdrant.
- Rebuilding from Postgres is no longer possible.
- A Qdrant outage would lose access to the indexed content, not just search.

### Option 4: Managed RAG service

Send documents and queries to a hosted retrieval service.

**Pros**:
- Fastest path to indexing and ranking.
- Managed operations and scaling.

**Cons**:
- Vendor lock in and another paid dependency.
- Less control over citations, filtering, and access checks.
- The retrieval logic is hidden, which weakens the engineering story.
- The existing data would still need to be exported and kept in sync.

### Answer model options

The quality test ran against the live route. It called the same model, prompt, and retrieved sources 12 times across four question phrasings. Eleven calls finished normally; one ended after 12 output tokens with `finishReason: other`, no safety rating, no prompt feedback, and no provider finish message. The same prompt normally succeeds on retry. One live answer also took 68 seconds against the route's 60 second budget.

**Keep `gemini-3.5-flash-lite` with one retry on an `other` finish (chosen)**

Buffer the model's answer, retry once when the finish is `other`, discard the partial, and show an interrupted notice if the retry also ends `other`.

**Pros**:
- No new provider, key, or model contract.
- Recovers the observed failure without a stronger model.
- Keeps the cheap, fast model for the normal case.

**Cons**:
- The retry costs a second model call and delays the answer on the roughly 1 in 12 failures.
- It does not fix the tail latency, so the route budget still has to rise.
- The buffered answer no longer appears token by token.

**Switch to the non lite Gemini Flash**

Use the same provider with the larger Flash model.

**Pros**:
- Likely fewer early finishes and better answer quality.
- No new provider or key.

**Cons**:
- Higher cost and likely more latency on every ask.
- Unmeasured for this grounded prompt, so the improvement is a guess.

**Switch to DeepSeek Flash 4.1**

Use the OpenAI compatible provider named as the runner up.

**Pros**:
- The strongest answer quality candidate in the original decision record.
- Decouples answer quality from the Gemini provider.

**Cons**:
- A second provider, key, and SDK for a task the current model mostly handles.
- Unmeasured quality and latency for this prompt.

## Rationale

Qdrant with Postgres as the source of truth is the chosen middle path. It gives the feature a dedicated vector index and payload filtering without making Qdrant the system of record. Postgres still owns chunk text, citations, and access checks, so a Qdrant outage fails closed instead of losing content, and the collection can be rebuilt from Postgres. This matches the engineer's Qdrant preference while keeping the security boundary in the existing database.

The retrieval design uses Gemini Embedding 2 at 1536 dimensions because the Google provider is already installed and the same API key powers the agent. The document and query task types are set separately, which improves retrieval quality without adding a provider. Hybrid retrieval combines Qdrant dense results with a Postgres keyword search, because exact table names, column names, and project terms matter in this product. Reciprocal rank fusion merges the two lists, and a per workspace cap stops one large workspace from dominating the answer.

Lazy reindexing before each ask avoids a background worker on Vercel. The first ask after an edit is slower, but the freshness requirement is met without a queue or cron. The new `/api/ask` route keeps the existing workspace agent untouched; the two paths have different auth, scope, and tool behavior, so separating them is safer than overloading `/api/agent`.

The same Gemini flash lite model writes the answer because the task is grounded synthesis. The quality test showed it ends roughly 1 in 12 answers early with `finishReason: other` and no safety signal, while the same prompt succeeds on retry. The route therefore retries once and discards the partial, which recovers the failure without a new provider. The 120 second budget covers the observed 68 second tail and the retry's second call. A stronger model (the non lite Gemini Flash, or DeepSeek Flash 4.1 through an OpenAI compatible provider) stays the fallback if the retry rate or the tail still breaches the budget; it adds cost or a second provider for a task the current model mostly handles.

**Source preview (2026-11-26).** The first panel showed the first 200 characters of each chunk. It met the contract but was hard to read: the collapsed text mixed labels, pipes, and table rows into one block. The panel now parses the same chunk content into a small column table for doc and canvas tables, the two ends and label for an arrow, a heading plus excerpt for another doc block, and the description plus headings for a workspace summary. The 200 character `snippet` stays in the payload and the API contract; the preview is an additive display field built from the same content. The panel also marks a source as cited or not cited from the answer's validated markers, so a reader can tell which retrieved sources the answer actually used. This is a display refinement, not a retrieval or model change.
