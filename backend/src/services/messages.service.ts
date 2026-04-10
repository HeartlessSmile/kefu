import { Repository } from "typeorm";
import { Message } from "../persistence/entities/message.entity";
import { getDataSource } from "../persistence/data-source";
import { ConversationsService } from "./conversations.service";
import { FaqService } from "./faq.service";
import { LlmService } from "./llm.service";

export class MessagesService {
  private get msgRepo(): Repository<Message> {
    return getDataSource().getRepository(Message);
  }

  constructor(
    private readonly conversations: ConversationsService,
    private readonly llm: LlmService,
    private readonly faq: FaqService = new FaqService(),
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

    // 迭代1：FAQ 多路召回 + 阈值分层（直出 / LLM 改写 / 回落 LLM；低分 RAG 在后续迭代接入）
    const route = await this.faq.routeQuery(trimmed);

    let replyText: string;
    let routeSource: "faq" | "llm";
    if (route.routeDecision === "faq_direct" && route.faq) {
      replyText = route.faq.answer;
      routeSource = "faq";
    } else if (route.routeDecision === "faq_llm_rewrite" && route.faq) {
      replyText = await this.llm.rewriteFaqAnswer(trimmed, route.faq.answer, history);
      routeSource = "faq";
    } else {
      replyText = await this.llm.generateReply(history);
      routeSource = "llm";
    }

    const faqId = route.faq?.id ?? null;

    console.info("[chat.route]", {
      userId,
      conversationId,
      source: routeSource,
      routeDecision: route.routeDecision,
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
        routeDecision: route.routeDecision,
      }),
    );

    return { userMsg, assistantMsg };
  }
}
