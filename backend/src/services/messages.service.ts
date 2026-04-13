import { Repository } from "typeorm";
import { Message } from "../persistence/entities/message.entity";
import { getDataSource } from "../persistence/data-source";
import { ConversationsService } from "./conversations.service";
import { FaqService } from "./faq.service";
import { LlmService } from "./llm.service";
import { RagService } from "./rag.service";

export class MessagesService {
  private get msgRepo(): Repository<Message> {
    return getDataSource().getRepository(Message);
  }

  constructor(
    private readonly conversations: ConversationsService,
    private readonly llm: LlmService,
    private readonly faq: FaqService = new FaqService(),
    private readonly rag: RagService = new RagService(),
  ) {}

  async listForConversation(userId: string, conversationId: string) {
    await this.conversations.getForUser(userId, conversationId);
    return this.msgRepo.find({
      where: { conversationId, userId },
      order: { createdAt: "ASC" },
    });
  }

  async createUserMessageAndReply(userId: string, conversationId: string, content: string) {
    await this.conversations.getForUser(userId, conversationId);
    const trimmed = content.trim();

    const userMsg = await this.msgRepo.save(
      this.msgRepo.create({
        userId,
        conversationId,
        role: "user",
        content: trimmed,
      }),
    );

    const historyEntities = await this.msgRepo.find({
      where: { conversationId, userId },
      order: { createdAt: "ASC" },
      take: 20,
    });

    const history = historyEntities.map((m) => ({ role: m.role, content: m.content })) as Array<{
      role: "user" | "assistant";
      content: string;
    }>;

    // 迭代1 FAQ → 迭代2 RAG → 纯 LLM
    const route = await this.faq.routeQuery(trimmed);

    let replyText: string;
    let routeSource: "faq" | "rag" | "llm";
    let routeDecision: string = route.routeDecision;
    let ragRefsJson: string | null = null;

    if (route.routeDecision === "faq_direct" && route.faq) {
      replyText = route.faq.answer;
      routeSource = "faq";
    } else if (route.routeDecision === "faq_llm_rewrite" && route.faq) {
      replyText = await this.llm.rewriteFaqAnswer(trimmed, route.faq.answer, history);
      routeSource = "faq";
    } else {
      const hits = await this.rag.searchSimilar(trimmed);
      const bestDist = hits[0]?.distance ?? Number.POSITIVE_INFINITY;
      const ragOk = hits.length > 0 && this.rag.isRelevant(bestDist);

      if (ragOk) {
        const evidence = hits.map((h) => ({
          title: h.title,
          sourcePath: h.sourcePath,
          content: h.content,
        }));
        replyText = await this.llm.generateRagReply(trimmed, history, evidence);
        routeSource = "rag";
        routeDecision = "rag";
        ragRefsJson = JSON.stringify({
          faqRoute: {
            routeDecision: route.routeDecision,
            faqScore: route.score,
            faqKeywordScore: route.scores.keyword,
            faqTextSim: route.scores.textSim,
          },
          chunks: hits.map((h) => ({
            sourcePath: h.sourcePath,
            title: h.title,
            chunkIndex: h.chunkIndex,
            distance: h.distance,
          })),
        });
      } else {
        replyText = await this.llm.generateReply(history);
        routeSource = "llm";
        routeDecision = "llm_fallback";
        ragRefsJson = JSON.stringify({
          faqRoute: {
            routeDecision: route.routeDecision,
            faqScore: route.score,
            faqKeywordScore: route.scores.keyword,
            faqTextSim: route.scores.textSim,
          },
          ragAttempt: {
            bestDistance: hits[0]?.distance ?? null,
            hitCount: hits.length,
          },
        });
      }
    }

    const faqId = route.faq?.id ?? null;

    console.info("[chat.route]", {
      userId,
      conversationId,
      source: routeSource,
      routeDecision,
      faqId,
      faqScore: route.score,
      faqKeywordScore: route.scores.keyword,
      faqTextSim: route.scores.textSim,
    });

    const assistantMsg = await this.msgRepo.save(
      this.msgRepo.create({
        userId,
        conversationId,
        role: "assistant",
        content: replyText,
        source: routeSource,
        faqId,
        faqScore: route.score,
        routeDecision,
        ragRefs: ragRefsJson,
      }),
    );

    return { userMsg, assistantMsg };
  }
}
