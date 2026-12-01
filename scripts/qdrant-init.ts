// Creates the knowledge collection and its payload indexes. Run once before the first ask:
//
//   npm run qdrant:init
//   npm run qdrant:init -- --recreate   (drops the collection first; pair with the backfill)
import { knowledgeConfig } from "@/lib/knowledge/config";
import { deleteCollection, ensureCollection, healthCheck } from "@/lib/knowledge/qdrant";

async function main() {
  const recreate = process.argv.includes("--recreate");

  if (recreate) {
    try {
      await deleteCollection();
      console.log("Deleted the existing collection.");
    } catch {
      console.log("No collection to delete.");
    }
  }

  await ensureCollection();
  await healthCheck();

  const config = knowledgeConfig();
  console.log(
    `Qdrant collection "${config.collection}" is ready (${config.embeddingDimension} dimensions, cosine).`
  );

  if (recreate) {
    console.log(
      "The collection is empty. Run the backfill with --force to re-embed every workspace, for example:\n" +
        "  npm run knowledge:backfill -- --org org_123 --force"
    );
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
