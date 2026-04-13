import { toSql } from "pgvector";
import { getDataSource } from "../persistence/data-source";
import { EmbeddingService } from "./embedding.service";

export type RagHit = {
  id: string;
  sourcePath: string;
  title: string;
  chunkIndex: number;
  content: string;
  /** pgvector 余弦距离，越小越相似（同文档 pgvector 语义） */
  distance: number;
};

function envFloat(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function envInt(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

/** 同一路径只保留距离最优的一条，减少重复片段 */
function dedupeBySource(hits: RagHit[]): RagHit[] {
  const best = new Map<string, RagHit>();
  for (const h of hits) {
    const cur = best.get(h.sourcePath);
    if (!cur || h.distance < cur.distance) best.set(h.sourcePath, h);
  }
  return [...best.values()].sort((a, b) => a.distance - b.distance);
}

export class RagService {
  constructor(private readonly embedding = new EmbeddingService()) {}

  /**
   * 向量检索：余弦距离排序，取 topK，再去重路径后取前若干条用于拼装。
   */
  async searchSimilar(userQuery: string): Promise<RagHit[]> {
    const topK = envInt("RAG_TOP_K", 8);
    const vec = await this.embedding.embedOne(userQuery);
    const sqlVec = toSql(vec);

    const rows = (await getDataSource().query(
      `SELECT id::text AS id, source_path AS "sourcePath", title, chunk_index AS "chunkIndex", content,
              (embedding <=> $1::vector)::float8 AS distance
       FROM knowledge_chunks
       ORDER BY embedding <=> $1::vector ASC
       LIMIT $2`,
      [sqlVec, Math.max(topK * 2, topK)],
    )) as Array<{
      id: string;
      sourcePath: string;
      title: string;
      chunkIndex: number;
      content: string;
      distance: string | number;
    }>;

    const parsed: RagHit[] = rows.map((r) => ({
      id: r.id,
      sourcePath: r.sourcePath,
      title: r.title,
      chunkIndex: r.chunkIndex,
      content: r.content,
      distance: typeof r.distance === "string" ? parseFloat(r.distance) : r.distance,
    }));

    const deduped = dedupeBySource(parsed);
    return deduped.slice(0, topK);
  }

  /** 最佳命中距离是否足够可信 */
  isRelevant(bestDistance: number): boolean {
    const maxD = envFloat("RAG_MAX_DISTANCE", 0.55);
    return bestDistance <= maxD;
  }
}
