// One time backfill. The lazy indexer only touches workspaces its ask can reach; this script
// indexes every workspace in a scope so older ones are searchable too.
//
//   npm run knowledge:backfill -- --org org_123
//   npm run knowledge:backfill -- --user you@email.com
//
// Add --force after dropping the Qdrant collection: unchanged chunks normally reuse their stored
// rows, but a rebuild has to re-embed and re-upsert every point.
import { prisma } from "@/lib/prisma";
import { reindexWorkspaces } from "@/lib/knowledge/indexer";
import { ensureCollection } from "@/lib/knowledge/qdrant";

function argValue(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const orgId = argValue("--org");
  const email = argValue("--user");
  const force = process.argv.includes("--force");

  if (!orgId && !email) {
    console.error(
      "Usage: npm run knowledge:backfill -- --org org_123 | --user you@email.com [--force]"
    );
    process.exitCode = 1;
    return;
  }

  await ensureCollection();

  let where;
  if (orgId) {
    where = { clerkOrgId: orgId };
  } else {
    const user = await prisma.user.findUnique({
      where: { email: email as string },
      select: { id: true },
    });
    if (!user) throw new Error(`No user with email ${email}`);
    where = { clerkOrgId: null, creatorId: user.id };
  }

  const workspaces = await prisma.workspace.findMany({
    where,
    select: { id: true, name: true },
    orderBy: { updatedAt: "desc" },
  });

  console.log(
    `Backfilling ${workspaces.length} workspace(s)${force ? " with a forced rebuild" : ""}...`
  );

  let done = 0;
  for (let index = 0; index < workspaces.length; index += 5) {
    const batch = workspaces.slice(index, index + 5);

    for (const workspace of batch) {
      const result = await reindexWorkspaces([workspace.id], Date.now() + 5 * 60_000, {
        force,
        budgetMs: 5 * 60_000,
      });
      done += 1;
      const warnings = result.warnings.length ? ` (warnings: ${result.warnings.join("; ")})` : "";
      console.log(`${done}/${workspaces.length} ${workspace.name}${warnings}`);
    }
  }

  console.log("Backfill complete.");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
