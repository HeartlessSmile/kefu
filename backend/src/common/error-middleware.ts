import { NextFunction, Request, Response } from "express";
import { QueryFailedError } from "typeorm";
import { ZodError } from "zod";
import { fail } from "./http-response";
import { AppError } from "./app-error";

export function errorMiddleware(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof AppError) {
    res.status(error.status).json(fail(error.status, error.message, error.payload));
    return;
  }

  if (error instanceof ZodError) {
    const message = error.issues.map((issue) => issue.message).join("; ");
    res.status(400).json(fail(400, message || "请求参数错误", null));
    return;
  }

  if (error instanceof QueryFailedError) {
    res.status(500).json(fail(500, "数据库操作失败", null));
    return;
  }

  const message = error instanceof Error ? error.message : "服务器内部错误";
  res.status(500).json(fail(500, message, null));
}
