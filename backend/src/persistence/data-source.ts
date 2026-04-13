import { DataSource } from "typeorm";
import { Conversation } from "./entities/conversation.entity";
import { Faq } from "./entities/faq.entity";
import { Message } from "./entities/message.entity";
import { User } from "./entities/user.entity";
import { ensureKnowledgeSchema } from "./knowledge-schema";

let dataSource: DataSource | null = null;

export function getDataSource() {
  if (!dataSource) {
    throw new Error("DataSource not initialized");
  }
  return dataSource;
}

export async function initDataSource() {
  if (dataSource?.isInitialized) {
    return dataSource;
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is required");
  }

  dataSource = new DataSource({
    type: "postgres",
    url,
    entities: [User, Conversation, Message, Faq],
    synchronize: true,
  });

  await dataSource.initialize();

  const p = (process.env.EMBEDDING_PROVIDER ?? "openai").toLowerCase().trim();
  const defaultDim = p === "xfyun" || p === "iflytek" || p === "spark" ? 2560 : 1536;
  const embedDim = Number(process.env.EMBEDDING_DIMENSION ?? defaultDim);
  await ensureKnowledgeSchema(dataSource, Number.isFinite(embedDim) ? embedDim : defaultDim);

  return dataSource;
}
