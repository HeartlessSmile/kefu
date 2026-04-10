import { AIMessage, BaseMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatOpenAI } from "@langchain/openai";

type SimpleMsg = { role: "user" | "assistant"; content: string };

export class LlmService {
  private llm: ChatOpenAI | null = null;

  private getLlm() {
    if (this.llm) {
      return this.llm;
    }

    const baseURL = process.env.LLM_BASE_URL;
    const apiKey = process.env.LLM_API_KEY;
    const model = process.env.LLM_MODEL ?? "gpt-4o-mini";

    if (!baseURL) throw new Error("LLM_BASE_URL is required");
    if (!apiKey) throw new Error("LLM_API_KEY is required");

    this.llm = new ChatOpenAI({
      model,
      temperature: 0.2,
      configuration: {
        baseURL,
        apiKey,
      },
    });
    return this.llm;
  }

  async generateReply(history: SimpleMsg[]): Promise<string> {
    const messages: BaseMessage[] = [
      new SystemMessage("你是企业客服助手。回答要专业、简洁，必要时给出可执行步骤；遇到缺少信息时先提出澄清问题。"),
      ...history.map((m) => (m.role === "user" ? new HumanMessage(m.content) : new AIMessage(m.content))),
    ];

    const res = await this.getLlm().invoke(messages);
    return res.content?.toString?.() ?? String(res.content);
  }

  /** 迭代1：中等置信 FAQ — 仅依据标准答案改写语气与结构，不引入新事实 */
  async rewriteFaqAnswer(userQuestion: string, standardAnswer: string, history: SimpleMsg[]): Promise<string> {
    const condensed = history
      .slice(-8)
      .map((m) => `${m.role === "user" ? "用户" : "客服"}：${m.content}`)
      .join("\n");

    const messages: BaseMessage[] = [
      new SystemMessage(
        "你是企业客服助手。你只能根据用户提供的「标准答案」组织回复，可进行分段与语气润色，不得添加标准答案之外的事实、链接或承诺。若标准答案不足以覆盖用户问题，请简要说明并建议联系人工客服。",
      ),
      new HumanMessage(
        `对话上下文（节选）：\n${condensed || "（无）"}\n\n用户当前问题：${userQuestion}\n\n标准答案：\n${standardAnswer}\n\n请输出你要发送给用户的最终回复：`,
      ),
    ];

    const res = await this.getLlm().invoke(messages);
    return res.content?.toString?.() ?? String(res.content);
  }
}
