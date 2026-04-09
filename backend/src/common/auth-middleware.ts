import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { AppError } from "./app-error";

type JwtPayload = { sub: string; email: string };

export type AuthedRequest = Request & {
  user: { userId: string; email: string };
};

export function authMiddleware(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.header("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    next(new AppError(401, "未登录或 token 无效"));
    return;
  }

  const token = authHeader.slice("Bearer ".length);
  const secret = process.env.JWT_SECRET ?? "dev_secret_change_me";

  try {
    const payload = jwt.verify(token, secret) as JwtPayload;
    (req as AuthedRequest).user = {
      userId: payload.sub,
      email: payload.email,
    };
    next();
  } catch {
    next(new AppError(401, "未登录或 token 无效"));
  }
}
