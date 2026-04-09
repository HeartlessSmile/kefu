import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../common/async-handler";
import { authMiddleware, AuthedRequest } from "../common/auth-middleware";
import { ok } from "../common/http-response";
import { ConversationsService } from "../services/conversations.service";
import { LlmService } from "../services/llm.service";
import { MessagesService } from "../services/messages.service";

const createConversationSchema = z.object({
  title: z.string().max(120, "标题最多 120 个字符").optional(),
});

const createMessageSchema = z.object({
  content: z.string().min(1, "消息不能为空"),
});

const conversationsService = new ConversationsService();
const messagesService = new MessagesService(conversationsService, new LlmService());

export const conversationsRouter = Router();

conversationsRouter.use(authMiddleware);

conversationsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const authedReq = req as AuthedRequest;
    const dto = createConversationSchema.parse(req.body);
    const data = await conversationsService.create(authedReq.user.userId, dto.title);
    res.json(ok(data));
  }),
);

conversationsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const authedReq = req as AuthedRequest;
    const data = await conversationsService.list(authedReq.user.userId);
    res.json(ok(data));
  }),
);

conversationsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const authedReq = req as AuthedRequest;
    const data = await conversationsService.getForUser(authedReq.user.userId, req.params.id);
    res.json(ok(data));
  }),
);

conversationsRouter.get(
  "/:id/messages",
  asyncHandler(async (req, res) => {
    const authedReq = req as AuthedRequest;
    const data = await messagesService.listForConversation(authedReq.user.userId, req.params.id);
    res.json(ok(data));
  }),
);

conversationsRouter.post(
  "/:id/messages",
  asyncHandler(async (req, res) => {
    const authedReq = req as AuthedRequest;
    const dto = createMessageSchema.parse(req.body);
    const { assistantMsg } = await messagesService.createUserMessageAndReply(
      authedReq.user.userId,
      req.params.id,
      dto.content,
    );
    res.json(ok(assistantMsg));
  }),
);
