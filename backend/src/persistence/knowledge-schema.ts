import type { DataSource } from "typeorm";

/**
 * 创建 pgvector 扩展与知识库表（迭代2）。
 * 维度需与实际向量一致：OpenAI 常见 1536；讯飞星火 Embedding 为 2560（见 EMBEDDING_DIMENSION）。
 */
export async function ensureKnowledgeSchema(ds: DataSource, embeddingDim: number): Promise<void> {
  const dim = Math.max(1, Math.floor(embeddingDim));
  await ds.query(`CREATE EXTENSION IF NOT EXISTS vector`);

  await ds.query(`
    CREATE TABLE IF NOT EXISTS knowledge_chunks (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      source_path text NOT NULL,
      title text NOT NULL,
      chunk_index int NOT NULL,
      content text NOT NULL,
      file_hash text NOT NULL,
      embedding vector(${dim}) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (source_path, chunk_index)
    );
  `);

  await ds.query(`
    CREATE TABLE IF NOT EXISTS knowledge_indexed_files (
      source_path text PRIMARY KEY,
      content_hash text NOT NULL,
      indexed_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  await ds.query(`CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_source ON knowledge_chunks (source_path)`);

  // 切换 EMBEDDING_PROVIDER / EMBEDDING_DIMENSION 时，表中已是旧 vector(n)，CREATE IF NOT EXISTS 不会升级维度
  const dimRows = (await ds.query(
    `
    SELECT format_type(a.atttypid, a.atttypmod) AS coltype
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname = 'knowledge_chunks'
      AND n.nspname = current_schema()
      AND a.attname = 'embedding'
      AND a.attnum > 0
      AND NOT a.attisdropped
    `,
  )) as Array<{ coltype: string | null }>;
  const coltype = dimRows[0]?.coltype ?? "";
  const m = /\((\d+)\)/.exec(coltype);
  const existingDim = m ? parseInt(m[1]!, 10) : NaN;
  if (Number.isFinite(existingDim) && existingDim !== dim) {
    await ds.query(`TRUNCATE TABLE knowledge_chunks`);
    await ds.query(`TRUNCATE TABLE knowledge_indexed_files`);
    await ds.query(`ALTER TABLE knowledge_chunks DROP COLUMN embedding CASCADE`);
    await ds.query(`ALTER TABLE knowledge_chunks ADD COLUMN embedding vector(${dim}) NOT NULL`);
  }
}
