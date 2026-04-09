import { Repository } from "typeorm";
import { Conversation } from "../persistence/entities/conversation.entity";
import { getDataSource } from "../persistence/data-source";
import { AppError } from "../common/app-error";

export class ConversationsService {
  private get convRepo(): Repository<Conversation> {
    return getDataSource().getRepository(Conversation);
  }

  async create(userId: string, title?: string) {
    const conv = this.convRepo.create({
      userId,
      title: title?.trim() ? title.trim() : null,
    });
    return this.convRepo.save(conv);
  }

  async list(userId: string) {
    return this.convRepo.find({
      where: { userId },
      order: { updatedAt: "DESC" },
    });
  }

  async getForUser(userId: string, id: string) {
    const conv = await this.convRepo.findOne({ where: { id } });
    if (!conv) throw new AppError(404, "会话不存在");
    if (conv.userId !== userId) throw new AppError(403, "无权限访问该会话");
    return conv;
  }
}
