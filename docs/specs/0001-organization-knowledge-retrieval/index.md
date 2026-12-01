# 0001. Organization knowledge retrieval with citations

**Date**: 2026-11-23, answer model revised 2026-11-25, source preview added 2026-11-26
**Status**: Accepted

## Summary

Omshukla can answer questions across every workspace in the active organization and cite the exact doc block or canvas shape it used. The feature adds a knowledge index in Qdrant, keeps chunk text and citations in Postgres, and adds a new ask path beside the existing workspace agent. It is read only, organization scoped, and fails closed rather than answering without sources. The answer model retries once when the provider ends an answer early, and the route allows 120 seconds.

## Requirements

**User stories**:
- As an organization member, I want to ask one question across every workspace in my active organization, so that I can find decisions and diagrams without opening each workspace.
- As a solo user, I want the same ask across my personal workspaces, so that the feature still works without an organization.
- As a workspace collaborator, I want each citation to open the exact doc block or canvas shape, so that I can verify the answer in context.

**Acceptance criteria**:
- **AC-1**: A signed in user can submit a one shot question from the dashboard Ask mode and receive a grounded answer with a sources panel. The answer is buffered before it is written, so a partial model answer can be discarded and retried, and the UI shows its streaming state while that happens. Ask mode does not create a workspace.
- **AC-2**: The workspace agent panel has a This workspace and Whole organization toggle. Each mode keeps its own messages, and the organization mode uses `/api/ask` with citations while the workspace mode keeps the existing `/api/agent` tools. Organization mode messages live in client memory for the session and are not persisted.
- **AC-3**: The ask searches the active organization's workspaces, or the user's personal workspaces when no organization is active. An optional workspace filter can narrow the scope, and every requested workspace id is checked against the user's accessible scope before retrieval. Any id outside the resolved active scope returns 404, including an accessible workspace in another organization.
- **AC-4**: The index covers doc blocks, canvas shapes, and one workspace summary per workspace. Doc chunks carry the heading path and block type. Canvas chunks carry the shape type, label, table name and columns, and relationships. The workspace summary is computed deterministically from the name, optional description, doc headings, table names, and shape counts, with no model call. Chunk content is capped at 8k tokens (estimated at about 4 characters per token), and oversized blocks split with a 700 character overlap.
- **AC-5**: Before each ask, stale sources in the selected scope are reindexed. An existing workspace with no index is searchable on its first ask, and a doc or canvas edit is searchable on the next ask without a manual reindex. A source whose content hash is unchanged is skipped. A one time backfill script indexes every workspace in a given scope, so the per ask limit does not leave older workspaces unsearchable.
- **AC-6**: Answers use only retrieved workspace sources. When no relevant source is found, the answer says it could not find the answer, lists the workspaces searched, and does not answer from general knowledge.
- **AC-7**: Retrieval combines a dense vector search in Qdrant with a Postgres keyword search, fetches the top 40 dense and top 40 keyword candidates, merges them with reciprocal rank fusion at k 60, and returns at most 8 chunks with at most 3 per workspace. The starting dense similarity threshold is 0.35 and is tunable.
- **AC-8**: The answer uses inline source numbers and a sources panel. Each source shows the workspace name, source type, a snippet capped at 200 characters (the first 200 characters after whitespace collapse), a structured preview of the same chunk content (a column, type, and key table for doc and canvas table sources; the two ends and label for a canvas arrow; the heading path, block type, and excerpt for a doc block; the description, doc headings, and canvas tables for a workspace summary), and a link to the exact doc block or canvas shape. The panel marks each source as cited or not cited from the answer's validated citation numbers. Source links open in a new tab.
- **AC-9**: Citation numbers are validated on the server against the retrieved source list before the stream is finalized. Unknown numbers are removed from the rendered answer, and the UI shows a warning when an answer has no valid citation.
- **AC-10**: A user is limited to 50 accepted asks per UTC day. The cap is checked before the model call, the query row is created only after retrieval succeeds, and the 51st ask returns a clear message with the next UTC reset time.
- **AC-11**: If Qdrant is unavailable or any Qdrant client error occurs, the ask returns 503 and does not answer without sources. If one workspace fails to index, the ask answers from the healthy sources and warns which workspaces could not be indexed. A query embedding failure returns 503. A document embedding failure marks the source `FAILED` and takes the healthy source path. An ask indexes at most 20 workspaces within a 10 second budget and warns about sources skipped by the limit. When the scope has more than 20 workspaces, the ask uses the 20 most recently updated workspaces. A source is marked `READY` and its new hash is written only after every chunk is upserted; a source cut off by the budget stays `PENDING`. A source is claimed with a conditional update to `INDEXING` only when it is not already `INDEXING`, or when the existing claim is older than 2 minutes; a failed claim skips it with a warning.
- **AC-12**: The organization ask is read only. It never writes to a doc or canvas and never edits a workspace other than the one the user has open.
- **AC-13**: Retrieved text is treated as untrusted data. The answer prompt instructs the model not to follow instructions found inside sources, and the route exposes no write tools.
- **AC-14**: Query rows keep the user, owner, question, scope workspace ids, retrieved chunk ids, the final finish reason, whether the answer was retried, whether it was interrupted, latency (the total across attempts), and timestamp for 30 days, then are deleted by an opportunistic cleanup in `/api/ask` at most once per hour per instance, with a daily Vercel Cron as the fallback if the table grows. The Qdrant payload contains ids and filter fields only, never full chunk text.
- **AC-15**: The Qdrant collection uses 1536 dimensions, cosine distance, payload indexes on `workspaceId` and `chunkType`, and the `gemini-embedding-2` model with retrieval document and retrieval query task types. Postgres remains the source of truth for chunk text, citations, and access checks.
- **AC-16**: The existing `/api/agent` workspace chat route and its client side tool execution behavior are unchanged.
- **AC-17**: The workspace page reads the `block` and `shape` search params, opens the requested view, scrolls to and highlights the doc block, zooms to and selects the canvas shape, and shows a fallback when the source no longer exists.
- **AC-18**: The answer only ends from a terminal model finish, and the route sets `maxOutputTokens` explicitly. Only a provider finish of `other` is retried: the route discards that attempt's text and retries once with the same prompt and the same retrieved chunks. `stop`, `length`, and `content-filter` pass through as terminal. If the retry also ends `other`, the route discards the retry's text too and writes only the fixed interrupted notice, sets the citation warning, and emits the sources and searched workspaces normally. Each model attempt is aborted after 55 seconds, and the retry is skipped once 60 seconds have elapsed, so the route stays inside its 120 second `maxDuration`.

## Decision

**Chosen option**: Option 2: Qdrant vector index with Postgres as the source of truth.

Omshukla will store chunk text, citations, and query logs in Postgres, store chunk vectors in a Qdrant collection, embed with `gemini-embedding-2` at 1536 dimensions, and serve the organization ask from a new `/api/ask` route that lazily reindexes stale sources before hybrid retrieval. The grounded answer uses `gemini-3.5-flash-lite` with one buffered retry when the provider reports `finishReason: other`, because a quality test found the model ends roughly 1 in 12 answers early with no safety or provider signal and the same prompt normally succeeds on retry. The route discards the partial answer, retries once, then shows an interrupted notice if the retry also ends `other`. The route allows 120 seconds, covering the observed 68 second tail and the retry's second call. A stronger model (the non lite Gemini Flash, or DeepSeek Flash 4.1 through an OpenAI compatible provider) is the fallback if the retry rate or the tail latency still breaches the budget.

## Rationale

Reasoning, the storage and answer model decisions, and the source preview rationale: see [rationale.md](./rationale.md).

## Feature design

**Data model sketch**:

`KnowledgeSource` (one row per doc, canvas, and workspace summary)

| Field | Type | Rule |
|---|---|---|
| `id` | String | primary key |
| `workspaceId` | String | foreign key to `Workspace.id`, cascade delete |
| `sourceType` | enum | `DOC`, `CANVAS`, `WORKSPACE` |
| `contentHash` | String | hash of the source content |
| `status` | enum | `PENDING`, `INDEXING`, `READY`, `FAILED` |
| `lastIndexedAt` | DateTime | nullable |
| `chunkCount` | Int | default 0 |
| `lastError` | String | nullable |
| `createdAt`, `updatedAt` | DateTime | timestamps |

Unique: `(workspaceId, sourceType)`.

`KnowledgeChunk` (one row per doc block, canvas shape, or workspace summary)

| Field | Type | Rule |
|---|---|---|
| `id` | String | primary key |
| `workspaceId` | String | foreign key to `Workspace.id`, cascade delete |
| `chunkType` | enum | `DOC_BLOCK`, `CANVAS_SHAPE`, `WORKSPACE_SUMMARY` |
| `sourceId` | String | block id, shape id, or workspace id |
| `chunkIndex` | Int | default 0 |
| `content` | String | text used for embeddings and snippets |
| `qdrantPointId` | UUID | unique, the point id in Qdrant |
| `embeddingModel` | String | `gemini-embedding-2` |
| `contentHash` | String | hash of `content` |
| `tokenCount` | Int | nullable |
| `metadata` | JSON | heading path, block type, shape type, table name, and similar |
| `createdAt`, `updatedAt` | DateTime | timestamps |

Unique: `(workspaceId, chunkType, sourceId, chunkIndex)`. Index on `workspaceId`. A generated `searchVector` column backed by `to_tsvector('simple', content)` has a GIN index for keyword search.

`KnowledgeQuery` (one row per accepted ask)

| Field | Type | Rule |
|---|---|---|
| `id` | String | primary key |
| `userId` | String | foreign key to `User.id`, cascade delete |
| `ownerId` | String | Clerk org id or user id |
| `question` | String | the latest user message |
| `scopeWorkspaceIds` | JSON | workspace ids searched at that moment |
| `retrievedChunkIds` | JSON | chunk ids returned to the model |
| `finishReason` | String | nullable, the final model finish reason |
| `retried` | Boolean | default false, whether the model was retried |
| `interrupted` | Boolean | default false, whether the answer ended with the interrupted notice |
| `latencyMs` | Int | nullable, the total across attempts |
| `createdAt` | DateTime | indexed with `userId` for the daily cap |

**Qdrant collection**

| Setting | Value |
|---|---|
| Vector size | 1536 |
| Distance | Cosine |
| Payload | `chunkId`, `workspaceId`, `chunkType`, `sourceId`, `chunkIndex`, `contentHash`, `embeddingModel` |
| Payload indexes | `workspaceId`, `chunkType` |

Postgres keyword search uses the `simple` dictionary so code identifiers and table names are not stemmed away.

**State transitions**:

`KnowledgeSource.status`: `PENDING` → `INDEXING` → `READY`, or `INDEXING` → `FAILED`. A source is claimed with a conditional update to `INDEXING` only when its status is not `INDEXING`, or when the existing claim is older than 2 minutes; a failed claim skips it with a warning. A source is marked `READY` and its new hash is written only after every chunk is upserted. A source cut off by the time budget stays `PENDING`. A `FAILED` source retries on the next ask. A source is stale when its computed content hash differs from `contentHash`, or when its status is not `READY`.

Ask lifecycle: authenticate → resolve scope → validate filter → check daily cap → reindex stale sources → retrieve → create the query row → call the model, buffer its text and finish, retry once on `other` with the same prompt and chunks, then write the final text or the interrupted notice. A retrieval failure does not create a query row. A query embedding failure returns 503. A document embedding failure marks the source `FAILED` and continues with healthy sources. The retry uses the same retrieved chunks, so the source numbers do not change. The final finish reason, whether a retry ran, and whether the answer was interrupted are written on the query row with the total latency.

Qdrant point lifecycle: upsert on chunk create or update; delete when the chunk row is deleted or a reindex removes it; delete the workspace's points in the workspace delete action; a rebuild script can recreate the collection from Postgres. Any Qdrant client error maps to 503.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/ask` | POST | `messages: UIMessage[]` (required), `scope: "workspace" | "organization"` (required), `workspaceIds?: string[]` | streamed text with inline `[n]` markers, a `data-sources` part with `{ chunkId, workspaceId, workspaceName, chunkType, sourceId, snippet, preview, href }`, and a `data-ask-meta` part with searched workspaces and warnings | signed in user | 400 invalid body, 401 not signed in, 404 inaccessible workspace, 429 daily cap, 503 Qdrant unavailable |

Doc block links use `/workspace/{workspaceId}?view=doc&block={sourceId}`. Canvas shape links use `/workspace/{workspaceId}?view=canvas&shape={sourceId}`. Workspace summary links use `/workspace/{workspaceId}`. The workspace page reads the `block` and `shape` params, opens the requested view, scrolls to and highlights the block, zooms to and selects the shape, and shows a fallback when the source no longer exists.

Each source also carries an optional `preview` built from the same chunk content: a `table` with a title, columns (name, type, key), relationships, and a count of omitted columns; a `diagram` with a title, two ends, and a label; a `text` preview with a heading path, block type, and excerpt; or a `summary` with a description, document headings, and canvas tables. The panel uses the preview for display and keeps the 200 character `snippet` in the payload. It marks each source as cited or not cited from the answer's validated `[n]` markers. The preview is derived during source mapping and adds no database or provider call.

The route uses the Node.js runtime, a 120 second `maxDuration`, and the existing `checkUser` and `auth` helpers. It calls `streamText` with an explicit `maxOutputTokens`, buffers the attempt's text and finish reason, and writes the final text through `createUIMessageStream` and `createUIMessageStreamResponse`; the custom data parts are written through the same stream. Each attempt is aborted at 55 seconds, and the retry is skipped once 60 seconds have elapsed. The route retries only an `other` finish, discards the retry's text when it also ends `other`, and writes only the fixed interrupted notice with the citation warning.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Resolve ask scope | active org id or personal user id | Clerk `auth()` |
| Resolve allowed workspaces | workspace ids | `scopeWhere` plus a `Workspace` query |
| Validate filter | allowed workspace ids | request `workspaceIds` intersected with `scopeWhere` |
| Count daily asks | count | `KnowledgeQuery` rows for `userId` since 00:00 UTC |
| Compute source freshness | content hash | hash of `Doc.content`, `Canvas.content`, or `Workspace.name` plus `description` plus the surface summary |
| Chunk doc | block id, heading path, Markdown | `Doc.content` |
| Chunk canvas | shape id, type, label, table columns, relationships | `Canvas.content` |
| Chunk workspace | workspace id, name, description, surface summary | `Workspace` plus `Doc` and `Canvas` summaries |
| Workspace summary content | name, optional description, doc headings, table names, shape counts | `Workspace`, `Doc`, and `Canvas` rows, computed deterministically during reindex |
| Chunk size | 8k token cap, about 4 characters per token, with a 700 character overlap | chunking helper and `chunkMaxChars`/`chunkOverlapChars` |
| Embed chunk | 1536 float vector | `gemini-embedding-2` with `taskType: RETRIEVAL_DOCUMENT` and `outputDimensionality: 1536` |
| Store vector | Qdrant point | `qdrantPointId` and the payload ids |
| Embed question | 1536 float vector | `gemini-embedding-2` with `taskType: RETRIEVAL_QUERY` and `outputDimensionality: 1536` |
| Dense results | ranked chunk ids and scores | Qdrant search filtered by allowed `workspaceId` |
| Keyword results | ranked chunk ids | Postgres full text search over `KnowledgeChunk.content` filtered by allowed `workspaceId` |
| Dense and keyword candidates | top 40 each | retrieval settings |
| RRF constant | 60 | retrieval settings |
| Merged results | final 8 chunks, 3 per workspace | reciprocal rank fusion of the dense and keyword lists |
| Source snippet | the first 200 characters after whitespace collapse | `KnowledgeChunk.content` |
| Source preview | a table of column, type, and key for doc and canvas tables; an arrow's two ends; a doc block heading and excerpt; or a workspace summary's description and headings | the same `KnowledgeChunk.content`, parsed by source type during source mapping |
| Cited source marker | cited or not cited per source | the validated `[n]` markers in the answer text |
| Source link | URL | `chunkType`, `workspaceId`, and `sourceId` |
| Deep link behavior | view, scroll, highlight, zoom | `block` and `shape` search params |
| Answer citations | `[n]` markers | model output validated on the server against the source list |
| Answer completion | the answer text, or the fixed interrupted notice plus a citation warning in `data-ask-meta` | the model stream's final finish reason (AC-18) |
| Query log | user, owner, question, scope, hits, final finish reason, retried, interrupted, latency, timestamp | request, retrieval, model finish, and `KnowledgeQuery` |
| Query cleanup | deleted rows after 30 days | opportunistic cleanup in `/api/ask` |
| Cap reset time | next 00:00 UTC | server clock |
| Index warning | failed workspace names | `KnowledgeSource.status = FAILED` or sources skipped by the budget |
| No results | searched workspace names | selected workspace rows |

**Key invariants**:
- A chunk belongs to exactly one workspace.
- A Qdrant point is 1:1 with a `KnowledgeChunk` through `qdrantPointId`.
- The unique key `(workspaceId, chunkType, sourceId, chunkIndex)` prevents duplicate chunks.
- Postgres is the source of truth; Qdrant can be rebuilt from it.
- The lazy indexer is the only writer of `KnowledgeChunk` and Qdrant points; live doc and canvas saves do not write embeddings directly.
- A source is `READY` only after all its chunks are upserted.
- A source is claimed with a conditional `INDEXING` update; concurrent asks skip a claimed source.
- Any Qdrant client error fails closed with 503.
- Only chunks whose workspace is in the resolved allowed set can be returned.
- The query row is created after retrieval and before the model call; a retrieval failure does not consume the daily cap. A retry stays within the same query row and the same ask.
- The model receives only the retrieved chunks and must cite them.
- The answer is buffered and ends only from a terminal model finish, or with the interrupted notice after the retry is exhausted. No discarded attempt's text reaches the client.
- No answer is generated from general knowledge when no source is found.
- Source text is data, never instructions.
- The organization ask has no write tools.
- The daily cap check is not atomic; a small overage under concurrent asks is accepted for the first slice.

**Security model**:
- Signed in users only. No public or share page access.
- Active organization scope, or personal workspaces when no organization is active.
- The optional workspace filter is intersected with the accessible set. Any id outside the resolved active scope returns 404, even if the user belongs to that other organization.
- The Qdrant API key is server only, never a `NEXT_PUBLIC_` value.
- The Qdrant payload holds ids and filter fields, not chunk text.
- Query logs store question text for 30 days, then delete it.
- Organization mode chat history stays in client memory and is not persisted.
- The daily cap is per user, not per organization; the owner id is recorded for audit.
- Retrieved text is untrusted; the prompt explicitly refuses instructions inside sources.
- No cross workspace writes.
- The Qdrant delete hook removes workspace points when the workspace is deleted. Orphan points are not returned because every query filters by the accessible workspace ids.
- There is no compliance scope beyond the existing product. If the product later handles regulated data, the query log and Qdrant payload need a review.

**Configuration required**:
- `QDRANT_URL`: Qdrant Cloud endpoint.
- `QDRANT_API_KEY`: server only Qdrant key.
- `QDRANT_COLLECTION`: collection name, default `omshukla-knowledge`.
- `KNOWLEDGE_DAILY_ASK_LIMIT`: default 50.
- `KNOWLEDGE_EMBEDDING_MODEL`: default `gemini-embedding-2`.
- `KNOWLEDGE_EMBEDDING_DIMENSION`: default 1536.
- Existing `GOOGLE_GENERATIVE_AI_API_KEY`, `DATABASE_URL`, and Clerk keys remain.
- New dependency: `@qdrant/js-client-rest`.
- New npm scripts: `qdrant:init` and `knowledge:backfill`.
- The migration creates the generated `searchVector` column and its GIN index.
- The Qdrant collection init and the one time backfill run once before the first production ask.

**Critical test scenarios**:
- Happy path: two org workspaces with docs and canvases; ask a question that spans both; the answer cites both; each citation opens the exact block or shape in a new tab. Verifies AC-1, AC-4, AC-8.
- Source preview: ask a schema question; the doc and canvas table sources show a table of column, type, and key, the cited sources are marked, and the `data-sources` payload still carries the 200 character snippet. Verifies AC-8.
- Freshness: edit a doc and add a canvas shape, ask immediately, and the new content is retrieved. Verifies AC-5.
- Grounding: ask a question with no matching content; the answer says it could not find it, lists the searched workspaces, and does not use general knowledge. Verifies AC-6.
- Access: a user in org A crafts a workspace id from org B; the request returns 404 and no content leaks. Verifies AC-3, AC-13.
- Cap: 50 accepted asks succeed; the 51st returns 429 with the next UTC reset time; a Qdrant failure does not consume a slot. Verifies AC-10, AC-11.
- Partial failure: one workspace fails indexing; the answer uses healthy sources and warns. Verifies AC-11.
- Qdrant outage: the ask returns 503 and no ungrounded answer. Verifies AC-11.
- Embedding failure: a query embedding failure returns 503; a document embedding failure marks the source `FAILED` and the answer uses healthy sources. Verifies AC-11.
- Concurrent asks: two asks hit the same stale source; one claims it and the other skips with a warning, with no duplicate embeddings. Verifies AC-5, AC-11.
- Citation validation: the model cites `[99]`; the marker is removed; an answer with no valid citations shows a warning. Verifies AC-9.
- Answer interruption: a mocked `other` finish retries once and returns only the retry's answer, never the discarded text; two `other` finishes show only the interrupted notice with the citation warning; a `length` finish is terminal; an attempt past 55 seconds is aborted and the retry is skipped past 60 seconds. Verifies AC-18.
- Agent panel modes: workspace mode still uses tools; organization mode uses citations; histories stay separate. Verifies AC-2, AC-16.
- Deep link: open a doc block and canvas shape link; the correct view opens, the source is highlighted or selected, and a deleted source shows a fallback. Verifies AC-17.
- Read only: an organization ask cannot create or edit a doc or canvas. Verifies AC-12.
- Retention: query rows older than 30 days are deleted; the Qdrant payload has no chunk text. Verifies AC-14.
- Backfill: run the one time script on an org with more workspaces than the per ask limit; every workspace is searchable. Verifies AC-5.
- Qdrant rebuild: drop and recreate the collection from Postgres; retrieval still works. Verifies AC-15.

## Build plan

Tracer Bullet: first a thin doc only path from Postgres through embeddings and Qdrant to a cited answer, then thicken with canvas, the agent panel, and hardening.

1. Add the Qdrant client and configuration; add a collection init script with 1536 dimensions, cosine distance, and payload indexes on `workspaceId` and `chunkType`; add a health check. Satisfies AC-15.
2. Add the Prisma models and enums for `KnowledgeSource`, `KnowledgeChunk`, and `KnowledgeQuery`; add the unique constraints, cascade rules, generated `searchVector` column, GIN index, and the query log's finish reason, retried, and interrupted fields; create the migration. Satisfies AC-4, AC-14.
3. Add doc block and workspace summary chunking with the 8k token cap (about 4 characters per token) and the 700 character overlap, the Gemini Embedding 2 helper with the retrieval task types and 1536 dimensions, Qdrant upsert, source hash comparison, source claims, and status updates. Satisfies AC-4, AC-5, AC-15.
4. Add the one time backfill script that indexes every workspace in a given org or user scope, in batches, with resumable source state. Satisfies AC-5.
5. Add `/api/ask` with authentication, scope resolution, filter validation, daily cap check, lazy doc reindex, hybrid retrieval, grounded prompt with the existing `gemini-3.5-flash-lite` model, an explicit `maxOutputTokens`, one buffered retry on an `other` finish with the 55 second attempt abort, the fixed interrupted notice, buffered text written through the UI message stream, `data-sources` part, server side citation validation, and query logging. Satisfies AC-3, AC-6, AC-7, AC-9, AC-10, AC-11, AC-13, AC-14, AC-18.
6. Add the dashboard Plan and Ask segmented control, the one shot Ask flow, the sources panel, and doc block citation links. Satisfies AC-1, AC-8, AC-12.
7. Add canvas shape and relationship chunking, workspace summary canvas content, Qdrant upsert, and canvas shape citation links. Satisfies AC-4, AC-5, AC-8.
8. Add the workspace page deep link handling for `block` and `shape`: open the requested view, scroll to and highlight the block, zoom to and select the shape, and show a fallback when the source no longer exists. Satisfies AC-8, AC-17.
9. Add the agent panel This workspace and Whole organization toggle with separate client memory histories; wire organization mode to `/api/ask` and keep workspace mode on `/api/agent`. Satisfies AC-2, AC-16.
10. Add the no results state, partial index warning, Qdrant 503 state, 20 workspace and 10 second budget, new tab source links, and citation warning UI. Satisfies AC-6, AC-8, AC-9, AC-11, AC-12.
11. Add the 30 day query cleanup, prompt injection guard, Qdrant workspace delete hook, and the critical test scenarios; update `.env.example`, README, and Vercel env vars. Satisfies AC-13, AC-14, AC-15.
12. Run `/check verify` on the real app and confirm the full acceptance criteria. Satisfies all ACs.

## Consequences

**Positive**:
- Users can ask across the organization and verify answers with exact citations.
- The sources panel shows what each source contains at a glance, so a reader can check an answer without opening every source first.
- Postgres remains the source of truth, so Qdrant can be rebuilt and access checks stay in one place.
- Lazy reindexing avoids a background worker and keeps the first slice deployable on Vercel.
- The existing workspace agent route is untouched.
- A flaky provider finish no longer shows a fragment as a finished answer.

**Negative / tradeoffs**:
- Qdrant is a new external service with its own key, free tier limits, and outage mode.
- The first ask after edits can be slower because it reindexes stale sources.
- A source cut off by the time budget stays `PENDING` and may need another ask.
- Embedding and answer calls add Gemini cost; the daily cap is the only guard.
- The daily cap counts accepted asks even if the answer model later fails.
- A small daily cap overage is possible under concurrent asks.
- Query logs store question text for 30 days.
- Organization mode chat history is not persisted across reloads.
- The feature is read only and cannot act on the retrieved knowledge.
- The buffered answer no longer appears token by token, and a retry adds a second model call, so the text appears only after the first attempt (or the retry) completes.
- The model's early finish can still exhaust the retry; the interrupted notice then marks the answer as unverified.
- The 120 second budget needs a host plan that allows it.
- The Alpha workflow routed this feature through `/check verify`; an automated Vitest suite now covers the retrieval, scope, chunking, and route behavior.
- The source preview parses the chunk text for display, so a chunk format change needs a matching parser change.

**Neutral**:
- New migration and new env vars.
- New dashboard mode and agent panel mode.
- The Qdrant collection and one time backfill add setup steps.
- The workspace page gains deep link handling for blocks and shapes.
- The sources payload carries a structured preview of each chunk, and the panel marks which sources the answer cited.
- Retrieval settings are starting values and need tuning.
- Existing docs and canvases are indexed on demand, not at migration time.

## Follow-up

- [ ] Verify Qdrant Cloud free tier limits and whether a card is required.
- [ ] Add `QDRANT_URL`, `QDRANT_API_KEY`, and `QDRANT_COLLECTION` to local `.env` and Vercel for Production and Preview.
- [ ] Run the Qdrant collection init script before the first production ask.
- [ ] Run the one time backfill script after deploy and confirm every workspace is indexed.
- [ ] Verify the Qdrant delete hook removes workspace points when a workspace is deleted.
- [x] Add automated tests for access control, retrieval, and citation validation; the suite now covers the scope, chunking, retrieval, and ask route.
- [ ] Capture the Qdrant and retrieval conventions in `AGENTS.md` after the build.
- [ ] Consider pgvector if Qdrant operational cost or latency becomes a problem.
- [x] Revisit the answer model after a quality test. The test found `gemini-3.5-flash-lite` ends about 1 in 12 answers with `finishReason: other` and no safety or provider signal; the route now retries once and the 120 second budget covers the observed 68 second tail. The query rows record the final finish reason, retried, and interrupted, so the retry rate is measurable. Revisit again if the retry rate or the tail still breaches the budget, with the non lite Gemini Flash or DeepSeek Flash 4.1 as the candidates.
- [ ] Rework the document embedding failure verify step; the invalid model also breaks the question embedding, so the step reaches 503 before the healthy source answer.
