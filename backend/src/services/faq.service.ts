import { Repository } from "typeorm";
import { getDataSource } from "../persistence/data-source";
import { Faq } from "../persistence/entities/faq.entity";

export type FaqMatch = {
  faq: Faq;
  // 先用简单分数：命中关键词数量（后续迭代可替换为相似度/向量分数）
  score: number;
  matchedKeywords: string[];
};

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
    enabled?: boolean;
    priority?: number;
  }): Promise<Faq> {
    const faq = this.repo.create({
      question: input.question.trim(),
      answer: input.answer.trim(),
      keywords: (input.keywords ?? []).map((k) => k.trim()).filter(Boolean),
      enabled: input.enabled ?? true,
      priority: input.priority ?? 0,
    });
    return await this.repo.save(faq);
  }

  async match(query: string): Promise<FaqMatch | null> {
    const q = query.trim().toLowerCase();
    if (!q) return null;

    const faqs = await this.repo.find({
      where: { enabled: true },
      order: { priority: "DESC", updatedAt: "DESC" },
      take: 200,
    });

    let best: FaqMatch | null = null;
    for (const faq of faqs) {
      const keywords = (faq.keywords ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean);
      if (keywords.length === 0) continue;

      const matched = keywords.filter((k) => q.includes(k));
      const score = matched.length;
      if (score <= 0) continue;

      if (!best || score > best.score) {
        best = { faq, score, matchedKeywords: matched };
      }
    }

    return best;
  }
}

