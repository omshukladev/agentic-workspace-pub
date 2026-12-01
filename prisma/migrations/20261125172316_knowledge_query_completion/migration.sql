-- AlterTable
ALTER TABLE "KnowledgeQuery" ADD COLUMN     "finishReason" TEXT,
ADD COLUMN     "interrupted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "retried" BOOLEAN NOT NULL DEFAULT false;
