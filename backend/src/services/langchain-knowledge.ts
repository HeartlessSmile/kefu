import { MarkdownTextSplitter } from "@langchain/textsplitters";
import path from "node:path";

export type KnowledgeChunkPiece = {
  title: string;
  sourcePath: string;
  chunkIndex: number;
  text: string;
};

function extractTitle(md: string, fileName: string): string {
  const m = md.match(/^#\s+(.+)$/m);
  if (m) return m[1].trim();
  return fileName.replace(/\.md$/i, "");
}

function envInt(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * 使用 LangChain MarkdownTextSplitter 对单文件切片（优于纯字符规则，兼顾 Markdown 结构）。
 */
export async function splitMarkdownWithLangchain(
  raw: string,
  absFilePath: string,
  knowledgeRoot: string,
): Promise<KnowledgeChunkPiece[]> {
  const rel = path.relative(knowledgeRoot, absFilePath).split(path.sep).join("/");
  const title = extractTitle(raw, path.basename(absFilePath));
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const chunkSize = envInt("KNOWLEDGE_CHUNK_SIZE", 1200);
  const chunkOverlap = envInt("KNOWLEDGE_CHUNK_OVERLAP", 120);

  const splitter = new MarkdownTextSplitter({
    chunkSize,
    chunkOverlap,
  });

  const texts = await splitter.splitText(normalized);
  return texts.map((text, chunkIndex) => ({
    title,
    sourcePath: rel,
    chunkIndex,
    text,
  }));
}
