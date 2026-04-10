import { Column, CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn } from "typeorm";
import { Conversation } from "./conversation.entity";
import { User } from "./user.entity";

export type MessageRole = "user" | "assistant";
export type MessageSource = "faq" | "rag" | "llm";

@Entity({ name: "messages" })
export class Message {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid" })
  conversationId!: string;

  @ManyToOne(() => Conversation, (c) => c.messages, { onDelete: "CASCADE" })
  conversation!: Conversation;

  @Column({ type: "uuid" })
  userId!: string;

  @ManyToOne(() => User, (u) => u.messages, { onDelete: "CASCADE" })
  user!: User;

  @Column({ type: "text" })
  role!: MessageRole;

  @Column({ type: "text" })
  content!: string;

  // 用于 RAG/FAQ 路由可观测：不影响现有消息结构，后续可扩展
  @Column({ type: "text", nullable: true })
  source!: MessageSource | null;

  @Column({ type: "uuid", nullable: true })
  faqId!: string | null;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;
}

