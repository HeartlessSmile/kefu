import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

@Entity({ name: "faqs" })
export class Faq {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "text" })
  question!: string;

  @Column({ type: "text" })
  answer!: string;

  // 高召回优先：先用关键词做最小可用命中，后续可加向量/相似度
  @Column({ type: "text", array: true, default: () => "ARRAY[]::text[]" })
  keywords!: string[];

  @Column({ type: "boolean", default: true })
  enabled!: boolean;

  @Column({ type: "int", default: 0 })
  priority!: number;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamptz" })
  updatedAt!: Date;
}

