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

  /** FAQ 综合置信度 0–1（迭代1 阈值分层可观测） */
  @Column({ type: "double precision", nullable: true })
  faqScore!: number | null;

  /** 路由决策：faq_direct / faq_llm_rewrite / rag / llm_fallback … */
  @Column({ type: "text", nullable: true })
  routeDecision!: string | null;

  /** RAG 证据溯源 JSON：chunks 列表、距离等 */
  @Column({ type: "text", nullable: true })
  ragRefs!: string | null;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;
}

