# Scope: Omshukla

Omshukla is an agentic workspace where an AI agent draws on a shared canvas and writes rich docs with a team. This scope covers the existing product and the next slice: organization wide retrieval with citations.

**Build approach:** Tracer Bullet (prove one real retrieval path through every layer before widening it).
**Workflow:** Alpha (after `/develop`, run `/check verify` on the real app). The project default level of rigor. `/architect` is the recommended first stop for a feature with a real decision, but skippable when you already know the build. Any feature can carry its own tag (e.g. `· GA`) to do more or less.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| 1 | Stack, data model, and deployment | Foundation | existing |
| 2 | Authentication and organizations | Foundation | existing |
| 3 | Workspace dashboard and board | Foundation | existing |
| 4 | Canvas editor and canvas sync | Foundation | existing |
| 5 | Doc editor and doc collaboration | Foundation | existing |
| 6 | Agent chat and canvas/doc tools | Foundation | existing |
| 7 | Sharing and exports | Foundation | existing |
| 8 | Landing page and brand | Foundation | existing |
| 9 | Organization knowledge retrieval with citations | Slice 1 | done |

## Existing product

### 1. Stack, data model, and deployment · existing
Next.js 16 app with Prisma models for users, workspaces, docs, canvases, and prompt logs; Supabase Postgres; Vercel app; Cloudflare canvas sync worker. code in `app/`, `prisma/`, `tldraw-sync/`

### 2. Authentication and organizations · existing
Clerk sign in and sign up, organizations with optional membership, server side access checks, and a local user mirror. code in `proxy.ts`, `actions/check-user.ts`, `lib/workspace-access.ts`, `lib/workspace-scope.ts`

### 3. Workspace dashboard and board · existing
Prompt hero, recent workspaces, kanban board with drag and drop, workspace create and delete, and the board status model. code in `app/(main)/dashboard`, `app/(main)/workspaces`, `actions/workspace.ts`

### 4. Canvas editor and canvas sync · existing
tldraw canvas with a custom ERD table shape, live sync through the Cloudflare worker, and a saved Postgres snapshot. code in `components/EntityTable/`, `tldraw-sync/`, `actions/canvas.ts`

### 5. Doc editor and doc collaboration · existing
BlockNote editor, Yjs over Supabase Realtime, debounced saves, and a readable JSON copy for server side features. code in `components/DocEditor.tsx`, `hooks/use-collaborative-doc.ts`, `lib/supabase-yjs-provider.ts`, `actions/doc.ts`

### 6. Agent chat and canvas/doc tools · existing
Streaming chat with visible reasoning, client side tool execution for canvas and doc edits, and prompt logging. code in `app/api/agent/route.ts`, `lib/agent-tools.ts`, `lib/agent-canvas.ts`, `lib/agent-doc.ts`, `hooks/use-workspace-agent-chat.ts`

### 7. Sharing and exports · existing
Public read only share links, doc PDF export, and canvas PDF export. code in `app/shared/[token]`, `components/`

### 8. Landing page and brand · existing
Marketing page, topographic visuals, metadata, PWA manifest, and social preview image. code in `app/page.tsx`, `app/layout.tsx`, `public/`

## Slice 1: Organization knowledge

### 9. Organization knowledge retrieval with citations · done
Let a user ask one question across every workspace in the active organization, or across their personal workspaces when no organization is active, and get an answer with citations to the exact doc blocks and canvas shapes. The existing agent chat keeps its current workspace context; this feature adds a separate organization wide ask from the dashboard and agent panel. The index updates as docs and canvases change, and citations open the source workspace.
**Done when:** an organization member or solo user can ask one question from the dashboard, get an answer with citations to the exact doc block or canvas shape, open each citation in the source workspace, see sources from more than one workspace when relevant, and never see content from a workspace they cannot access; existing workspaces are searchable after a backfill and new edits become searchable without a manual reindex.
- [x] Design it (spec): `/architect organization knowledge retrieval with citations`
- [x] Build it: `/develop organization knowledge retrieval with citations`
   - [x] Index foundation: Qdrant client, collection init, Prisma models, migration (AC-4, AC-14, AC-15)
   - [x] Doc indexing and backfill: block and summary chunking, embeddings, Qdrant upsert, source claims, backfill script (AC-4, AC-5, AC-15)
   - [x] Ask route and dashboard: `/api/ask`, hybrid retrieval, grounded prompt, buffered answer retry, citations, query log, Ask UI, sources panel, doc links (AC-1, AC-3, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-18)
   - [x] Canvas, deep links, agent panel: canvas chunking, workspace summary, deep links, panel toggle (AC-2, AC-4, AC-5, AC-8, AC-16, AC-17)
   - [x] Hardening and setup: no results, warnings, budgets, cleanup, prompt injection, Qdrant delete hook, env and README (AC-6, AC-8, AC-9, AC-11, AC-12, AC-13, AC-14, AC-15)
- [ ] Verify it: `/check verify organization knowledge retrieval with citations` (skipped)
Spec [0001](../specs/0001-organization-knowledge-retrieval/index.md) · code in `app/api/ask`, `lib/knowledge`, `components/ask`, `scripts`

## Deferred
Kept so the plan stays honest. These are not in the current slice.
* **MCP tool connections**: connect external tools through MCP so the agent can read them and act with approval before writes · needs a decision
* **Omshukla as an MCP server**: expose workspace tools to other AI agents through an MCP endpoint · needs a decision
* **Repository to workspace**: read a code repository and generate an architecture diagram plus a spec · needs a decision
* **Agent cursor**: a visible cursor that moves before each shape is drawn · needs a decision
* **Canvas templates**: flowchart, architecture, ERD, user journey, and org chart starting points · needs a decision
* **Security hardening**: authenticate canvas rooms, use private realtime channels, and add prompt rate limits · needs a decision
* **Automated tests**: access control, agent tools, and retrieval · needs a decision

## Legend

**The decision box.** Every feature carries exactly one, the sub task whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack and architecture), so skills locate it by that `(spec)` suffix, never by an exact label. Every other box is an execution box and `/architect` never ticks one.

**Feature lifecycle**: the scope updates as a feature moves; each row is what it shows and who sets it:

| State | Set by | The feature shows |
|---|---|---|
| `planned` · needs a decision | `/scope` | one box: `Design it (spec): /architect <feature>` |
| `in-progress` (designed) | `/architect` at spec capture | `Design it` ticked; spec linked; `Build it: /develop <feature>` + 2 to 5 milestones; the tier's closing boxes (`Verify it` Alpha+, `Test it` Beta+, `Review it` + `Document it` GA); any surfaced follow up enrolled |
| `in-progress` (building) | `/develop` | milestone sub boxes tick one by one; code pointer filled |
| `in-progress` (verified) | `/check verify` | `Build it` + milestones ticked; `Verify it` ticked |
| `done` | you, when you decide it is (any skill sets it when you say so); `/sync` reconciles | boxes you ran ticked, skipped ones marked skipped; the tier's last stage (`Prototype` after `/develop`; `Alpha` after `/check verify`; `Beta` and `GA` after `/test`) is the suggested point to call it done; `/sync` captures conventions |

* **Next step** = the first unticked box (always a command or a tracked milestone).
* **needs a decision** = run `/architect` first; otherwise straight to `/develop` (or `/audit` for standards and tooling). The tag drops once the spec is captured.
* **Atomic build tasks live in the spec's `## Build plan`, not here**: the scope carries only the milestone rollup.
* **Status** `planned` → `in-progress` → `done`, plus `existing` (pre workflow) and `dropped` (de scoped, kept for history).
* **Approach tag** beside a heading (e.g. `· Facade`) overrides the project default for that feature; no tag inherits it.
* **Workflow tier tag** beside a heading (e.g. `· GA`, `· Prototype`) sets that one feature's rigor above or below the project default; no tag inherits the default. It decides the feature's check boxes and each skill's next suggestion.
* **Workflow** (header line) is the project default, what runs after `/develop`: **Prototype** = nothing (trust develop's own build time self check); **Alpha** = `/check verify`; **Beta** = `/check verify` then `/test`; **GA** = adds a fresh model `/check review` then `/document`. A feature built on an unratified decision (an `Assumed` spec) stays flagged, but that never blocks `done`.
* **Pointer line** (`spec <n> · code in <path>`): the spec link added by `/architect`, the code path by `/develop`.
