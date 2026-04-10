import { Repository } from "typeorm";
import { FAQ_GLOBAL_SYNONYMS } from "../config/faq-global-synonyms";
import { getDataSource } from "../persistence/data-source";
import { Faq } from "../persistence/entities/faq.entity";

export type FaqMatch = {
  faq: Faq;
  score: number;
  matchedKeywords: string[];
};

export type RouteDecision = "faq_direct" | "faq_llm_rewrite" | "llm_fallback" | "rag_pending";

export type FaqRouteResult = {
  routeDecision: RouteDecision;
  faq: Faq | null;
  /** 最佳候选综合分 0–1；未过阈值时仍为该候选分数便于观测 */
  score: number;
  matchedKeywords: string[];
  scores: { keyword: number; textSim: number };
};

type Scored = {
  faq: Faq;
  score: number;
  matchedKeywords: string[];
  scores: { keyword: number; textSim: number };
};

function envFloat(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeForSim(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function bigrams(s: string): Set<string> {
  const t = normalizeForSim(s);
  const out = new Set<string>();
  if (t.length < 2) return out;
  for (let i = 0; i < t.length - 1; i++) {
    out.add(t.slice(i, i + 2));
  }
  return out;
}

function jaccardSet(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) {
    if (b.has(x)) inter++;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function bigramSimilarity(a: string, b: string): number {
  const A = bigrams(a);
  const B = bigrams(b);
  if (A.size === 0 && B.size === 0) return normalizeForSim(a).length && normalizeForSim(b).length ? 0 : 1;
  if (A.size === 0 || B.size === 0) return 0;
  return jaccardSet(A, B);
}

function tokenize(s: string): string[] {
  return normalizeForSim(s)
    .replace(/(\p{L}+|\p{N}+)/gu, " $1 ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function tokenJaccard(a: string, b: string): number {
  const A = new Set(tokenize(a));
  const B = new Set(tokenize(b));
  if (A.size === 0 && B.size === 0) return 1;
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const x of A) {
    if (B.has(x)) inter++;
  }
  const union = A.size + B.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** 文本相似度：中英混合下取 bigram 与词级 Jaccard 的较大值，并与答案片段组合 */
function textSimilarity(userQ: string, question: string, answer: string): number {
  const ans = answer.slice(0, 500);
  const qQ = Math.max(bigramSimilarity(userQ, question), tokenJaccard(userQ, question));
  const qA = Math.max(bigramSimilarity(userQ, ans), tokenJaccard(userQ, ans));
  return 0.72 * qQ + 0.28 * qA;
}

function expandQueryForRecall(q: string): string {
  let s = q.toLowerCase().normalize("NFKC");
  for (const [key, aliases] of Object.entries(FAQ_GLOBAL_SYNONYMS)) {
    const k = key.toLowerCase();
    if (s.includes(k)) {
      for (const a of aliases) {
        s += ` ${a.toLowerCase()}`;
      }
    }
  }
  return s;
}

function scoreOne(userQuery: string, expanded: string, faq: Faq): Scored {
  const terms = [...(faq.keywords ?? []), ...(faq.aliases ?? [])]
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  const matched: string[] = [];
  for (const t of terms) {
    if (t && expanded.includes(t)) matched.push(t);
  }
  const uniq = [...new Set(matched)];

  let keywordScore = 0;
  if (terms.length === 0) {
    keywordScore = 0;
  } else {
    keywordScore = Math.min(1, uniq.length / terms.length);
  }

  const textSim = textSimilarity(userQuery, faq.question, faq.answer);

  let combined: number;
  if (terms.length === 0) {
    combined = textSim;
  } else {
    combined = 0.48 * keywordScore + 0.52 * textSim;
  }

  return {
    faq,
    score: combined,
    matchedKeywords: uniq,
    scores: { keyword: keywordScore, textSim },
  };
}

export class FaqService {
  private get repo(): Repository<Faq> {
    return getDataSource().getRepository(Faq);
  }

  async list(filter?: { enabled?: boolean; q?: string }) {
    const qb = this.repo
      .createQueryBuilder("f")
      .orderBy("f.priority", "DESC")
      .addOrderBy("f.updatedAt", "DESC");

    if (filter?.enabled !== undefined) {
      qb.andWhere("f.enabled = :enabled", { enabled: filter.enabled });
    }
    if (filter?.q && filter.q.trim()) {
      qb.andWhere("(f.question ILIKE :q OR f.answer ILIKE :q)", { q: `%${filter.q.trim()}%` });
    }

    return await qb.getMany();
  }

  async create(input: {
    question: string;
    answer: string;
    keywords?: string[];
    aliases?: string[];
    enabled?: boolean;
    priority?: number;
  }): Promise<Faq> {
    const faq = this.repo.create({
      question: input.question.trim(),
      answer: input.answer.trim(),
      keywords: (input.keywords ?? []).map((k) => k.trim()).filter(Boolean),
      aliases: (input.aliases ?? []).map((k) => k.trim()).filter(Boolean),
      enabled: input.enabled ?? true,
      priority: input.priority ?? 0,
    });
    return await this.repo.save(faq);
  }

  async update(
    id: string,
    patch: Partial<{
      question: string;
      answer: string;
      keywords: string[];
      aliases: string[];
      enabled: boolean;
      priority: number;
    }>,
  ): Promise<Faq | null> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) return null;
    if (patch.question !== undefined) row.question = patch.question.trim();
    if (patch.answer !== undefined) row.answer = patch.answer.trim();
    if (patch.keywords !== undefined) row.keywords = patch.keywords.map((k) => k.trim()).filter(Boolean);
    if (patch.aliases !== undefined) row.aliases = patch.aliases.map((k) => k.trim()).filter(Boolean);
    if (patch.enabled !== undefined) row.enabled = patch.enabled;
    if (patch.priority !== undefined) row.priority = patch.priority;
    return await this.repo.save(row);
  }

  async importMany(
    items: Array<{
      question: string;
      answer: string;
      keywords?: string[];
      aliases?: string[];
      enabled?: boolean;
      priority?: number;
    }>,
  ): Promise<{ created: number }> {
    let created = 0;
    for (const it of items) {
      await this.create(it);
      created++;
    }
    return { created };
  }

  /**
   * 兼容旧调用：命中 FAQ 路由（含直出/改写）时返回候选，否则 null。
   */
  async match(query: string): Promise<FaqMatch | null> {
    const res = await this.routeQuery(query);
    if (res.routeDecision === "llm_fallback" || !res.faq) return null;
    return {
      faq: res.faq,
      score: res.score,
      matchedKeywords: res.matchedKeywords,
    };
  }

  /**
   * 迭代1：多路召回 + 阈值分层 + 冲突按 priority / updatedAt 决策
   */
  /**
   * 处理用户查询路由，根据匹配度决定返回FAQ或使用LLM回退
   * @param rawQuery - 原始用户查询字符串
   * @returns Promise<FaqRouteResult> - 包含路由决策、匹配的FAQ、分数和关键字等信息的对象
   */
  async routeQuery(rawQuery: string): Promise<FaqRouteResult> {
    // 去除用户输入的前后空格
    const userQuery = rawQuery.trim();
    // 如果查询为空，直接返回LLM回退结果
    if (!userQuery) {
      return {
        routeDecision: "llm_fallback",
        faq: null,
        score: 0,
        matchedKeywords: [],
        scores: { keyword: 0, textSim: 0 },
      };
    }

    // 获取并验证直接匹配和重写匹配的阈值
    let directTh = envFloat("FAQ_SCORE_DIRECT", 0.62);
    let rewriteTh = envFloat("FAQ_SCORE_REWRITE", 0.38);
    directTh = Math.max(0, Math.min(1, directTh)); // 确保阈值在0-1之间
    rewriteTh = Math.max(0, Math.min(1, rewriteTh));
    // 确保重写阈值小于直接匹配阈值
    if (rewriteTh >= directTh) {
      rewriteTh = Math.max(0, directTh - 0.05);
    }

    // 扩展查询以提高召回率
    const expanded = expandQueryForRecall(userQuery);

    // 从数据库获取启用的FAQ列表，按优先级和更新时间排序
    const list = await this.repo.find({
      where: { enabled: true },
      order: { priority: "DESC", updatedAt: "DESC" },
      take: 200,
    });

    // 对每个FAQ进行评分
    const scored: Scored[] = list.map((f) => scoreOne(userQuery, expanded, f));
    // 按分数、优先级和更新时间排序
    scored.sort((a, b) => {
      const ds = b.score - a.score;
      if (Math.abs(ds) > 1e-9) return ds;
      const dp = b.faq.priority - a.faq.priority;
      if (dp !== 0) return dp;
      return new Date(b.faq.updatedAt).getTime() - new Date(a.faq.updatedAt).getTime();
    });

    // 获取得分最高的FAQ
    const best = scored[0];

    // 如果没有匹配的FAQ或分数低于重写阈值，返回LLM回退
    if (!best || best.score < rewriteTh) {
      return {
        routeDecision: "llm_fallback",
        faq: null,
        score: best?.score ?? 0,
        matchedKeywords: best?.matchedKeywords ?? [],
        scores: best?.scores ?? { keyword: 0, textSim: 0 },
      };
    }

    // 如果分数高于直接匹配阈值，直接返回FAQ
    if (best.score >= directTh) {
      return {
        routeDecision: "faq_direct",
        faq: best.faq,
        score: best.score,
        matchedKeywords: best.matchedKeywords,
        scores: best.scores,
      };
    }

    // 否则返回需要LLM重写的FAQ
    return {
      routeDecision: "faq_llm_rewrite",
      faq: best.faq,
      score: best.score,
      matchedKeywords: best.matchedKeywords,
      scores: best.scores,
    };
  }
}
