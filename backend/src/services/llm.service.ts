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
}
