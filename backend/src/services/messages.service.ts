import { Repository } from "typeorm";
import { Message } from "../persistence/entities/message.entity";
import { getDataSource } from "../persistence/data-source";
import { ConversationsService } from "./conversations.service";
import { LlmService } from "./llm.service";

export class MessagesService {
  private get msgRepo(): Repository<Message> {
    return getDataSource().getRepository(Message);
  }

  constructor(
    private readonly conversations: ConversationsService,
    private readonly llm: LlmService,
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

    const replyText = await this.llm.generateReply(history);
    const assistantMsg = await this.msgRepo.save(
      this.msgRepo.create({
        userId,
        conversationId,
        role: "assistant",
        content: replyText,
      }),
    );

    return { userMsg, assistantMsg };
  }
}
