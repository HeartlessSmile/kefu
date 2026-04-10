import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../common/async-handler";
import { authMiddleware } from "../common/auth-middleware";
import { AppError } from "../common/app-error";
import { ok } from "../common/http-response";
import { FaqService } from "../services/faq.service";

const createFaqSchema = z.object({
  question: z.string().min(1, "问题不能为空"),
  answer: z.string().min(1, "答案不能为空"),
  keywords: z.array(z.string().min(1)).default([]),
  aliases: z.array(z.string().min(1)).optional(),
  enabled: z.boolean().optional(),
  priority: z.number().int().optional(),
});

const patchFaqSchema = createFaqSchema.partial();

const importFaqsSchema = z.object({
  items: z.array(createFaqSchema).min(1, "至少一条"),
});

const listFaqSchema = z.object({
  enabled: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  q: z.string().optional(),
});

const faqService = new FaqService();

export const faqsRouter = Router();
faqsRouter.use(authMiddleware);

// 创建 FAQ（内测最小能力）
faqsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const dto = createFaqSchema.parse(req.body);
    const data = await faqService.create({
      question: dto.question,
      answer: dto.answer,
      keywords: dto.keywords,
      aliases: dto.aliases,
      enabled: dto.enabled,
      priority: dto.priority,
    });
    res.json(ok(data));
  }),
);

// 列表（便于校验录入是否生效；后续可加分页）
faqsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const { enabled, q } = listFaqSchema.parse(req.query);
    const data = await faqService.list({ enabled, q });
    res.json(ok(data));
  }),
);

faqsRouter.post(
  "/import",
  asyncHandler(async (req, res) => {
    const dto = importFaqsSchema.parse(req.body);
    const data = await faqService.importMany(dto.items);
    res.json(ok(data));
  }),
);

faqsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const dto = patchFaqSchema.parse(req.body);
    const data = await faqService.update(req.params.id, dto);
    if (!data) {
      throw new AppError(404, "FAQ 不存在");
    }
    res.json(ok(data));
  }),
);

