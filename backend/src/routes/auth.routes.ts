import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../common/async-handler";
import { ok } from "../common/http-response";
import { authMiddleware, AuthedRequest } from "../common/auth-middleware";
import { UsersService } from "../services/users.service";
import { AuthService } from "../services/auth.service";

const registerSchema = z.object({
  email: z.string().email("邮箱格式不正确"),
  password: z.string().min(6, "密码长度至少 6 位"),
});

const loginSchema = z.object({
  email: z.string().email("邮箱格式不正确"),
  password: z.string().min(1, "密码不能为空"),
});

const usersService = new UsersService();
const authService = new AuthService(usersService);

export const authRouter = Router();

authRouter.post(
  "/register",
  asyncHandler(async (req, res) => {
    const dto = registerSchema.parse(req.body);
    const data = await authService.register(dto.email, dto.password);
    res.json(ok(data));
  }),
);

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const dto = loginSchema.parse(req.body);
    const data = await authService.login(dto.email, dto.password);
    res.json(ok(data));
  }),
);

authRouter.get(
  "/me",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const authedReq = req as AuthedRequest;
    res.json(ok(authedReq.user));
  }),
);
