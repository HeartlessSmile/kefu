import "reflect-metadata";
import path from "node:path";
import dotenv from "dotenv";
import { initDataSource } from "../persistence/data-source";
import { KnowledgeIndexService } from "../services/knowledge-index.service";

dotenv.config({ path: path.join(process.cwd(), "../.env") });
dotenv.config({ path: path.join(process.cwd(), ".env") });

async function main() {
  const full = process.argv.includes("--full");
  await initDataSource();
  const svc = new KnowledgeIndexService();
  const r = await svc.run({ full });
  console.log("[index:knowledge]", full ? "full" : "incremental", r);
  process.exit(0);
}

main().catch((e) => {
  console.error("[index:knowledge] failed:", e);
  process.exit(1);
});
