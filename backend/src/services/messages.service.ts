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

    // Iteration0：先走 FAQ 高召回命中（关键词），未命中再走 LLM（后续迭代再接 RAG）
    const faqMatch = await this.faq.match(trimmed);
    const routeSource = faqMatch ? "faq" : "llm";
    const replyText = faqMatch ? faqMatch.faq.answer : await this.llm.generateReply(history);

    console.info("[chat.route]", {
      userId,
      conversationId,
      source: routeSource,
      faqId: faqMatch?.faq.id ?? null,
      faqScore: faqMatch?.score ?? null,
    });
    const assistantMsg = await this.msgRepo.save(
      this.msgRepo.create({
        userId,
        conversationId,
        role: "assistant",
        content: replyText,
        source: routeSource,
        faqId: faqMatch?.faq.id ?? null,
      }),
    );

    return { userMsg, assistantMsg };
  }
}
