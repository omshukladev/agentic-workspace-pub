import { prisma } from "@/lib/prisma";
import { knowledgeConfig } from "./config";

function utcMidnight(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function nextUtcMidnight(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

export async function askUsage(userId: string) {
  const config = knowledgeConfig();
  const now = new Date();
  const used = await prisma.knowledgeQuery.count({
    where: { userId, createdAt: { gte: utcMidnight(now) } },
  });

  return {
    allowed: used < config.dailyAskLimit,
    used,
    limit: config.dailyAskLimit,
    resetAt: nextUtcMidnight(now),
  };
}

let lastCleanupAt = 0;

// Opportunistic retention: at most once per hour per process. A daily Vercel Cron is the
// fallback if a low traffic deployment leaves the table growing.
export function cleanupOldQueries() {
  const config = knowledgeConfig();
  if (Date.now() - lastCleanupAt < config.cleanupIntervalMs) return;
  lastCleanupAt = Date.now();

  const cutoff = new Date(Date.now() - config.queryRetentionDays * 24 * 60 * 60 * 1000);
  void prisma.knowledgeQuery
    .deleteMany({ where: { createdAt: { lt: cutoff } } })
    .catch(() => undefined);
}
