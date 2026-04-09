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
    try {
      const assistant = await request<Msg>(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        data: { content },
      });
      await load();
      setMessages((prev) => [...prev, assistant]);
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
                <List.Item.Meta
                  title={
                    <Typography.Text strong>
                      {m.role === "user" ? "你" : "客服AI"}
                    </Typography.Text>
                  }
                  description={
                    <div>
                      <div style={{ whiteSpace: "pre-wrap" }}>{m.content}</div>
                      <Typography.Text type="secondary">
                        {new Date(m.createdAt).toLocaleString()}
                      </Typography.Text>
                    </div>
                  }
                />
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

