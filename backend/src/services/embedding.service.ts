import { OpenAIEmbeddings } from "@langchain/openai";
import { XfyunEmbeddingClient } from "./xfyun-embedding.client";

function embeddingProvider(): "openai" | "xfyun" {
  const p = (process.env.EMBEDDING_PROVIDER ?? "openai").toLowerCase().trim();
  if (p === "xfyun" || p === "iflytek" || p === "spark") return "xfyun";
  return "openai";
}

/**
 * LangChain OpenAIEmbeddings：OpenAI 兼容 `/v1/embeddings`
 */
function createOpenAiEmbeddings(): OpenAIEmbeddings {
  const baseURL = process.env.EMBEDDING_BASE_URL?.trim() || process.env.LLM_BASE_URL;
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.EMBEDDING_MODEL ?? "text-embedding-3-small";
  let dimensions: number | undefined;
  if (process.env.EMBEDDING_DIMENSION?.trim()) {
    const n = Number(process.env.EMBEDDING_DIMENSION);
    if (Number.isFinite(n)) dimensions = n;
  }

  if (!baseURL) throw new Error("LLM_BASE_URL（或 EMBEDDING_BASE_URL）为必填");
  if (!apiKey) throw new Error("LLM_API_KEY is required");

  return new OpenAIEmbeddings({
    model,
    apiKey,
    batchSize: 16,
    stripNewLines: false,
    dimensions,
    configuration: {
      baseURL: baseURL.replace(/\/$/, ""),
    },
  });
}

export class EmbeddingService {
  private static openaiInstance: OpenAIEmbeddings | null = null;
  private static xfyunInstance: XfyunEmbeddingClient | null = null;

  private getOpenai(): OpenAIEmbeddings {
    if (!EmbeddingService.openaiInstance) {
      EmbeddingService.openaiInstance = createOpenAiEmbeddings();
    }
    return EmbeddingService.openaiInstance;
  }

  private getXfyun(): XfyunEmbeddingClient {
    if (!EmbeddingService.xfyunInstance) {
      EmbeddingService.xfyunInstance = new XfyunEmbeddingClient();
    }
    return EmbeddingService.xfyunInstance;
  }

  /** 单条查询向量（RAG 检索）：讯飞用 domain=query */
  async embedOne(text: string): Promise<number[]> {
    if (embeddingProvider() === "xfyun") {
      return this.getXfyun().embed(text, "query");
    }
    return this.getOpenai().embedQuery(text);
  }

  /** 批量文档向量（索引）：讯飞用 domain=para，逐条请求（单条 payload 上限约 2K） */
  async embedMany(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    if (embeddingProvider() === "xfyun") {
      const client = this.getXfyun();
      const out: number[][] = [];
      for (const t of texts) {
        out.push(await client.embed(t, "para"));
      }
      return out;
    }
    return this.getOpenai().embedDocuments(texts);
  }
}
