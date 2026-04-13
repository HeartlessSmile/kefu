import crypto from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { toSql } from "pgvector";
import { getDataSource } from "../persistence/data-source";
import { EmbeddingService } from "./embedding.service";
import { splitMarkdownWithLangchain } from "./langchain-knowledge";

function resolveKnowledgeDir(): string {
  if (process.env.KNOWLEDGE_DIR && process.env.KNOWLEDGE_DIR.trim()) {
    return path.resolve(process.env.KNOWLEDGE_DIR.trim());
  }
  const atCwd = path.resolve(process.cwd(), "knowledge");
  const parentOfCwd = path.resolve(process.cwd(), "..", "knowledge");
  if (existsSync(atCwd)) return atCwd;
  if (existsSync(parentOfCwd)) return parentOfCwd;
  return parentOfCwd;
}

async function walkMarkdownFiles(root: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(d: string) {
    let names: string[];
    try {
      names = await fs.readdir(d);
    } catch {
      return;
    }
    for (const name of names) {
      const p = path.join(d, name);
      const st = await fs.stat(p).catch(() => null);
      if (!st) continue;
      if (st.isDirectory()) await walk(p);
      else if (st.isFile() && name.toLowerCase().endsWith(".md")) out.push(p);
    }
  }
  await walk(root);
  return out;
}

export class KnowledgeIndexService {
  constructor(private readonly embedding = new EmbeddingService()) {}

  async run(options: { full: boolean }): Promise<{ indexedFiles: number; chunks: number }> {
    const root = resolveKnowledgeDir();
    await fs.mkdir(root, { recursive: true });

    const ds = getDataSource();
    if (options.full) {
      await ds.query(`TRUNCATE TABLE knowledge_chunks`);
      await ds.query(`TRUNCATE TABLE knowledge_indexed_files`);
    }

    const files = await walkMarkdownFiles(root);
    const relSet = new Set(files.map((f) => path.relative(root, f).split(path.sep).join("/")));

    if (!options.full) {
      const orphanRows = (await ds.query(
        `SELECT DISTINCT source_path AS p FROM knowledge_chunks`,
      )) as Array<{ p: string }>;
      for (const { p } of orphanRows) {
        if (!relSet.has(p)) {
          await ds.query(`DELETE FROM knowledge_chunks WHERE source_path = $1`, [p]);
          await ds.query(`DELETE FROM knowledge_indexed_files WHERE source_path = $1`, [p]);
        }
      }
    }

    let totalChunks = 0;
    let indexedFiles = 0;

    for (const abs of files) {
      const raw = await fs.readFile(abs, "utf8");
      const fileHash = crypto.createHash("sha256").update(raw).digest("hex");
      const rel = path.relative(root, abs).split(path.sep).join("/");

      if (!options.full) {
        const row = (await ds.query(`SELECT content_hash FROM knowledge_indexed_files WHERE source_path = $1`, [
          rel,
        ])) as Array<{ content_hash: string }>;
        if (row[0]?.content_hash === fileHash) {
          continue;
        }
      }

      await ds.query(`DELETE FROM knowledge_chunks WHERE source_path = $1`, [rel]);

      const pieces = await splitMarkdownWithLangchain(raw, abs, root);
      if (pieces.length === 0) {
        await ds.query(
          `INSERT INTO knowledge_indexed_files (source_path, content_hash) VALUES ($1, $2)
           ON CONFLICT (source_path) DO UPDATE SET content_hash = EXCLUDED.content_hash, indexed_at = now()`,
          [rel, fileHash],
        );
        indexedFiles++;
        continue;
      }

      const texts = pieces.map((p) => p.text);
      const vectors = await this.embedding.embedMany(texts);

      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        const emb = vectors[i];
        const sqlVec = toSql(emb);
        await ds.query(
          `INSERT INTO knowledge_chunks (source_path, title, chunk_index, content, file_hash, embedding)
           VALUES ($1, $2, $3, $4, $5, $6::vector)`,
          [rel, p.title, p.chunkIndex, p.text, fileHash, sqlVec],
        );
        totalChunks++;
      }

      await ds.query(
        `INSERT INTO knowledge_indexed_files (source_path, content_hash) VALUES ($1, $2)
         ON CONFLICT (source_path) DO UPDATE SET content_hash = EXCLUDED.content_hash, indexed_at = now()`,
        [rel, fileHash],
      );
      indexedFiles++;
    }

    return { indexedFiles, chunks: totalChunks };
  }
}
