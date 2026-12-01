-- CreateEnum
CREATE TYPE "KnowledgeSourceType" AS ENUM ('DOC', 'CANVAS', 'WORKSPACE');

-- CreateEnum
CREATE TYPE "KnowledgeSourceStatus" AS ENUM ('PENDING', 'INDEXING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "KnowledgeChunkType" AS ENUM ('DOC_BLOCK', 'CANVAS_SHAPE', 'WORKSPACE_SUMMARY');

-- CreateTable
CREATE TABLE "KnowledgeSource" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "sourceType" "KnowledgeSourceType" NOT NULL,
    "contentHash" TEXT NOT NULL DEFAULT '',
    "status" "KnowledgeSourceStatus" NOT NULL DEFAULT 'PENDING',
    "lastIndexedAt" TIMESTAMP(3),
    "chunkCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeChunk" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "chunkType" "KnowledgeChunkType" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL DEFAULT 0,
    "content" TEXT NOT NULL,
    "qdrantPointId" TEXT NOT NULL,
    "embeddingModel" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "tokenCount" INTEGER,
    "metadata" JSONB,
    "searchVector" tsvector GENERATED ALWAYS AS (to_tsvector('simple', "content")) STORED,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeQuery" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "scopeWorkspaceIds" JSONB NOT NULL,
    "retrievedChunkIds" JSONB NOT NULL,
    "latencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeQuery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KnowledgeSource_status_idx" ON "KnowledgeSource"("status");

-- CreateIndex
CREATE INDEX "KnowledgeSource_workspaceId_idx" ON "KnowledgeSource"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeSource_workspaceId_sourceType_key" ON "KnowledgeSource"("workspaceId", "sourceType");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeChunk_qdrantPointId_key" ON "KnowledgeChunk"("qdrantPointId");

-- CreateIndex
CREATE INDEX "KnowledgeChunk_workspaceId_idx" ON "KnowledgeChunk"("workspaceId");

-- CreateIndex
CREATE INDEX "KnowledgeChunk_chunkType_idx" ON "KnowledgeChunk"("chunkType");

-- CreateIndex
CREATE INDEX "KnowledgeChunk_searchVector_idx" ON "KnowledgeChunk" USING GIN ("searchVector" tsvector_ops);

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeChunk_workspaceId_chunkType_sourceId_chunkIndex_key" ON "KnowledgeChunk"("workspaceId", "chunkType", "sourceId", "chunkIndex");

-- CreateIndex
CREATE INDEX "KnowledgeQuery_userId_createdAt_idx" ON "KnowledgeQuery"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "KnowledgeQuery_createdAt_idx" ON "KnowledgeQuery"("createdAt");

-- AddForeignKey
ALTER TABLE "KnowledgeSource" ADD CONSTRAINT "KnowledgeSource_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeChunk" ADD CONSTRAINT "KnowledgeChunk_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeQuery" ADD CONSTRAINT "KnowledgeQuery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
