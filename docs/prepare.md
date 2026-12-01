# Prepare: Omshukla (Agentic Workspace)

A study doc for explaining this project out loud: what it is, what it needs to do, what I used and why, and how to answer interview questions about it.

Read it top to bottom once, then use the cheat sheet and rapid fire at the end before an interview.

---

## 1. The pitch

### 10 seconds

> Omshukla is a shared workspace where an AI agent actually draws on a whiteboard and writes in a document, live, next to your team.

### 30 seconds

> Most AI design tools are a black box: you type a prompt, wait, and a finished diagram appears. Omshukla treats the agent like a second collaborator instead. Every workspace has two surfaces, an infinite canvas and a rich-text doc, and the agent edits them one shape or one block at a time through tool calls, so you watch it work. It can also move information between the two surfaces, for example "draw this schema and document it." Around that sits the real product: teams, real-time cursors, a kanban board, share links and PDF export.

### 2 minutes

> Omshukla is a full-stack SaaS app built around one idea: the AI should work visibly inside the same workspace as your team, not generate a result behind a button.
>
> A workspace is always exactly one canvas plus one doc. The canvas is an infinite whiteboard for flowcharts, architecture diagrams, ERDs, user journeys and org charts. The doc is a Notion-style block editor for specs and notes. The same agent can act on either surface, and it can convert between them. Ask for "a database schema, documented" and it draws the ERD on the canvas and writes the spec in the doc. Say "just the doc" and it stays in the doc. That cross-surface behavior is what makes it a workspace rather than another AI diagram generator.
>
> Under the hood there are three hard parts. First, the canvas is real-time multiplayer through tldraw sync, with our own Cloudflare Worker and one Durable Object per room. Second, the doc is real-time through Yjs on Supabase Realtime. Third, the agent is a Gemini model streamed from a Next.js route, but the interesting decision is that the server only decides which tools to call. The browser executes them against the live editors, because that is where the real state lives. That is what makes edits appear instantly to every collaborator.
>
> Around that it is a normal SaaS product: Clerk for auth and organizations, Supabase Postgres with Prisma for durability, a kanban board, public read-only share links, and PDF export for both surfaces.
>
> It is free and unlimited. It is also honest about being an early build: no automated tests yet, canvas rooms are not access-checked by the worker yet, and Gemini spend is unmetered. Those are the next steps I would take before calling it production-ready.

### Resume / LinkedIn tags

`Next.js 16` · `React 19` · `TypeScript` · `tldraw` · `BlockNote` · `Yjs` · `Clerk` · `Supabase` · `Postgres` · `Prisma 7` · `Vercel AI SDK` · `Google Gemini` · `Cloudflare Workers` · `Durable Objects` · `Tailwind CSS 4` · `shadcn/ui` · `Server Actions`

Good one-line project title: **"Agentic workspace: real-time canvas + docs with an AI agent that acts visibly"**

---

## 2. What this project is, in plain language

### The problem

When teams plan something, the diagram and the written spec usually live in two different tools. You draw in Miro or Eraser, then copy the result into Notion by hand. AI features in those tools mostly generate a final picture: you prompt, it renders, you edit manually.

### The idea

Put both surfaces in one workspace. Let one agent touch both. Make the agent's work visible as it happens, shape by shape, instead of popping in a finished result.

### What a user actually does

1. Signs in with Clerk.
2. Lands on a dashboard with a prompt box: "What are we planning today?"
3. Types something like "Design the database for a food delivery app and document it."
4. The app creates a workspace, opens it, and sends that prompt to the agent automatically.
5. The agent draws tables on the canvas and writes a spec in the doc, streaming its reasoning and each tool call.
6. The user and teammates drag shapes, edit text, and ask follow-ups. Everyone sees everyone else live.
7. They move the workspace across a kanban board, share a read-only link, or export PDFs.

### What it is not

- Not a Figma clone and not a general whiteboard. The canvas is for diagrams.
- Not a chat wrapper around a text box. The agent's output is real canvas shapes and real doc blocks.
- Not finished. See [Honest limitations](#14-honest-limitations-say-these-before-they-find-them).

---

## 3. Requirements

### Functional requirements

**Accounts and teams**
- Sign up / sign in with Clerk.
- Work inside a Clerk Organization, or in a personal space (membership is optional).
- Any member of the org can open any workspace in that org.
- Only the creator or an org admin can delete a workspace.

**Workspaces**
- Create, rename, delete, and list workspaces.
- Every workspace always has exactly one doc and one canvas, created together.
- Dashboard shows the four most recently active workspaces.
- Kanban board with four fixed columns: Planning, In progress, In review, Done.
- Drag and drop between columns and reorder within a column.
- Optional description on a workspace card.

**Canvas**
- Infinite canvas with shapes, text, arrows and freehand drawing.
- Real-time multiplayer editing and cursors.
- Custom ERD "entity table" shape with typed columns and PK/FK badges.
- Arrows snap to a specific table row, so foreign keys stay attached to the right column.
- Canvas state survives refresh and reconnects.

**Docs**
- Block-based editor with headings, lists, checklists, tables, code, bold, links.
- Real-time multiplayer editing and cursors.
- State survives refresh and reconnects.

**Agent**
- Streaming chat with visible reasoning and per-tool status.
- Can create, update and delete canvas shapes and tables.
- Can insert, update, delete and replace doc blocks.
- Chooses the right surface from the request, or obeys an explicit one ("just the doc").
- Can convert one surface into the other.
- Stop button mid-response.
- Voice input that fills the text box and stays editable.

**Sharing and export**
- Public read-only link with no sign-in.
- Turning sharing on or resetting it invalidates old links.
- Doc export to a real text PDF.
- Canvas export to a high-resolution PNG inside a PDF.

**Usage visibility**
- Log each user-typed prompt for visibility. No quotas, no billing.

### Non-functional requirements

- **Real-time:** edits and cursors should feel instant for collaborators on both surfaces.
- **Durability:** a refresh must never lose work, even if the realtime layer is empty or briefly unavailable.
- **Isolation:** a user must never see a workspace they cannot access.
- **Agent reliability:** the model must only edit IDs that actually exist, and every tool call must return a result so the chat never hangs.
- **Cost awareness:** the app is free, so AI spend is the main variable cost. It has to be observable before it can be controlled.
- **Deployability on free tiers:** Vercel, Supabase, Clerk, Cloudflare Workers and Gemini all have usable free plans.
- **One visual language:** dark-only, warm black, one signal-yellow accent.

### Explicitly cut from scope

- Billing, plans and quotas.
- A third "tasks" surface (the board is enough).
- Comments, pins, and doc callouts.
- A self-critique pass in the agent loop.
- Canvas templates.
- The animated agent cursor. The agent panel shows streaming reasoning and tool progress instead.

---

## 4. Tech stack: what I used and why

| Layer | Choice | Why I used it | What I considered instead |
| --- | --- | --- | --- |
| Framework | **Next.js 16 App Router** | Server Components for reads, Server Actions for writes, streaming routes, one deploy target | Remix, SvelteKit |
| Language | **TypeScript + React 19** | Types across tool schemas and editor APIs; tldraw and BlockNote both ship strong types | JavaScript |
| Canvas | **tldraw 5** | Best-in-class infinite canvas SDK, custom shapes, bindings, presence, `toImageDataUrl` for export | Excalidraw (MIT and free, but a less polished SDK for building a product around) |
| Canvas sync | **Own Cloudflare Worker + Durable Objects (SQLite)** | The public tldraw demo server got DNS-blocked for some users and is prototyping-only. A worker is free, one room per object, and hibernates when idle | tldraw's demo server, Liveblocks |
| Docs | **BlockNote 0.54** | Block editor on Tiptap/ProseMirror with Markdown parsing, Yjs collaboration, and a PDF exporter | raw Tiptap, Novel |
| Doc sync | **Yjs over Supabase Realtime broadcast** | No extra server. Vercel cannot host a long-lived WebSocket server. Realtime is already paid for by the DB | Liveblocks (paid), Hocuspocus/y-websocket (needs a server), `y-supabase` (unmaintained), y-webrtc (unreliable) |
| Auth + orgs | **Clerk** | Organizations, roles, and prebuilt UI in one. Removes a whole team-management build | NextAuth + custom org tables |
| Database | **Supabase Postgres** | Managed Postgres with a realtime service in the same project | Neon, PlanetScale |
| ORM | **Prisma 7 + `@prisma/adapter-pg`** | Type-safe schema, migrations, adapter removes the old serverless cold-start concern | Drizzle (no strong reason to switch, and Prisma was the proven pattern) |
| AI | **Vercel AI SDK + Google Gemini (`gemini-3.5-flash-lite`)** | Streaming UI messages, tool-call parts, reasoning parts, client-side tool execution, one provider for chat and follow-ups | OpenAI, Anthropic; native Gemini SDK |
| Validation | **Zod 4** | One schema per tool, shared by the server definition and the browser executor | manual checks |
| Styling | **Tailwind CSS 4 + shadcn/ui** | Fast, consistent primitives; design tokens live in `globals.css` | CSS modules, MUI |
| Drag and drop | **`@hello-pangea/dnd`** | Maintained fork of react-beautiful-dnd, simple kanban needs | dnd-kit |
| PDF | **BlockNote PDF exporter + react-pdf**, **jsPDF** | Real selectable text for docs; canvas becomes a crisp 2x PNG in a PDF | Typst exporter (downloads a 25 MB WASM compiler) |
| Voice | **Browser Web Speech API** | No backend, no extra AI quota, and the transcript is editable before sending | Gemini audio (user could not fix misheard words) |
| Fonts / look | **Bricolage Grotesque headings + Geist body, topographic contours** | A survey-map identity: "mapping unknown territory" fits a planning workspace | Generic gradient-and-glow AI look |

### The design system in one paragraph

Dark-only, warm near-black (`oklch` hue 95) with a single signal-yellow accent so yellow means "action" instead of becoming wallpaper. Headings use Bricolage Grotesque with its optical-size axis, body text uses Geist. Marketing sections sit on topographic contour lines generated from random terrain. Small amber registration marks frame product mockups like crop marks on a printed map, and a scroll-linked CSS tilt settles the hero video as you scroll. The doc editor gets its own matching theme (`lib/blocknote-theme.ts`) and tldraw's selection tokens are remapped to the same yellow (`globals.css`).

---

## 5. The UI, screen by screen

### Landing page (`/`)
Hero with the product name, one sentence, two CTAs, and a looping walkthrough video in a survey frame. Then "01 · Surfaces" (canvas, docs, team), "02 · The route" (how the agent works, as waypoints on a dashed trail), and a closing CTA. No pricing section because the product is free.

### Dashboard (`/dashboard`)
A prompt hero with the topographic background: "What are we planning today?", one large composer, a mic button, and example prompt chips. Submitting creates a workspace and opens it, so the dashboard is a launcher, not a dead end. Below it, the four most recently active workspaces with a link to the full board and a "New workspace" dialog.

### Board (`/workspaces`)
Four fixed kanban columns. Cards are compact and fixed height: name, optional description, owner avatar, last activity. Drag a card to another column or reorder within a column. Position is a float, so a drop only writes the moved card. An "..." menu handles edit and delete (delete is creator or org admin only).

### Workspace (`/workspace/[id]`)
The main screen, full height, with its own header:
- Left: mascot link back to the dashboard, inline-editable workspace name.
- Center: a Document / Both / Canvas toggle. It is a URL param, so a view is linkable and refreshable.
- Right: Share dialog, and "Ask Agent".

The body is a resizable split: doc on the left (35% by default), canvas on the right (75%), with a drag handle. Switching to Document or Canvas only mounts that editor, which is also why exports are disabled when their editor is not mounted.

The **agent panel** is a resizable overlay on the right (360px default, 280 to 640). It is deliberately overlaid so opening chat does not resize the doc and canvas. Messages show user bubbles, agent text, a reasoning section with a pulsing wand icon, and small pills for each tool call that go from "…" to "✓". Busy state is a three-dot bounce. There is a stop button during streaming, a mic button, and Enter sends / Shift+Enter adds a line.

The **Share dialog** has one switch for the public link, the URL, copy, reset, and two export buttons. Reset and re-enable both mint a fresh token, so an old link dies immediately.

### Shared page (`/shared/[token]`)
No sign-in and no app chrome. Read-only doc and canvas rendered from the saved Postgres copies. Marked noindex. Very recent edits (inside the one-second save debounce) may be missing here, by design.

### Auth (`/sign-in`, `/sign-up`)
Clerk's components inside a minimal layout, with Clerk's theme hardcoded to the same dark palette. Modal sign-in is also available from the site header.

### Polish details worth mentioning
- Loading skeletons that mirror the real layout on dashboard, board and workspace, so navigation never flashes blank.
- tldraw chrome is reduced to a vertical toolbar; style panel, page menu and main menu are hidden for a cleaner canvas.
- `isolate` on the canvas wrapper keeps tldraw's high z-index layers from covering dialogs.
- Cursor colors are deterministic per Clerk user id, so the same person is the same color in the doc and on the canvas.

---

## 6. How it is built

### Architecture

```text
Browser
  tldraw canvas   <── agent canvas tools (lib/agent-canvas.ts)
  BlockNote doc   <── agent doc tools (lib/agent-doc.ts)
  Agent chat      ──►  POST /api/agent  (streamed tool calls from Gemini)

     │ WebSocket              │ WebSocket              │ Server Actions
     ▼                        ▼                        ▼
Cloudflare Worker        Supabase Realtime        Next.js on Vercel
one Durable Object       Yjs broadcast            Prisma + Clerk
per canvas room          per doc                  /api/agent
     │                        │                        │
     └────────────────────────┴────────────────────────┘
                              ▼
                     Postgres (Supabase)
```

### The agent request flow, step by step

1. User sends a message from the agent panel, or the dashboard's prompt is forwarded on open.
2. The browser posts `messages`, `workspaceId`, and a fresh summary of both surfaces (`canvasContext`, `docContext`) to `/api/agent`.
3. The server checks the Clerk session and `canAccessWorkspace`.
4. `streamText` calls Gemini with the system prompt, the tool schemas, and the injected surface state.
5. Gemini streams text, reasoning and tool calls back.
6. **The browser executes each tool against the live tldraw and BlockNote editors.** The server defines no `execute`.
7. The AI SDK automatically resends the conversation with updated tool outputs and fresh surface state until the model stops calling tools.

### Why the browser executes tools (the key decision)

The real state lives in the live editors on each client. If the server executed tool calls by writing to Postgres, the user's own editor would not update, collaborators would not see it live, and the write would race the client's debounced autosave.

Doing it in the browser means:
- changes appear the instant the tool runs, for everyone already synced;
- the model edits IDs that exist in the live document, not a stale snapshot;
- the route stays simple and stateless.

The cost: the tool definitions are duplicated in intent between server and client, and every request must carry a summary of both surfaces, which costs tokens.

### Reliability details in the agent loop

- **Context injection:** every request includes canvas shapes (`id`, type, position, label or table columns) and doc blocks (`id`, type, Markdown trimmed to 400 characters). Empty surfaces are literally `(empty canvas)` / `(empty doc)`.
- **Caller-assigned IDs:** new shapes take an ID like `rect-1`, mapped to a real tldraw ID by the client. Later calls in the same turn reference that caller ID. Existing shapes are referenced by their real IDs from the context.
- **Always return a result:** every tool returns `{ success: true }` or `{ success: false, error }`, even when its surface is not mounted. A missing output would leave the chat waiting forever.
- **Surface gating:** if a tool's editor is not mounted, the tool fails with "tell the user to switch views", so the model asks instead of pretending.
- **Layout rules in the prompt:** minimum 100px vertical and 120px horizontal gaps, a title 100px above the diagram, 150px clearance per ERD table. These replace a separate self-critique pass.
- **One tool per shape:** this is what makes progress visible, one clean animatable step at a time.

### Data model

| Model | What it holds | Notes |
| --- | --- | --- |
| `User` | `clerkId`, `email`, `name`, `imageUrl` | Local mirror of Clerk, created on first authenticated request by `checkUser`. |
| `Workspace` | `name`, `description`, `creatorId`, `clerkOrgId`, `status`, `position`, `shareToken` | `clerkOrgId` null means personal. `status` + float `position` place it on the board. |
| `Doc` | `workspaceId` unique, `yjsState` bytes, `content` JSON | 1:1 with workspace. Yjs is the collaboration source of truth; JSON is the readable copy. |
| `Canvas` | `workspaceId` unique, `content` JSON | 1:1 with workspace. Last tldraw snapshot, used to seed an empty room and for the share page. |
| `AgentPrompt` | `ownerId`, `userId`, `workspaceId` nullable, `createdAt` | One row per user-typed prompt. Survives workspace deletion via `SetNull`. |

Enums: `WorkspaceStatus = PLANNING | IN_PROGRESS | IN_REVIEW | DONE`.

Cascade rules: doc and canvas die with the workspace; prompts survive it; everything dies with the user.

### Real-time collaboration

**Canvas:** the client connects to `NEXT_PUBLIC_TLDRAW_SYNC_URL/connect/<roomId>`. Each room is a SQLite-backed Durable Object running `TLSocketRoom` from `@tldraw/sync-core`, with a copy of the custom ERD shape registered so the server can validate changes. Rooms hibernate when idle; Cloudflare's WebSocket auto-response keeps pings alive without waking them. Without a sync URL, the app falls back to tldraw's public demo server.

**Docs:** BlockNote's `CollaborationExtension` merges edits and shows cursors. The transport is a small custom Yjs provider on a Supabase Realtime broadcast channel named `doc:<workspaceId>`, with three events: `update`, `awareness`, and `sync-request` (a newcomer asks peers for unsaved state). A 500ms grace period lets peers answer before the editor mounts.

**Saving:**
- Doc: each client saves only its own edits, debounced 1s. The server merges the incoming Yjs update into the stored state with `Y.mergeUpdates` inside a row-locked transaction (`SELECT ... FOR UPDATE`), so two simultaneous saves cannot drop each other's work. A readable JSON copy is saved alongside.
- Canvas: the client saves a JSON-safe tldraw snapshot, debounced 1s, only for user-originated document changes. The snapshot is round-tripped through JSON to strip class instances that cannot cross the Server Action boundary.

### What "collaboration" actually means here

Plain definition: **two or more signed-in people open the same workspace at the same time and see each other's changes live, without refreshing and without overwriting each other.** Three separate things have to work for that:

1. **Shared state** — both browsers read and write the same workspace (Clerk org membership + `canAccessWorkspace`).
2. **A transport** — a live channel that carries changes in both directions.
   - Canvas: WebSocket to a tldraw sync room (`tldraw-sync/` worker, or tldraw's demo server if `NEXT_PUBLIC_TLDRAW_SYNC_URL` is empty).
   - Doc: Supabase Realtime broadcast channel `doc:<workspaceId>`.
3. **Merging + durability** — Yjs merges doc edits; the server merges with `Y.mergeUpdates` under a row lock; both surfaces autosave to Postgres after 1s.

If any one of the three is broken, it looks like collaboration is broken. Collaboration is **not** the same thing as the AI agent: the agent can run with only one person in the room, and two people can collaborate with the agent panel closed.

### Two users, message by message (the part interviewers probe)

The most important structural difference: **the canvas has a server that is the authority; the doc has no server in the middle at all.** Both are real-time, but they are not the same kind of system.

**Canvas — the Durable Object is the source of truth for the room.** The client (tldraw's `useSync`) speaks a clocked protocol, and the server decides what actually commits.

```text
A: WS open  <syncUrl>/connect/omshukla-<workspaceId>?sessionId=<A>
A → server   { type: "connect", connectRequestId, lastServerClock, protocolVersion, schema }
server → A   { type: "connect", connectRequestId, protocolVersion, schema, serverClock,
               hydrationType: "wipe_all" | "wipe_presence", diff, isReadonly }
               // wipe_all = here is the whole room; wipe_presence = only presence was reset
A draws      local store changes, batched by the sync client
A → server   { type: "push", clientClock, diff: { "shape:xyz": ["put", record] },
               presence: ["put", { cursor, userName, color }] }
server       validates every record against the registered schema (incl. our entity-table)
server → A   { type: "data", data: [{ type: "push_result", clientClock, serverClock,
               action: "commit" | "discard" | { rebaseWithDiff } }] }
server → B   { type: "data", data: [{ type: "patch", diff, serverClock }] }
```

What that means for two users:
- **B joining late** sends `lastServerClock: 0` (or its last known clock) and gets the full room state in the `connect` reply. That is why B sees A's diagram immediately. The Postgres snapshot is only used if the room itself is empty.
- **Simultaneous edits** are resolved by the server, not the clients. If B's push is based on a stale clock, the server replies `discard` or `rebaseWithDiff`, and B rebases and retries. Last write wins per *record*, so two people dragging the same shape is one winner — but moving different shapes merges fine.
- **Presence** (cursor, name, color, selection) rides along in `push` and is **ephemeral**: never persisted, removed when the session closes. That is why cursors vanish cleanly instead of leaving ghosts.
- **Keep-alive:** the client sends `{"type":"ping"}`; `setWebSocketAutoResponse` answers `{"type":"pong"}` without waking a hibernating room. Cloudflare keeps the socket alive; the Durable Object sleeps.
- **Identity:** `users.currentUser` is built from the Clerk user (`createTLCurrentUser`), so cursors show the real name/avatar/color, not "New User".

**Doc — no server authority; Yjs is the merge, Postgres is the durable copy.** Realtime is only a broadcast pipe.

```text
A opens doc   new Y.Doc(); apply the saved Yjs state from Postgres
A joins       channel "doc:<workspaceId>", broadcast { self: false }
A             on SUBSCRIBED:
                send "update"      { update: base64(Y.encodeStateAsUpdate(doc)) }   // full state
                send "awareness"   { update: base64(encodeAwarenessUpdate(awareness, [clientID])) }
                send "sync-request" {}
              500ms grace for peers to answer, then the BlockNote editor mounts

B joins       same handshake. B receives A's "update" and applies it; B's
              "sync-request" makes A send its full state back, which catches
              edits that were never saved to Postgres yet.

A types       Y.Doc emits update (origin = local)
A → all       send "update" { update: base64(delta) }
B             Y.applyUpdate(doc, delta, provider)      // origin = provider, so not re-broadcast
A moves caret send "awareness" { update: ... }
B             renders A's cursor with A's name/color from awareness state
A leaves      removeAwarenessStates([clientID]) → B drops A's cursor
```

What that means for two users:
- **No message is lost and nothing overwrites**, because each client merges CRDT updates instead of replacing the document. Editing the same paragraph at the same time converges instead of one person's text winning.
- **`broadcast: { self: false }`** is deliberate: a sender must not receive its own update back, or it would echo endlessly.
- **Two people typing while the other is offline:** the online one still saves after 1s. When the other returns, they load the saved state and the `sync-request` exchange catches anything newer from live peers.
- **Saving is per-client, not per-document.** Each client saves only the updates it originated, debounced 1s, and the server merges with `Y.mergeUpdates` inside a `SELECT ... FOR UPDATE` transaction. That row lock is what stops two simultaneous saves from dropping each other's edits.
- **The 500ms grace** exists so a newcomer receives peers' unsaved state before the editor binds to the Yjs fragment. Mounting earlier would show a stale doc that then jumps.

**Side-by-side**

| | Canvas | Doc |
| --- | --- | --- |
| Transport | WebSocket, tldraw sync protocol | Supabase Realtime broadcast channel |
| Authority | Durable Object holds the room and validates | None; clients converge via CRDT |
| Conflict rule | Server commits/discards/rebases per record | Yjs merge, all updates preserved |
| Late joiner gets | Full room state in the `connect` reply | Saved state + peers' `sync-request` response |
| Presence | Ephemeral presence records in `push` | Yjs awareness (cursor, name, color) |
| Durability | Postgres snapshot, 1s debounce | `yjsState` + readable JSON, 1s debounce |
| Failure mode | Server rejects stale push, client rebases | No server to fail; Postgres is the backstop |

If someone asks "how do two people collaborate in real time," that table plus the two message sequences is the whole answer. Say the last line explicitly: **"the canvas is server-authoritative, the doc is CRDT-merged, and Postgres is the durable copy behind both."**

### Is it running right now? (verified on this machine)

| Check | Result | Meaning |
| --- | --- | --- |
| `npm run dev` | ✅ Ready in ~350ms, `/`, `/dashboard`, `/sign-in` all return 200 | The app runs |
| Supabase Realtime broadcast | ✅ `SUBSCRIBED` and a message round-tripped | **Doc collaboration works** with the keys in `.env` |
| `NEXT_PUBLIC_TLDRAW_SYNC_URL` | ⚠️ empty | Canvas falls back to `demo.tldraw.xyz` |
| tldraw demo server WebSocket | ✅ connection opens | **Canvas collaboration works locally**, but rooms are public and get wiped |

So: yes, the feature is running and the transports are live. The caveat is that the canvas is on tldraw's public demo server because no sync URL is set.

### How to test collaboration (do this, it takes 2 minutes)

1. `npm run dev` and open `http://localhost:3000`.
2. Sign in as user A in a normal window.
3. Open an **incognito** window, sign in as user B (a second Clerk account that is a member of the same organization).
4. Both open the **same** `/workspace/<id>`.

Then check each surface separately, because they use different transports:

- **Doc:** In window A, type a paragraph. It appears in B within a second. B's caret should show as a colored cursor labeled with B's name in A. Then both type in the same paragraph at once — both edits survive.
- **Canvas:** In window A, draw a rectangle and drag it. B sees it move live, and B's cursor has a name/avatar. Then both drag the same shape — last write wins for that shape, but the rest of the canvas is untouched.
- **Durability:** Refresh both windows. Content is still there (this proves the Postgres autosave, not just the socket).
- **Offline peer:** Close window B, then edit in A and refresh B. A's edits are there (saved copy), which is the difference between "collaboration" and "durability".
- **Access control:** Open `/workspace/<that id>` as a user from a *different* org. Expect **404**, not a read-only view.

What a broken result looks like, so you can diagnose fast:

| Symptom | Likely cause |
| --- | --- |
| Doc does not sync at all | Supabase Realtime public channels disabled, or wrong `NEXT_PUBLIC_SUPABASE_*` keys |
| Doc syncs but no cursors/names | `awareness` events not flowing; check the 500ms ready grace period |
| Canvas cannot connect | `NEXT_PUBLIC_TLDRAW_SYNC_URL` set to a worker that is down, or demo server blocked |
| Canvas connects but shapes do not appear on the other side | Different `roomId` (room is `omshukla-<workspaceId>`) or a different workspace |
| New joiner wipes existing shapes | Postgres seeding logic regressed; it must only seed when the room is empty |
| Everything works for one user only | You are using the same Clerk account in both windows, so it is the same client |

If a room refuses to connect, the network may be blocking the demo server — that was the original reason for building the Cloudflare worker (an ISP DNS-blocked `demo.tldraw.xyz`).

### Access control

- Org workspace: any member of that org. The session only knows the active org, so for a link into another org the server checks the user's full Clerk membership list.
- Personal workspace: only its creator.
- Outsiders get **404, not 403**, so workspace IDs cannot be probed.
- Delete: creator or `org:admin` of the workspace's org.
- Share page: keyed only by an unguessable token.

### Product flows worth knowing

- **Dashboard prompt:** creates a workspace named from the first ~48 characters of the prompt (the full prompt becomes the description), then pushes to `/workspace/<id>?prompt=...`. The workspace opens the agent panel and sends the prompt once both editors are mounted, then strips `prompt` from the URL so a refresh does not resend it.
- **Prompt logging:** only a message the user typed counts. The route checks whether the last message is from the user before recording, so an answer that draws 20 shapes still counts once, and only after Gemini finishes.
- **Sharing:** enabling or resetting mints 24 random bytes as base64url; disabling sets null.
- **Board moves:** intended to be optimistic. The UI moves first, then saves `status` + midpoint `position`; a failure restores the previous list.

---

## 7. Key decisions (the interview gold)

1. **Two surfaces, not one.** "Workspace" is only honest if the agent acts across more than one surface. A third tasks surface was cut because doc + canvas already satisfy that, and a kanban is the least distinctive thing in this category.
2. **The AI decides, the browser executes.** Described above. This is the decision I would lead with.
3. **Fine-grained tools instead of one big "draw diagram" tool.** One call per primitive gives visible progress, clean retries, and lets the model compose. The cost is more turns and more tokens.
4. **Always inject surface state.** Extra tokens on every request buy reliability. A demo where the agent edits a shape that does not exist is worse than a slightly more expensive prompt.
5. **Server Actions only, no TanStack Query.** Reads in Server Components, writes through `"use server"` functions with `revalidatePath`. `useFetch` wraps one-off mutations with loading, error and a toast. Streaming is a different problem and stays on the AI SDK's hooks.
6. **Two realtime systems, chosen per surface.** tldraw sync is built for canvas rooms and presence. Docs need block-level merging and cursors, which Yjs already solves. Forcing one system on both would be worse.
7. **Postgres is the durable backup, not the live path.** Realtime layers are fast; Postgres is the source of truth for reloads, sharing, recovery and the agent's saved views.
8. **Fractional board positions.** A drop writes the midpoint between neighbors, so only one row changes and no reindexing pass is needed.
9. **Token rotation over revocation lists.** Re-enabling sharing mints a new token, so old links die without tracking revocations.
10. **License-aware choices.** tldraw is source-available, not MIT; the free hobby key is fine for this project and production hides the canvas without a valid key. BlockNote's PDF exporter is GPL-3.0, so the repo itself is GPL-3.0-only.

---

## 8. Plain-language Q&A (explain it to a non-engineer)

**What is it?**
A shared online whiteboard plus a shared document, where an AI assistant can draw and write for you while your team watches.

**How is it different from ChatGPT plus Miro?**
With ChatGPT you copy the answer into Miro yourself. Here the assistant works inside the board: it draws each box and arrow, then writes the document next to it. You can also ask it to turn the drawing into a written spec, or the spec into a drawing.

**What does "the agent is acting" mean?**
The assistant does not just reply with text. It calls small actions like "create a rectangle here" or "add a paragraph there". You see each action listed as it happens, and the change appears on the board.

**Do I need to know how to prompt?**
No. You describe the outcome: "map a user onboarding flow" or "design a blog database and document it".

**Can my team work at the same time?**
Yes. Everyone sees the same board and document, including each other's cursors. Edits merge instead of overwriting.

**What happens if I refresh?**
Your work is saved to the database about a second after you stop typing or drawing, and it loads back on refresh even if nobody else is online.

**Can I share it with someone outside my team?**
Yes. A public link shows a read-only copy of the document and board without signing in. Turning the link off, or resetting it, kills the old link.

**Can I take the work out?**
Yes. Export the document as a PDF with real selectable text, or the board as a high-resolution image inside a PDF.

**Is it free?**
Yes, with no plans or quotas. That is also a known risk: the AI calls cost money and are not capped yet.

**What can't it do yet?**
No comments, no canvas templates, no animated "agent cursor", and no automated test suite. Rooms are also not access-checked at the sync server yet.

---

## 9. Interview Q&A

### Product and pitch

**Q: Tell me about a project you're proud of.**
Use the 30-second or 2-minute pitch from section 1, then stop and let them pick a thread. Lead with the differentiator (visible agent, two surfaces), not the stack.

**Q: Why did you build this?**
Existing tldraw and Excalidraw AI tools are developer-facing: coding agents drawing diagrams for developers. Consumer tools like Eraser and Miro have "prompt to diagram", but they snap-render the result. The gap was a consumer app where the agent visibly draws, like a second collaborator.

**Q: Who is it for?**
Teams that sketch first and write specs second: product, design and engineering planning a flow, a schema, or an architecture together.

**Q: What is the smallest version that proved the idea?**
One workspace, one canvas, one agent that draws shapes one at a time with visible tool calls. Everything else (docs, teams, board, sharing, export) is product around that core.

**Q: What did you cut, and why?**
Billing, a third tasks surface, comments, doc callouts, a self-critique pass, canvas templates, and the animated agent cursor. Each one either duplicated a surface, added a sync layer, or was polish on top of an unproven core.

### Architecture

**Q: Walk me through the architecture.**
Browser holds the live tldraw canvas and BlockNote doc. The agent route streams tool calls from Gemini. The browser executes them. Canvas sync is a Cloudflare Worker with one Durable Object per room. Doc sync is Yjs over Supabase Realtime. Postgres stores users, workspaces, doc state and canvas snapshots, plus prompt logs. Clerk owns auth and organizations.

**Q: Why does the browser run the tools instead of the server?**
Because the live editors are the real state. Server-side writes would not update the user's editor, would not show up live for collaborators, and would race the debounced autosave. The tradeoff is that every request must send surface context, and tool handling lives on the client.

**Q: How does the model avoid editing shapes that don't exist?**
Every request, including automatic follow-ups, injects a summary of real shape IDs and block IDs. New shapes get caller-assigned IDs that the client maps to real tldraw IDs. The system prompt forbids inventing IDs, and tools return an error the model can read and correct from.

**Q: Why two real-time systems?**
They solve different problems. tldraw sync owns canvas records, presence and room snapshots. Yjs owns rich-text merging and cursors. Using one for both would mean giving up either the canvas SDK's model or Yjs's text merging.

**Q: How do you stop two people overwriting each other's doc edits?**
Each client saves only its own updates, and the server merges them with `Y.mergeUpdates` inside a transaction that locks the row with `FOR UPDATE`. Yjs updates are commutative, so merging is safe.

**Q: What happens when the realtime room is empty?**
For the canvas, the Postgres snapshot seeds the room only if it has no shapes, so a late joiner cannot overwrite existing work. For the doc, the saved Yjs state is applied before the editor mounts, and a `sync-request` catches unsaved peer state.

**Q: Why Prisma over Drizzle, and why Server Actions over an API layer?**
Prisma gave a proven schema + migration workflow, and the adapter removes the old serverless concern. Server Actions keep reads in Server Components and writes type-safe without a client cache, which this app does not need.

### Tradeoffs and judgment

**Q: What is the biggest weakness?**
Three: canvas sync rooms are not access-checked at the worker yet, Supabase Realtime doc channels are public, and Gemini spend is unmetered. All three are documented, and all three are in the roadmap before a public launch.

**Q: What would you do differently?**
Authenticate the canvas worker from day one, even with a simple session check, because retrofitting auth into a sync protocol is harder than starting with it. I would also add a thin test suite around access control and agent tools earlier, since those are the highest-risk paths.

**Q: Why tldraw if it is not open source?**
It is source-available with a free hobby license, and the SDK quality is the reason to use it. The tradeoff is a watermark on the free tier and a license key required in production. Excalidraw was the fallback: MIT and free forever, but a less polished SDK for building custom product features around.

**Q: Why BlockNote if part of it is GPL?**
The core is MPL 2.0 and free. The PDF exporter is GPL-3.0, which is why the repo is GPL-3.0-only. If this became closed source, I would drop that exporter or buy a commercial license; the editor itself would stay free.

**Q: Why not Liveblocks for docs?**
It is a paid SaaS, and the doc layer only needs Yjs updates and awareness. A small provider on Supabase Realtime, which the project already uses, covers it. Hocuspocus and y-websocket need a long-lived server that Vercel cannot host.

**Q: How do you keep the agent's diagrams from overlapping?**
Explicit layout rules in the system prompt: size boxes to their labels, 100px vertical gap, 120px horizontal gap, a title 100px above, and one column per ERD table with 150px clearance. I removed the planned self-critique pass because the rules were enough and the extra pass doubled latency.

**Q: What is the cost model?**
AI calls are the only real variable cost. Everything else runs on free or already-paid tiers. Prompts are logged per owner so usage is visible, but nothing is enforced yet. Before launch I would add a per-user rate limit and a project spend cap.

**Q: What did you learn?**
That the hard part of an agentic product is not the model call, it is the state contract. Which surface, which IDs, what happens when a panel is closed, and how the result reaches every collaborator. Most of the engineering is in that contract, not in the prompt.

### Security

**Q: How is workspace access enforced?**
Three places: `proxy.ts` redirects unauthenticated users away from protected routes; every page and route calls `canAccessWorkspace`, which checks creator for personal workspaces and Clerk membership for org workspaces; and the agent route re-checks before calling the model. Outsiders get 404.

**Q: What is not secured yet?**
Canvas rooms can be joined by anyone with the room ID (unguessable cuid, but still). Doc realtime channels are public. Both need session verification, which is the top roadmap item.

**Q: How do you handle prompt injection from shared content?**
The organization ask design treats retrieved text as untrusted data, instructs the model to ignore instructions inside sources, and exposes no write tools on that route. The workspace agent does have write tools, but it only reads content the user can already access.

### Scaling

**Q: How would you scale this to 10,000 users?**
Break it into four layers. Postgres: pooled connections and indexes already exist; move analytics and prompt logs to a separate store if they grow. Realtime: canvas rooms already shard per Durable Object; doc channels should move to private channels and be scoped per workspace. AI: add per-user rate limits, caching of repeated prompts, and a cheaper model for simple turns. App: Vercel scales stateless routes; the debounced saves are the write load to watch.

**Q: What breaks first?**
AI spend, then public realtime channels as an abuse surface, then the lack of access checks on canvas rooms. Load itself is not the first wall because the state is partitioned per workspace.

**Q: How would you make the app faster?**
The agent's latency is model-bound, not app-bound. Visible wins: stream earlier (already done), trim injected context to only what the turn needs, cache the workspace summary, and parallelize independent tool calls. For editors, avoid remounting panels (already keyed), and keep snapshots JSON-safe so saves stay cheap.

**Q: How would you add cross-workspace questions?**
That is the next slice: an organization-wide ask with citations. Qdrant for vectors, Postgres as the source of truth for chunk text and access checks, Gemini embeddings at 1536 dimensions, hybrid retrieval with reciprocal rank fusion, lazy reindex before each ask, and a daily cap. Answers must cite exact doc blocks or canvas shapes or refuse to answer.

### Debugging and testing

**Q: An agent prompt does nothing. How do you debug it?**
Check three things in order: did the route receive surface context, did the model emit a tool call, and did the client tool return `success: false`. The panel shows each tool call and its status, so a failure is visible without server logs. Common causes are a closed surface, an invented ID, or the wrong surface chosen.

**Q: How would you test this?**
Three layers. Unit: tool schemas and executors against a fake editor, plus access-control matrices. Integration: Server Actions against a test database, and the agent route with a mocked model that emits fixed tool calls. End-to-end: two browser sessions editing the same workspace, plus the dashboard prompt flow and share-link expiry. Add a contract test that the worker's copy of the ERD shape matches the app's.

**Q: Why are there no tests yet?**
Honest answer: it was built as a portfolio product under a prototype/alpha workflow, and validation has been manual plus ESLint, TypeScript and production builds. The roadmap calls out access control, agent tools and retrieval as the first tests to add.

### "What's next"

**Q: What's the next phase?**
Designed, not built: organization-wide knowledge retrieval with citations. Ask one question across every workspace in the active org, get a grounded answer, and open each citation at the exact doc block or canvas shape. It adds Qdrant, hybrid retrieval (dense + Postgres keyword, merged with RRF), lazy reindexing, a daily ask cap, and strict no-answer-when-no-source behavior.

**Q: How would you scale that?**
The index is per chunk, filtered by workspace at query time, so isolation stays in Postgres. Retrieval is bounded (top 40 + top 40, 8 chunks out, 3 per workspace) and reindexing has a 20-workspace, 10-second budget per ask, with a one-time backfill for older workspaces. If Qdrant operational cost becomes a problem, pgvector in the existing Postgres is the designed fallback.

**Q: What would "done" look like?**
Authenticated canvas rooms, private realtime channels, a spend cap, automated tests on access control and tools, and one retrieval slice with citations. That is the difference between an impressive demo and a product you can put in front of a company.

---

## 10. Scaling plan

Not measured numbers. This is the order I would fix things and why.

| Stage | What is fine | What breaks | What I would do |
| --- | --- | --- | --- |
| **Demo / early users** (today) | Everything | Nothing, by design | Ship the roadmap hardening |
| **First teams** (~1k users) | Per-room sync, Server Actions | AI spend becomes real; public channels are an abuse surface | Per-user rate limits, spend alerts, private Realtime channels, authenticate canvas rooms |
| **Growth** (~10k users) | Vercel + Supabase | Prompt logs and analytics grow in the primary DB; doc channels get noisy | Move logs to a separate store, index `AgentPrompt` by owner + date, add caching for repeated context |
| **Scale** (~100k users) | Partitioned state per workspace | Long-tail AI cost, cold starts, free-tier limits, support for large canvases | Model routing (cheap model for simple turns), prompt/context caching, plan quotas, move retrieval to a dedicated index with budgets |
| **Enterprise** | The product shape | Compliance, retention, SSO, audit, data residency | Retention policy for query logs, SSO/SCIM via Clerk, audit trail, regional deployment |

Two principles I would keep while scaling:
- **Isolation stays in one place.** Every read is filtered by the accessible workspace set, not by trusting the client.
- **The realtime layer stays replaceable.** Postgres can rebuild canvas rooms and citation text, so a swap costs performance, not data.

---

## 11. Roadmap (what I say when asked "what next")

**Short term (hardening)**
- Authenticate the canvas sync worker with Clerk session + org membership.
- Move doc collaboration to private Supabase Realtime channels.
- Add per-user rate limits or a spend cap before a public launch.
- Automated tests for access control, agent tools and retrieval.

**Next slice (designed)**
- Organization knowledge retrieval with citations: Qdrant, hybrid search, lazy reindex, sources panel, deep links to blocks and shapes.

**Later / deferred**
- MCP tool connections, and Omshukla as an MCP server.
- Repository to workspace: read a repo and generate an architecture diagram plus a spec.
- Visible agent cursor with interpolated movement and status labels.
- Canvas templates.
- Simplified 16px favicon crop.

---

## 12. Three-minute demo script

1. **Landing page (15s).** "An agentic workspace: the agent draws and writes next to your team."
2. **Dashboard (20s).** Type: "Design the database for a food delivery app and document it." Submit.
3. **Workspace opens (90s).** Point out it is already running: tables appear on the canvas one at a time, the spec appears in the doc. Show the reasoning section and the tool pills.
4. **Follow-up (20s).** "Turn the orders table into a paragraph in the doc." Show cross-surface conversion.
5. **Collaboration (20s).** Open the same workspace in a second window. Drag a shape, show the other cursor and the edit land.
6. **Board (15s).** Drag the workspace to "In review", reorder a card.
7. **Share (15s).** Toggle the public link, open it in a private window, show read-only.
8. **Close (15s).** "The next step is authenticated rooms, private channels, spend caps and tests, then organization-wide retrieval with citations."

If the model is slow or unavailable, skip the live prompt and describe the recorded walkthrough instead. Do not debug live.

---

## 13. Cheat sheet / rapid fire

| Question | One-line answer |
| --- | --- |
| What is it? | A shared canvas + doc where an AI agent draws and writes live with your team. |
| Differentiator? | The agent works visibly shape by shape, instead of snapping a finished result. |
| Two surfaces? | tldraw canvas + BlockNote doc, and the agent can convert between them. |
| Why "workspace"? | Because the agent acts across more than one surface, not just a canvas. |
| How does the agent work? | Gemini streams tool calls; the browser executes them against live editors. |
| Why client-side tools? | The live editors are the real state, so changes are instant for everyone. |
| How does it know current state? | Every request injects canvas shape IDs and doc block IDs. |
| Canvas sync? | tldraw sync on a Cloudflare Worker, one SQLite Durable Object per room. |
| Doc sync? | Yjs over a Supabase Realtime broadcast channel. |
| How are saves safe? | Debounced, Yjs merged under a row lock; Postgres is the durable backup. |
| Auth? | Clerk, with Organizations; personal workspaces fall back to creator-only. |
| Access on outsiders? | 404, so IDs cannot be probed. |
| Board? | Four columns, fractional position so one card writes one row. |
| Sharing? | One token; re-enabling or resetting mints a new one. |
| Export? | Real text PDF for docs, 2x PNG in a PDF for canvas. |
| Voice? | Browser Web Speech API, editable transcript, no backend. |
| Biggest risk? | Unmetered AI spend, public realtime channels, unauthenticated canvas rooms. |
| No tests? | Correct, and the first ones would cover access control and agent tools. |
| Next? | Org-wide retrieval with citations (Qdrant + hybrid search). |
| One thing to fix first? | Authenticate the canvas sync worker. |

### Numbers worth remembering

- 1 workspace = exactly 1 doc + 1 canvas.
- 4 board columns: Planning, In progress, In review, Done.
- 1 second debounce on both doc and canvas saves.
- 500ms peer-sync grace before the doc editor mounts.
- 11 canvas tools, 4 doc tools.
- Doc block summaries capped at 400 characters.
- 40 dense + 40 keyword candidates, RRF at k=60, 8 chunks max, 3 per workspace (next slice).
- 1536 embedding dimensions, 8k token chunk cap (next slice).
- 50 asks per UTC day, 20 workspaces / 10s per reindex (next slice).

### File map to point at

| What | Where |
| --- | --- |
| Agent route + system prompt | `app/api/agent/route.ts` |
| Tool schemas | `lib/agent-tools.ts` |
| Canvas tool execution | `lib/agent-canvas.ts` |
| Doc tool execution | `lib/agent-doc.ts` |
| Chat + client-side tool routing | `hooks/use-workspace-agent-chat.ts` |
| Canvas editor + sync + autosave | `app/(main)/workspace/[id]/_components/CanvasEditor.tsx` |
| Doc editor + Yjs + autosave | `components/DocEditor.tsx` |
| Yjs Realtime provider | `lib/supabase-yjs-provider.ts` |
| Canvas sync worker | `tldraw-sync/src/TldrawRoom.ts`, `tldraw-sync/src/worker.ts` |
| Access checks | `lib/workspace-access.ts`, `lib/workspace-scope.ts` |
| Server Actions | `actions/workspace.ts`, `actions/doc.ts`, `actions/canvas.ts` |
| Data model | `prisma/schema.prisma` |
| Design tokens / brand utilities | `app/globals.css`, `app/layout.tsx` |
| Next slice spec | `docs/specs/0001-organization-knowledge-retrieval/index.md` |

---

## 14. Honest limitations (say these before they find them)

- **Canvas rooms are not access-checked yet.** Anyone with a room ID can join. IDs are unguessable, but it is still the top fix.
- **Doc realtime channels are public.** Anyone with the anon key and a workspace ID could subscribe.
- **Gemini spend is unmetered.** The app is free, so a public deployment needs a cap.
- **No automated tests yet.** Validation is manual plus ESLint, TypeScript and production builds.
- **Board moves are not live.** Other members see them after a refresh.
- **Share pages read saved copies.** The last second of edits may be missing there.
- **Agent cursor is not built.** The panel shows streamed reasoning and tool progress; shapes appear progressively.
- **Canvas templates are not built.** The agent can still generate those diagram types from a prompt.
- **Export needs the surface mounted.** The doc export is disabled in Canvas-only view and vice versa.

Saying these first reads as ownership. Hiding them and getting caught reads as inexperience.
