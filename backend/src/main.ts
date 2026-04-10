import "reflect-metadata";
import dotenv from "dotenv";
import cors from "cors";
import express from "express";
import { authRouter } from "./routes/auth.routes";
import { conversationsRouter } from "./routes/conversations.routes";
import { faqsRouter } from "./routes/faqs.routes";
import { initDataSource } from "./persistence/data-source";
import { errorMiddleware } from "./common/error-middleware";

async function bootstrap() {
  dotenv.config({ path: "../.env" });
  dotenv.config();
  await initDataSource();
  console.log("[startup] DB connected");

  const app = express();
  const frontendOrigin = process.env.FRONTEND_ORIGIN ?? "http://localhost:4000";
  const port = Number(process.env.PORT ?? 4001);

  app.use(
    cors({
      origin: frontendOrigin,
      credentials: false,
    }),
  );
  app.use(express.json());

  app.use("/auth", authRouter);
  app.use("/conversations", conversationsRouter);
  app.use("/faqs", faqsRouter);
  app.use(errorMiddleware);

  app.listen(port, () => {
    console.log(`[startup] Server listening on :${port}`);
  });
}

bootstrap().catch((error) => {
  console.error("[startup] Bootstrap failed:", error);
  process.exit(1);
});

