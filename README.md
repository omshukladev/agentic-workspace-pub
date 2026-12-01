<div align="center">

<img src="./public/social/og-image.png" alt="Omshukla — an agentic workspace for canvas, docs and team" width="100%" />

# Omshukla

**An agentic workspace where an AI agent draws on an infinite canvas, writes rich docs, and works alongside your team in real time.**

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)](https://www.typescriptlang.org)
[![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma)](https://www.prisma.io)
[![License](https://img.shields.io/badge/License-GPL--3.0-green)](./LICENSE)

**Live demo:** [agentic-workspace-saas-ecsw.vercel.app](https://agentic-workspace-saas-ecsw.vercel.app)

[Overview](#overview) · [Features](#features) · [Architecture](#architecture) · [Getting started](#getting-started) · [How the agent works](#how-the-agent-works) · [Deployment](#deployment) · [License](#license)

</div>

---

## Overview

Omshukla is a full-stack SaaS application built around one idea: **the AI agent should work visibly, inside the same workspace as your team**, instead of generating a final result behind a button.

Every workspace contains two paired surfaces:

- **A canvas** for diagrams: flowcharts, architecture diagrams, ERDs, user journeys and org charts.
- **A doc** for the written artifact: specs, plans, notes and checklists.

The same agent can act on either surface, or move information between them. Ask for "a database schema, documented" and it draws the ERD on the canvas and writes the spec in the doc. Say "just the doc" and it stays in the doc. This cross-surface behavior is what makes it a *workspace* rather than another AI diagram generator.

Around the agent sits a complete collaborative product: teams via Clerk Organizations, real-time cursors and edits on both surfaces, a kanban board of workspaces, public read-only share links, PDF export, voice input and a dashboard that takes you from a sentence to a working workspace.

The app is **free**: there are no plans, subscriptions or pricing page. Workspace agent prompts are logged for visibility and never enforced. Organization knowledge asks have a configurable daily cap (`KNOWLEDGE_DAILY_ASK_LIMIT`, default 50 per user per UTC day) so embedding spend stays bounded.

---

## Table of contents

- [Features](#features)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [How the agent works](#how-the-agent-works)
- [Real-time collaboration](#real-time-collaboration)
- [Sharing and PDF export](#sharing-and-pdf-export)
- [Organization knowledge retrieval](#organization-knowledge-retrieval)
- [Data model](#data-model)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [1. Install dependencies](#1-install-dependencies)
  - [2. Environment variables](#2-environment-variables)
  - [3. Set up the database](#3-set-up-the-database)
  - [4. Set up Clerk](#4-set-up-clerk)
  - [5. Set up Supabase Realtime](#5-set-up-supabase-realtime)
  - [6. Set up organization knowledge](#6-set-up-organization-knowledge)
  - [7. Run the app](#7-run-the-app)
  - [8. Optional: run your own canvas sync server](#8-optional-run-your-own-canvas-sync-server)
  - [Demo data](#demo-data)
- [Scripts](#scripts)
- [Deployment](#deployment)
- [Security notes and known limitations](#security-notes-and-known-limitations)
- [Roadmap](#roadmap)
- [License](#license)
- [Acknowledgements](#acknowledgements)

---

## Features

### Agentic workspace

- **Two surfaces, one agent.** The agent reasons across the canvas and the doc, and can convert between them ("write this diagram up as a spec", "draw what the doc describes").
- **Explicit surface targeting.** Naming a surface ("in the doc", "just the diagram") restricts the agent to it. Otherwise it chooses based on the request.
- **Fine-grained tool calls.** The canvas is built one shape per tool call, so diagrams appear progressively instead of rendering all at once.
- **Streaming responses with visible reasoning and tool status** in the agent panel, plus a stop button.
- **Prompt activity logging.** Each prompt a user types is recorded in `AgentPrompt` after Gemini answers. Follow-up steps after tool calls are not counted twice.

### Canvas

- Infinite canvas powered by **tldraw**, with shapes, text, arrows and freehand drawing.
- Live collaborative editing and cursors through **tldraw sync**.
- **Custom ERD entity-table shape** with editable columns, typed fields and primary/foreign key badges.
- Arrows that **snap to specific table rows**, so relationships stay attached to the right columns.
- Agent tools to create and edit shapes, tables and relationships in place.
- Canvas snapshots are saved to Postgres as a backup and used to seed empty sync rooms.

### Docs

- **BlockNote** block-based editor (Notion-style, built on Tiptap/ProseMirror).
- Headings, lists, checklists, tables, code blocks, bold and links.
- Agent can draft, append, rewrite or delete individual blocks, or replace the whole document.
- Real-time collaboration and live cursors via **Yjs over Supabase Realtime**.
- A readable JSON copy is kept alongside the Yjs state for server-side features and the public share page.

### Team board

- A kanban board at `/workspaces` with fixed columns: **Planning → In progress → In review → Done**.
- Drag and drop moves cards between columns and reorders them within a column.
- Fractional `position` values mean a dropped card only writes its own row.
- Each card shows the workspace name, optional description, owner avatar and last activity.
- Board moves are persisted but not broadcast live; other members see them after a refresh.

### Dashboard

- A **Plan / Ask** switch above the composer. Plan creates a workspace; Ask answers a question across the active scope without creating one.
- A prompt box ("What do you want to plan?") above the recent workspaces.
- Submitting a plan creates a workspace, opens it, and automatically sends the prompt as the agent's first message once both editors are ready.
- Voice input uses the browser's built-in speech recognition (Chrome, Edge and Safari; hidden in Firefox). The transcript stays editable before sending, and no backend or extra API quota is used.
- Shows the four most recently active workspaces, with links to the full board and a blank "New workspace" dialog.

### Teams and access

- **Clerk authentication** and **Clerk Organizations**.
- Organizations are enabled with **Membership optional**, so solo users can work in a personal space and teams can share an org.
- Any member of an org can open any of its workspaces; there are no per-workspace member lists.
- Only the workspace creator or an org admin can delete a workspace.
- Local `User` rows are mirrored from Clerk on authenticated requests by `checkUser`.

### Sharing and export

- **Public read-only links** at `/shared/<token>`, with no sign-in required and `noindex` set.
- Toggling sharing on (or resetting it) generates a new token, so old links stop working immediately.
- Read-only page includes the saved doc and canvas.
- **Doc PDF export** with real, selectable text via BlockNote's PDF exporter.
- **Canvas PDF export** by rendering the canvas to a high-resolution PNG and wrapping it in a single-page PDF.
- Both exporters are lazy-loaded only when clicked.

### Organization knowledge retrieval

- Ask one question across every workspace in the active organization, or across your personal workspaces when no organization is active. The dashboard **Ask** mode and the agent panel's **Whole organization** toggle both use it.
- Every answer is grounded: retrieval combines a Qdrant dense search with Postgres full text search, merges the two ranked lists with reciprocal rank fusion (top 40 + top 40, up to 8 chunks, at most 3 per workspace), and sends only those chunks to Gemini.
- Citations are inline source numbers plus a sources panel. Each source shows the workspace, type, a 200 character snippet, and a link that opens the exact doc block or canvas shape in a new tab. Deleted sources show a fallback.
- Answers refuse to use general knowledge. When nothing matches, the answer says so and lists the workspaces it searched. Unknown citation numbers are removed on the server.
- The index is lazy. Before each ask, stale doc, canvas and workspace summary sources are reindexed within a 20 workspace / 10 second budget. A one time backfill covers older workspaces.
- The organization ask is read only. It has no write tools and never edits a doc or canvas. Query rows are kept for 30 days; the default cap is 50 asks per user per UTC day.

---

## Architecture

```text
┌──────────────────────────────── Browser ────────────────────────────────┐
│                                                                          │
│   tldraw canvas  ◄──── agent tools (lib/agent-canvas.ts)                 │
│   BlockNote doc  ◄──── agent tools (lib/agent-doc.ts)                    │
│   Agent chat     ─────► POST /api/agent (streamed tool calls)            │
│                                                                          │
└───────┬──────────────────────┬──────────────────────┬────────────────────┘
        │                      │                      │
        │ WebSocket            │ WebSocket            │ Server Actions
        ▼                      ▼                      ▼
  Cloudflare Worker       Supabase Realtime      Next.js server
  one Durable Object      Yjs broadcast          Prisma + Clerk
  per canvas room         per doc                /api/agent (Gemini)
        │                      │                      │
        └──────────────────────┴──────────────────────┘
                               ▼
                     Postgres (Supabase)
```

Key architectural decisions:

- **The AI decides, the browser executes.** `/api/agent` defines the tools and streams tool calls, but has no server-side `execute`. The browser runs each tool against the live tldraw and BlockNote editors, which is where the real state lives. This keeps the agent's changes visible to collaborators instantly.
- **Every agent request carries surface context.** A fresh summary of the canvas (shape IDs, labels, table columns) and the doc (block IDs, types, Markdown) is injected into the system prompt, so the model edits real IDs instead of inventing them.
- **Server Actions first.** Reads happen in Server Components; writes happen through `"use server"` functions in `actions/` with `revalidatePath`/`router.refresh()`. There is no client-side data-fetching library. `hooks/use-fetch.ts` wraps one-off mutation calls with loading/error state and toasts.
- **Two real-time systems, chosen per surface.** tldraw sync for the canvas; Yjs over Supabase Realtime for the doc.
- **Postgres is the durable backup.** The doc keeps Yjs state plus readable JSON; the canvas keeps the last saved tldraw snapshot. The sync layer is fast, Postgres is the source of truth for reloads, sharing and recovery.

---

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | [Next.js 16](https://nextjs.org) (App Router, Server Components, Server Actions, `proxy.ts` middleware) |
| Language | TypeScript 5, React 19 |
| Styling | [Tailwind CSS 4](https://tailwindcss.com) + [shadcn/ui](https://ui.shadcn.com) (radix-nova style) |
| Auth and orgs | [Clerk](https://clerk.com) (`@clerk/nextjs`, Organizations) |
| Database | [Supabase](https://supabase.com) Postgres |
| ORM | [Prisma 7](https://www.prisma.io) with `@prisma/adapter-pg` |
| Canvas | [tldraw 5](https://tldraw.dev) + tldraw sync |
| Canvas sync server | [Cloudflare Workers](https://workers.cloudflare.com) + Durable Objects (SQLite storage) |
| Docs | [BlockNote 0.54](https://www.blocknotejs.org) + [Yjs](https://yjs.dev) |
| Doc transport | Supabase Realtime broadcast channels |
| AI | [Vercel AI SDK](https://ai-sdk.dev) (`ai`, `@ai-sdk/react`) with Google Gemini (`@ai-sdk/google`) |
| Validation | [Zod 4](https://zod.dev) |
| PDF | `@blocknote/xl-pdf-exporter`, `@react-pdf/renderer`, `jspdf` |
| Drag and drop | `@hello-pangea/dnd` |
| Icons | [Lucide](https://lucide.dev) |
| Notifications | [Sonner](https://sonner.emilkowal.ski) |
| Deployment | [Vercel](https://vercel.com) (app) + Cloudflare Workers (canvas sync) |

The UI is dark-only, uses Bricolage Grotesque for display headings and Geist for body text, and applies a topographic contour motif on the marketing pages.

---

## How the agent works

### Request flow

1. The user sends a message from the agent panel (or the dashboard prompt).
2. The browser posts the message history, `workspaceId`, and summaries of the current canvas and doc to `POST /api/agent`.
3. The server verifies the Clerk session and workspace access with `canAccessWorkspace`.
4. `streamText` calls Gemini with the system prompt, tool schemas and surface context.
5. Gemini streams text, reasoning and tool calls back to the browser.
6. The browser executes each tool against the live editors through `hooks/use-workspace-agent-chat.ts`, then automatically sends a follow-up request with the updated surface state.
7. When the final answer lands, the prompt is recorded in `AgentPrompt` (typed user prompts only).

### Canvas tools

`lib/agent-tools.ts` is the single source of truth for every tool's description and Zod schema.

| Tool | Purpose |
| --- | --- |
| `createRectangle` | Create a labelled rectangle. |
| `createEllipse` | Create a labelled ellipse. |
| `createText` | Create a text label. |
| `createArrow` | Connect two existing shapes by ID. |
| `updateShape` | Move, resize or relabel a shape. |
| `deleteShape` | Delete a shape. |
| `createEntityTable` | Create an ERD table with a name and typed columns. |
| `addColumn` | Add a column to an entity table. |
| `updateColumn` | Rename, retype or toggle PK/FK on a column. |
| `removeColumn` | Remove a column. |
| `connectRelationship` | Draw a foreign-key arrow anchored to the PK and FK rows. |

New shapes take a caller-assigned `id` (for example `rect-1`), so later calls in the same turn can reference them. Existing shapes are referenced by the IDs listed in the injected canvas context.

The system prompt contains explicit layout rules: minimum vertical and horizontal gaps, title placement, and one table per column for ERDs. These rules replace a separate self-critique pass.

### Doc tools

| Tool | Purpose |
| --- | --- |
| `insertDocContent` | Append Markdown, or insert after a specific block ID. |
| `updateDocBlock` | Rewrite a block in place, keeping its ID. |
| `deleteDocBlocks` | Delete one or more blocks. |
| `replaceDoc` | Full rewrite or fill an empty doc. |

The model writes Markdown; BlockNote parses it into blocks. Tools return `{ success }` or `{ success: false, error }`, including when their surface is not mounted, so the chat never hangs waiting for a missing tool output.

### Surface selection

- If the user names a surface, only that surface changes.
- Otherwise the agent chooses: visual structure goes to the canvas, prose goes to the doc, and requests that need both get both.
- If a required surface is not open (for example, the user is in Document-only view), the agent is instructed to ask the user to switch to Both instead of calling tools that would fail.

---

## Real-time collaboration

### Canvas

- The browser connects to `NEXT_PUBLIC_TLDRAW_SYNC_URL/connect/<roomId>`.
- If the variable is empty, the app falls back to tldraw's public demo server (`useSyncDemo`), which is suitable for local development only.
- Each room is a SQLite-backed Durable Object in `tldraw-sync/`, running `TLSocketRoom` from `@tldraw/sync-core`. Rooms hibernate when idle.
- The worker validates every change, so it registers the custom `entity-table` shape and the default bindings. `tldraw-sync/src/TldrawRoom.ts` contains a copy of the shape props from `components/EntityTable/EntityTableShape.ts`; the two must stay in sync.
- `@tldraw/sync-core`, `@tldraw/tlschema` and `@tldraw/validate` are pinned to the app's tldraw version (5.4.1). Client and server must speak the same protocol.
- Images pasted onto the canvas are stored inline as base64 inside the room (`inlineBase64AssetStore`), so no R2 bucket or paid storage is required.

### Docs

- BlockNote's `CollaborationExtension` (from `@blocknote/core/yjs`) handles merging edits and remote cursors.
- The transport is a small custom Yjs provider (`lib/supabase-yjs-provider.ts`) on a Supabase Realtime broadcast channel named `doc:<workspaceId>`, with events for document updates, cursor positions and newcomer sync requests.
- Each client saves only its own edits, debounced. The server merges the incoming Yjs state into `Doc.yjsState` inside a row-locked transaction, so simultaneous saves cannot lose edits.
- A readable JSON copy is also written to `Doc.content` for server-side features such as the agent and the public share page.
- Documents created before collaboration existed only have JSON; the first person to open one imports it into the shared Yjs document.

### Presence and access

- Presence and cursors come from the respective sync layers, not from a separate service.
- Workspace access is checked on the server for every page and agent request. Outsiders receive a 404 rather than a 403 so workspace IDs cannot be probed.
- Organization IDs are stored on `Workspace.clerkOrgId`; membership and roles live entirely in Clerk.

---

## Sharing and PDF export

### Public links

- The Share dialog in the workspace header turns public access on or off and can copy or reset the link.
- Enabling or resetting generates a new 24-byte base64url token in `Workspace.shareToken`. Disabling sets it to `null`.
- `/shared/<token>` renders a read-only doc and canvas with no navigation or editing.
- The page reads the saved Postgres copies, so edits made in the last moment before a debounced save may not appear.

### PDF export

- **Doc:** BlockNote's exporter builds a real text PDF from the live editor. `@blocknote/xl-pdf-exporter/react-pdf` and `@react-pdf/renderer` are imported on demand. The react-pdf variant is pinned to 0.54.x; the newer Typst variant is avoided because it downloads a large WebAssembly compiler on first export.
- **Canvas:** tldraw renders the shapes to a 2x PNG (`editor.toImageDataUrl`), and jsPDF wraps it in a single page of the same dimensions. Custom ERD tables are included through tldraw's HTML fallback for shapes without SVG serialization.
- Exports use the **live editors**, not the saved copies, so they are always current.
- Each export button is disabled unless its editor is mounted, so switch views when the surface you want to export is not visible.

---

## Data model

Defined in `prisma/schema.prisma` and applied through Prisma migrations.

| Model | Key fields | Notes |
| --- | --- | --- |
| `User` | `clerkId` (unique), `email` (unique), `name`, `imageUrl` | Local mirror of the Clerk user, created by `checkUser`. |
| `Workspace` | `name`, `description`, `creatorId`, `clerkOrgId`, `status`, `position`, `shareToken` | Indexed on `creatorId` and `clerkOrgId`. `clerkOrgId` is `null` for personal workspaces. `status` and `position` place it on the board. |
| `Doc` | `workspaceId` (unique), `yjsState` (Bytes), `content` (JSON) | One-to-one with `Workspace`. `yjsState` is the collaboration source of truth; `content` is a readable copy for server-side use. |
| `Canvas` | `workspaceId` (unique), `content` (JSON) | One-to-one with `Workspace`. Last saved tldraw snapshot. |
| `AgentPrompt` | `ownerId`, `userId`, `workspaceId` (nullable), `createdAt` | One row per typed prompt, indexed on `(ownerId, createdAt)`. Rows survive workspace deletion (`SetNull`) so history cannot be reset. |
| `KnowledgeSource` | `workspaceId`, `sourceType`, `contentHash`, `status`, `lastIndexedAt`, `chunkCount`, `lastError` | One row per doc, canvas and workspace summary. The lazy indexer claims a stale source with a conditional `INDEXING` update before embedding. |
| `KnowledgeChunk` | `workspaceId`, `chunkType`, `sourceId`, `chunkIndex`, `content`, `qdrantPointId`, `embeddingModel`, `contentHash`, `tokenCount`, `metadata`, `searchVector` | One row per doc block, canvas shape or summary part. Postgres owns the text and citation id; `searchVector` is a generated `tsvector` with a GIN index for keyword search. |
| `KnowledgeQuery` | `userId`, `ownerId`, `question`, `scopeWorkspaceIds`, `retrievedChunkIds`, `latencyMs`, `createdAt` | One row per accepted ask, used for the daily cap and deleted after 30 days. |

Enums:

- `WorkspaceStatus`: `PLANNING`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`.
- `KnowledgeSourceType`: `DOC`, `CANVAS`, `WORKSPACE`.
- `KnowledgeSourceStatus`: `PENDING`, `INDEXING`, `READY`, `FAILED`.
- `KnowledgeChunkType`: `DOC_BLOCK`, `CANVAS_SHAPE`, `WORKSPACE_SUMMARY`.

Deletion behavior:

- `Doc` and `Canvas` cascade with their `Workspace`.
- `KnowledgeSource` and `KnowledgeChunk` cascade with their `Workspace`. The delete action also removes the workspace's Qdrant points, best effort.
- `AgentPrompt` rows are kept and their `workspaceId` is set to `null`.
- `KnowledgeQuery` rows cascade with their `User`.
- Everything else cascades with its `User`.

Migrations live in `prisma/migrations/`. During local development, change the schema and run `npx prisma migrate dev --name <migration-name>`, then restart the dev server. If `migrate dev` cannot run (for example in a non-interactive environment), generate the SQL with `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, review it, save it as a new migration folder, and apply it with `npx prisma migrate deploy`. Run `npx prisma generate` after any schema change.

---

## Project structure

```text
.
├── app/
│   ├── page.tsx                     Landing page
│   ├── layout.tsx                   Fonts, Clerk provider, metadata, toaster
│   ├── globals.css                  Tailwind theme, topographic background, utilities
│   ├── _components/                 Landing-only visuals and map annotations
│   ├── _data/landing.ts             Landing page copy
│   ├── (auth)/                      Sign-in and sign-up layouts
│   ├── (main)/
│   │   ├── dashboard/               Plan/Ask hero + recent workspaces
│   │   ├── workspaces/              Kanban board of all workspaces
│   │   └── workspace/[id]/          Doc + canvas + agent panel
│   ├── shared/[token]/              Public read-only workspace view
│   └── api/
│       ├── agent/route.ts           Workspace Gemini streaming endpoint and tools
│       └── ask/route.ts             Grounded organization ask with citations
├── actions/                         Server Actions
│   ├── check-user.ts                Clerk user -> local User sync
│   ├── workspace.ts                 Create, rename, delete, move, share
│   ├── doc.ts                       Doc autosave and Yjs merge
│   └── canvas.ts                    Canvas snapshot autosave
├── components/
│   ├── AppShell.tsx                 Site header and page shell
│   ├── DocEditor.tsx                BlockNote editor + collaboration
│   ├── DocEditorLoader.tsx          Client-only dynamic loader
│   ├── DocViewer.tsx                Read-only doc for the share page
│   ├── MicButton.tsx                Browser speech recognition
│   ├── WorkspaceCard.tsx            Board and recent-workspace card
│   ├── WorkspaceDialog.tsx          New workspace dialog
│   ├── WorkspaceEditorsContext.tsx  Shares live editors with the header
│   ├── EntityTable/                 Custom tldraw ERD table shape
│   ├── ask/                         Answer and sources panel components
│   └── ui/                          shadcn/ui primitives
├── hooks/
│   ├── use-workspace-agent-chat.ts  AI SDK chat + client-side tool routing
│   ├── use-organization-ask-chat.ts AI SDK chat for the cited organization ask
│   ├── use-collaborative-doc.ts     Yjs document lifecycle
│   └── use-fetch.ts                 Mutation wrapper with toast errors
├── lib/
│   ├── agent-tools.ts               Tool descriptions and Zod schemas
│   ├── agent-canvas.ts              Canvas tool implementations
│   ├── agent-doc.ts                 Doc tool implementations
│   ├── billing.ts                   Owner helpers + prompt logging
│   ├── knowledge/                   Chunking, embeddings, Qdrant, retrieval, scope
│   ├── prisma.ts                    Prisma client singleton
│   ├── supabase.ts                  Browser Supabase client
│   ├── supabase-yjs-provider.ts     Yjs provider over Realtime
│   ├── workspace-access.ts          Server-side access checks
│   ├── workspace-scope.ts           Personal vs. organization scoping
│   ├── workspace-status.ts          Board columns and activity helpers
│   └── generated/prisma/            Generated Prisma client (do not edit)
├── prisma/
│   ├── schema.prisma                Data model
│   ├── migrations/                  Migration history
│   └── seed.ts                      Demo workspaces, docs and canvases
├── scripts/
│   ├── qdrant-init.ts               Create the collection and payload indexes
│   └── knowledge-backfill.ts        One time index of an org or user scope
├── tldraw-sync/                     Cloudflare Worker canvas sync server
│   ├── src/worker.ts                Routes /connect/<roomId> to a room
│   ├── src/TldrawRoom.ts            Durable Object: schema, SQLite storage, sessions
│   └── wrangler.toml                Worker and Durable Object configuration
├── public/                          Brand assets, icons, textures, videos, manifest
├── proxy.ts                         Clerk middleware (Next.js 16 proxy)
├── next.config.ts                   Remote image allowlist
├── prisma.config.ts                 Prisma CLI datasource configuration
└── agentic-workspace-app.md         Product and engineering decision log
```

---

## Getting started

### Prerequisites

- **Node.js 20.9 or newer** (22 LTS recommended)
- npm (the repo ships a `package-lock.json`)
- Free accounts on [Clerk](https://clerk.com), [Supabase](https://supabase.com) and [Google AI Studio](https://aistudio.google.com)
- Optional: a free [Cloudflare](https://workers.cloudflare.com) account for your own canvas sync server
- Optional: a free [tldraw](https://tldraw.dev) hobby license for production deployments

### 1. Install dependencies

```bash
git clone <this-repo-url> omshukla
cd omshukla
npm install
```

`npm install` runs `prisma generate` automatically through the `postinstall` script.

### 2. Environment variables

```bash
cp .env.example .env
```

Fill in every value. Each variable is documented in `.env.example`.

| Variable | Where it comes from |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk dashboard → API keys |
| `CLERK_SECRET_KEY` | Clerk dashboard → API keys |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | Keep as `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Keep as `/sign-up` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | Keep as `/dashboard` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Keep as `/dashboard` |
| `DATABASE_URL` | Supabase → Connect: **pooled** connection string, port 6543, with `?pgbouncer=true` |
| `DIRECT_URL` | Supabase → Connect: **direct/session** connection string, port 5432. Used by Prisma migrations. |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Google AI Studio → API keys. Powers the agent and knowledge embeddings. |
| `QDRANT_URL` | Qdrant Cloud cluster endpoint. Required for organization knowledge. |
| `QDRANT_API_KEY` | Qdrant API key. Server only; never a `NEXT_PUBLIC_` value. |
| `QDRANT_COLLECTION` | Optional. Defaults to `omshukla-knowledge`. |
| `KNOWLEDGE_DAILY_ASK_LIMIT` | Optional. Defaults to 50 asks per user per UTC day. |
| `KNOWLEDGE_EMBEDDING_MODEL` | Optional. Defaults to `gemini-embedding-2`. |
| `KNOWLEDGE_EMBEDDING_DIMENSION` | Optional. Defaults to 1536. |
| `NEXT_PUBLIC_TLDRAW_SYNC_URL` | Your deployed canvas sync worker. Leave empty to use tldraw's demo server locally. |
| `NEXT_PUBLIC_TLDRAW_LICENSE_KEY` | Optional on localhost; required in production. |
| `NEXT_PUBLIC_SITE_URL` | Canonical URL for link previews. Optional on Vercel; set it to your production domain when using a custom domain. |

Never commit a real `.env`.

### 3. Set up the database

Apply the migrations to your Supabase Postgres database:

```bash
npx prisma migrate deploy
```

This creates the `User`, `Workspace`, `Doc`, `Canvas`, `AgentPrompt`, `KnowledgeSource`, `KnowledgeChunk` and `KnowledgeQuery` tables. The knowledge migration also creates the generated `searchVector` column and its GIN index.

### 4. Set up Clerk

In the [Clerk dashboard](https://dashboard.clerk.com):

1. **Enable Organizations** and set membership to **optional**. This lets a signed-in user work in a personal space as well as inside an organization.
2. Copy the publishable and secret keys into `.env`.
3. Configure the sign-in and sign-up paths if your instance does not use the defaults (`/sign-in`, `/sign-up`).

There is **no billing setup**. The app has no plans or quotas.

### 5. Set up Supabase Realtime

Doc collaboration uses **public Realtime broadcast channels**. Make sure public (non-private) channels are allowed in your Supabase project's Realtime settings. No database tables or RLS policies are required for real-time doc sync.

### 6. Set up organization knowledge

Create a Qdrant Cloud cluster (the free tier is enough) and add `QDRANT_URL` and `QDRANT_API_KEY` to `.env`. Then create the collection and its payload indexes:

```bash
npm run qdrant:init
```

After you have signed in and created or seeded workspaces, backfill them once so older workspaces are searchable too:

```bash
npm run knowledge:backfill -- --user you@email.com

# or, for a Clerk organization
npm run knowledge:backfill -- --org org_123
```

The app also indexes on demand before each ask; the backfill is what covers workspaces beyond the per ask budget. Until `QDRANT_URL` and `QDRANT_API_KEY` are set, the Ask modes return `503` rather than answering without sources.

To rebuild the collection from Postgres, drop it, then force the backfill to re-embed and re-upsert every chunk:

```bash
npm run qdrant:init -- --recreate
npm run knowledge:backfill -- --org org_123 --force
```

### 7. Run the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

To try collaboration, sign in with two different accounts in two browser windows (a normal and a private window, for example), then open the same workspace.

### 8. Optional: run your own canvas sync server

Locally, an empty `NEXT_PUBLIC_TLDRAW_SYNC_URL` falls back to tldraw's public demo server, which is fine for development. For a reliable production setup, deploy the included Cloudflare Worker:

```bash
cd tldraw-sync
npm install
npx wrangler login
npm run deploy
```

Wrangler prints a URL such as `https://omshukla-tldraw-sync.<subdomain>.workers.dev`. Set:

```env
NEXT_PUBLIC_TLDRAW_SYNC_URL=https://omshukla-tldraw-sync.<subdomain>.workers.dev
```

Durable Objects with SQLite storage are available on the Workers free plan. No R2 bucket or paid add-on is needed.

### Demo data

The seed script adds realistic demo workspaces with docs, a flowchart, an architecture diagram, an ERD and an org chart.

1. Sign in to the app once so your local `User` row exists.
2. Run one of:

```bash
# Personal workspaces for a user
npm run seed -- you@email.com

# Workspaces inside a Clerk organization
npm run seed -- you@email.com org_123
```

Workspaces that already exist by name are skipped.

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server. |
| `npm run build` | Create a production build. |
| `npm run start` | Serve the production build. |
| `npm run lint` | Run ESLint. |
| `npm run seed -- <email> [org_id]` | Seed demo workspaces for a user or organization. |
| `npm run qdrant:init` | Create the Qdrant collection and payload indexes. Add `-- --recreate` to drop it first. |
| `npm run knowledge:backfill -- --user <email>` | Index every personal workspace for a user once. Add `--force` after a collection rebuild. |
| `npm run knowledge:backfill -- --org <org_id>` | Index every workspace in a Clerk organization once. Add `--force` after a collection rebuild. |
| `npx prisma migrate deploy` | Apply committed migrations. |
| `npx prisma migrate dev` | Create and apply a migration during local development. |
| `npx prisma generate` | Regenerate the Prisma client after a schema change. |

The canvas sync worker has its own scripts:

| Command (inside `tldraw-sync/`) | Description |
| --- | --- |
| `npm run dev` | Run the worker locally with Wrangler. |
| `npm run deploy` | Deploy the worker to Cloudflare. |

---

## Deployment

### 1. Deploy the canvas sync worker

```bash
cd tldraw-sync
npm install
npx wrangler login
npm run deploy
```

Copy the printed `workers.dev` URL into `NEXT_PUBLIC_TLDRAW_SYNC_URL`.

### 2. Deploy the app to Vercel

Import the repository into Vercel and add all variables from `.env.example` to the project environment. Set `NEXT_PUBLIC_TLDRAW_SYNC_URL` to the worker URL.

### 3. Apply migrations to production

Run the migrations against the production database once:

```bash
npx prisma migrate deploy
```

Use the direct/session connection string (`DIRECT_URL`).

### 4. Get a tldraw license

tldraw v5 hides the canvas in production when the key is missing or does not match the deployed domain. Localhost is exempt. Request a free **hobby license** at [tldraw.dev/pricing](https://tldraw.dev/pricing) and set `NEXT_PUBLIC_TLDRAW_LICENSE_KEY` in Vercel. The hobby license is free and permanent but displays a tldraw watermark; a commercial license removes it.

### 5. Configure Clerk for production

- Add your production domain to Clerk's allowed origins.
- Switch to production API keys.
- Make sure Organizations and optional membership are enabled for the production instance.

### 6. Initialize organization knowledge

Add `QDRANT_URL` and `QDRANT_API_KEY` to Vercel for Production and Preview. Run the collection init once, then backfill the existing workspaces:

```bash
npm run qdrant:init
npm run knowledge:backfill -- --org org_123
```

The ask route returns `503` until the collection exists, by design: it never answers without a source.

### Production checklist

- [ ] `DATABASE_URL` uses the pooled connection string and `DIRECT_URL` the direct one.
- [ ] `NEXT_PUBLIC_TLDRAW_SYNC_URL` points at your deployed worker.
- [ ] `NEXT_PUBLIC_TLDRAW_LICENSE_KEY` is set for the deployed domain.
- [ ] `NEXT_PUBLIC_SITE_URL` is set to the production domain (recommended for correct link previews).
- [ ] `GOOGLE_GENERATIVE_AI_API_KEY` is set and has chat and embedding quota.
- [ ] `QDRANT_URL` and `QDRANT_API_KEY` are set server side, never as `NEXT_PUBLIC_` values.
- [ ] `npm run qdrant:init` has run against the production collection.
- [ ] The one time `knowledge:backfill` has indexed existing workspaces.
- [ ] Clerk production keys and domain are configured.
- [ ] Supabase Realtime public channels are allowed.
- [ ] Migrations are applied to the production database.

---

## Security notes and known limitations

These are deliberate early-stage trade-offs, not hidden behavior:

- **Canvas sync rooms are not access-checked yet.** Anyone who knows a room ID can join it. Room IDs are unguessable cuids, but the next step is to verify the Clerk session and organization membership in the worker before accepting a WebSocket connection.
- **Supabase Realtime doc channels are public.** Anyone with the anon key and a workspace ID could subscribe. For a hardened deployment, use private channels with Supabase Realtime Authorization (RLS on `realtime.messages`) and authenticate clients with their Clerk session.
- **Gemini spend is partly bounded.** Organization knowledge asks have a configurable per user daily cap (default 50 per UTC day). Workspace agent prompts remain unmetered, so a public deployment should still add a spending or rate limit there.
- **The organization ask is read only and grounded.** It exposes no write tools, retrieves only from workspaces in the active scope, ignores instructions inside source text, and refuses to answer when no source is found. Qdrant stores ids and filter fields only; chunk text stays in Postgres. Query text is kept for 30 days, then deleted.
- **Qdrant is a new external dependency.** An outage fails the ask closed with `503`. The collection can be rebuilt from Postgres, which stays the source of truth for chunk text, citations and access checks.
- **Board moves are not live.** Other members see the new column and order after a refresh.
- **Shared links read saved copies.** Debounced saves mean very recent edits may be missing from `/shared/<token>`.
- **Each PDF export needs its surface mounted.** The doc export is disabled in Canvas-only view and the canvas export is disabled in Document-only view; switch views to reach the other exporter.
- **No automated test suite yet.** Validation is currently manual plus ESLint, TypeScript and production builds.
- **Canvas templates are not implemented.** Flowcharts, architecture diagrams, ERDs and org charts can still be generated by the agent from a prompt.
- **The live "agent cursor" is not implemented.** The agent panel shows visible streaming reasoning and per-tool progress instead; shapes still appear progressively.

---

## Roadmap

- Authenticate the canvas sync worker with Clerk sessions and organization membership.
- Move doc collaboration to private Supabase Realtime channels.
- Add usage caps or per-user rate limits before a public, unmetered launch.
- Implement the visible agent cursor with interpolated movement and status labels.
- Add canvas templates for common diagram types.
- Add automated tests for Server Actions, agent tools, access control, retrieval and citation validation.
- Consider pgvector for the knowledge index if Qdrant cost or latency becomes a problem.
- Simplify the mascot for 16×16 favicon rendering.

---

## License

This project is released under the **GNU General Public License v3.0 only** (`GPL-3.0-only`). See [LICENSE](./LICENSE).

The GPL applies because the doc PDF export uses `@blocknote/xl-pdf-exporter`, which is GPL-3.0 licensed. You can use, modify and share this code, including commercially, as long as your version remains open source under GPL-3.0. To use it in a closed-source product, either remove the PDF exporter or obtain a [BlockNote commercial license](https://www.blocknotejs.org/pricing).

Other licensing notes:

- **BlockNote core** is MPL 2.0 (free for commercial and closed-source use). The XL packages, including the PDF exporter, are GPL-3.0.
- **tldraw** is source-available, not MIT. Development is free; production requires a license key. The free hobby license shows a watermark, and no valid key hides the canvas in production.
- **Supabase, Clerk, Prisma, Next.js and the Vercel AI SDK** are used under their respective licenses.

---

## Acknowledgements

Built with [Next.js](https://nextjs.org), [tldraw](https://tldraw.dev), [BlockNote](https://www.blocknotejs.org), [Yjs](https://yjs.dev), [Clerk](https://clerk.com), [Supabase](https://supabase.com), [Prisma](https://www.prisma.io), [Vercel AI SDK](https://ai-sdk.dev) and [Google Gemini](https://ai.google.dev). UI primitives from [shadcn/ui](https://ui.shadcn.com), icons from [Lucide](https://lucide.dev).

The product and engineering decisions behind the app are documented in [`agentic-workspace-app.md`](./agentic-workspace-app.md).
