import { history, request, useParams } from "umi";
import { Button, Card, Input, List, Space, Typography } from "antd";
import { useEffect, useRef, useState } from "react";

type MessageRole = "user" | "assistant";
type Msg = {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: string;
};

export default function ChatPage() {
  const params = useParams();
  const conversationId = String(params.id);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  async function load() {
    const res = await request<Msg[]>(`/api/conversations/${conversationId}/messages`);
    setMessages(res);
    queueMicrotask(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }));
  }

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      history.push("/login");
      return;
    }
    load();
  }, [conversationId]);

  async function send() {
    const content = text.trim();
    if (!content) return;
    setText("");
    setSending(true);
    const tempUserMsgId =
      (globalThis.crypto && "randomUUID" in globalThis.crypto && globalThis.crypto.randomUUID()) || `tmp_${Date.now()}`;
    const tempUserMsg: Msg = {
      id: tempUserMsgId,
      role: "user",
      content,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    queueMicrotask(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }));
    try {
      const res = await request<any>(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        data: { content },
      });
      const assistant: Msg = res && typeof res === "object" && "data" in res ? (res.data as Msg) : (res as Msg);
      setMessages((prev) => [...prev, assistant]);
      queueMicrotask(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }));
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== tempUserMsgId));
      setText(content);
      throw e;
    } finally {
      setSending(false);
    }
  }

  return (
    <div style={{ maxWidth: 840, margin: "32px auto" }}>
      <Space direction="vertical" style={{ width: "100%" }} size={16}>
        <Space>
          <Button onClick={() => history.push("/conversations")}>返回会话列表</Button>
        </Space>

        <Card title="聊天">
          <List
            dataSource={messages}
            renderItem={(m) => (
              <List.Item>
                <div
                  style={{
                    width: "100%",
                    display: "flex",
                    justifyContent: m.role === "user" ? "flex-end" : "flex-start",
                  }}
                >
                  <div style={{ maxWidth: "75%" }}>
                    <div
                      style={{
                        background: m.role === "user" ? "#e6f4ff" : "#f5f5f5",
                        border: "1px solid",
                        borderColor: m.role === "user" ? "#91caff" : "#d9d9d9",
                        borderRadius: 12,
                        padding: "10px 12px",
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                      }}
                    >
                      {m.content}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: m.role === "user" ? "flex-end" : "flex-start",
                        marginTop: 6,
                      }}
                    >
                      <Typography.Text type="secondary">
                        {new Date(m.createdAt).toLocaleString()}
                      </Typography.Text>
                    </div>
                  </div>
                </div>
              </List.Item>
            )}
          />
          <div ref={bottomRef} />
        </Card>

        <Card>
          <Space.Compact style={{ width: "100%" }}>
            <Input
              placeholder="输入你的问题…"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPressEnter={send}
              disabled={sending}
            />
            <Button type="primary" onClick={send} loading={sending}>
              发送
            </Button>
          </Space.Compact>
        </Card>
      </Space>
    </div>
  );
}

