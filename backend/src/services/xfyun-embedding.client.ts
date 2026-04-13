import crypto from "node:crypto";

/**
 * 讯飞星火「新版 Embedding API」
 * @see https://www.xfyun.cn/doc/spark/Embedding_api.html
 * 鉴权：@see https://www.xfyun.cn/doc/spark/http_url_authentication.html
 *
 * - domain=query：用户问题向量化（检索）
 * - domain=para：知识原文向量化（索引）
 * 返回向量维度为 2560（文档说明）；须设置 EMBEDDING_DIMENSION=2560 并重建向量表/全量索引。
 */

const DEFAULT_HOST = "emb-cn-huabei-1.xf-yun.com";
const DEFAULT_PATH = "/";
const MAX_INPUT_BYTES = 2048;

function rfc1123Date(d = new Date()): string {
  return d.toUTCString();
}

function buildAuthQueryUrl(
  host: string,
  path: string,
  apiKey: string,
  apiSecret: string,
  useSsl: boolean,
): string {
  const date = rfc1123Date();
  const requestLine = `POST ${path} HTTP/1.1`;
  const tmp = `host: ${host}\ndate: ${date}\n${requestLine}`;
  const signature = crypto.createHmac("sha256", apiSecret).update(tmp, "utf8").digest("base64");
  // 须与网关侧解析一致：双引号包裹各字段（见讯飞开放平台 / 参考实现）
  const authorizationOrigin = `api_key="${apiKey}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`;
  const authorization = Buffer.from(authorizationOrigin, "utf8").toString("base64");
  const params = new URLSearchParams({ authorization, date, host });
  const protocol = useSsl ? "https" : "http";
  return `${protocol}://${host}${path}?${params.toString()}`;
}

function truncateUtf8(text: string, maxBytes: number): string {
  const buf = Buffer.from(text, "utf8");
  if (buf.length <= maxBytes) return text;
  let end = maxBytes;
  while (end > 0 && (buf[end] & 0xc0) === 0x80) end--;
  return buf.subarray(0, end).toString("utf8");
}

function decodeEmbeddingVector(b64: string, expectedDim: number): number[] {
  const raw = Buffer.from(b64, "base64");
  if (raw.length === expectedDim * 4) {
    return Array.from(new Float32Array(raw.buffer, raw.byteOffset, expectedDim));
  }
  if (raw.length === expectedDim * 8) {
    return Array.from(new Float64Array(raw.buffer, raw.byteOffset, expectedDim));
  }
  const f32Len = Math.floor(raw.length / 4);
  const f64Len = Math.floor(raw.length / 8);
  throw new Error(
    `讯飞 Embedding：向量字节长度 ${raw.length} 与期望维度 ${expectedDim} 不匹配（Float32 需 ${expectedDim * 4}，Float64 需 ${expectedDim * 8}）；实际可整除为 f32:${f32Len} / f64:${f64Len} 维`,
  );
}

export type XfyunEmbeddingDomain = "query" | "para";

export class XfyunEmbeddingClient {
  private readonly host: string;
  private readonly path: string;
  private readonly useSsl: boolean;
  private readonly appId: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly uid: string;
  private readonly expectedDim: number;

  constructor() {
    const fullUrl = process.env.XFYUN_EMBEDDING_URL?.trim();
    if (fullUrl) {
      let u: URL;
      try {
        u = new URL(fullUrl);
      } catch {
        throw new Error("讯飞 Embedding：XFYUN_EMBEDDING_URL 不是合法 URL");
      }
      this.host = u.hostname;
      let p = u.pathname || DEFAULT_PATH;
      if (!p.startsWith("/")) p = `/${p}`;
      this.path = p === "" ? DEFAULT_PATH : p;
      this.useSsl = u.protocol === "https:";
    } else {
      this.host = (process.env.XFYUN_EMBEDDING_HOST ?? DEFAULT_HOST).trim();
      this.path = (process.env.XFYUN_EMBEDDING_PATH ?? DEFAULT_PATH).trim() || "/";
      this.useSsl = process.env.XFYUN_EMBEDDING_USE_SSL !== "0";
    }
    this.appId = (process.env.XFYUN_EMB_APP_ID ?? process.env.XFYUN_APP_ID ?? "").trim();
    this.apiKey = (process.env.XFYUN_EMB_API_KEY ?? "").trim();
    this.apiSecret = (process.env.XFYUN_EMB_API_SECRET ?? "").trim();
    this.uid = (process.env.XFYUN_EMBEDDING_UID ?? "kefu-agent").trim();
    const d = Number(process.env.EMBEDDING_DIMENSION ?? 2560);
    this.expectedDim = Number.isFinite(d) && d > 0 ? Math.floor(d) : 2560;

    if (!this.appId) throw new Error("讯飞 Embedding：请设置 XFYUN_EMB_APP_ID（或 XFYUN_APP_ID）");
    if (!this.apiKey) throw new Error("讯飞 Embedding：请设置 XFYUN_EMB_API_KEY");
    if (!this.apiSecret) throw new Error("讯飞 Embedding：请设置 XFYUN_EMB_API_SECRET");
  }

  /**
   * 单条文本向量化
   */
  async embed(text: string, domain: XfyunEmbeddingDomain): Promise<number[]> {
    const safe = truncateUtf8(text.trim(), MAX_INPUT_BYTES);
    if (!safe) {
      throw new Error("讯飞 Embedding：文本为空");
    }

    const inner = JSON.stringify({
      messages: [{ content: safe, role: "user" }],
    });
    const payloadText = Buffer.from(inner, "utf8").toString("base64");

    const body = {
      header: {
        app_id: this.appId,
        uid: this.uid,
        status: 3,
      },
      parameter: {
        emb: {
          domain,
          feature: {
            encoding: "utf8",
            compress: "raw",
            format: "plain",
          },
        },
      },
      payload: {
        messages: {
          encoding: "utf8",
          compress: "raw",
          format: "json",
          status: 3,
          text: payloadText,
        },
      },
    };

    const url = buildAuthQueryUrl(this.host, this.path, this.apiKey, this.apiSecret, this.useSsl);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const rawText = await res.text();
    let json: unknown;
    try {
      json = rawText ? JSON.parse(rawText) : null;
    } catch {
      throw new Error(`讯飞 Embedding：响应非 JSON，HTTP ${res.status} ${rawText.slice(0, 400)}`);
    }

    const o = json as Record<string, unknown>;
    const header = o.header as Record<string, unknown> | undefined;
    if (!header) {
      throw new Error(`讯飞 Embedding：响应无 header，body=${rawText.slice(0, 400)}`);
    }
    const codeNum = typeof header.code === "number" ? header.code : Number(header.code);
    if (!Number.isFinite(codeNum) || codeNum !== 0) {
      const msg = header.message ?? "unknown";
      throw new Error(`讯飞 Embedding 失败：code=${String(header.code)} message=${String(msg)}`);
    }

    const payload = o.payload as Record<string, unknown> | undefined;
    const feature = payload?.feature as Record<string, unknown> | undefined;
    const textB64 = feature?.text;
    if (typeof textB64 !== "string" || !textB64) {
      throw new Error(`讯飞 Embedding：响应缺少 payload.feature.text，body=${rawText.slice(0, 500)}`);
    }

    return decodeEmbeddingVector(textB64, this.expectedDim);
  }
}
