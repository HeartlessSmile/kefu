import { history, request } from "umi";
import { Button, Card, Input, List, Space, Typography, message } from "antd";
import { useEffect, useState } from "react";

type Conversation = {
  id: string;
  title: string | null;
  updatedAt: string;
};

export default function ConversationsPage() {
  const [items, setItems] = useState<Conversation[]>([]);
  const [title, setTitle] = useState("");

  async function load() {
    const res = await request<Conversation[]>("/api/conversations");
    setItems(res);
  }

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      history.push("/login");
      return;
    }
    load();
  }, []);

  async function create() {
    const res = await request<Conversation>("/api/conversations", {
      method: "POST",
      data: { title: title.trim() || undefined },
    });
    message.success("会话已创建");
    history.push(`/chat/${res.id}`);
  }

  return (
    <div style={{ maxWidth: 840, margin: "32px auto" }}>
      <Space direction="vertical" style={{ width: "100%" }} size={16}>
        <Card title="新建会话">
          <Space.Compact style={{ width: "100%" }}>
            <Input
              placeholder="可选：会话标题"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <Button type="primary" onClick={create}>
              新建
            </Button>
          </Space.Compact>
        </Card>

        <Card
          title="历史会话"
          extra={
            <Space>
              <Button type="link" onClick={() => history.push("/faqs")}>
                FAQ 管理
              </Button>
              <Button
                onClick={() => {
                  localStorage.removeItem("token");
                  history.push("/login");
                }}
              >
                退出登录
              </Button>
            </Space>
          }
        >
          <List
            dataSource={items}
            renderItem={(item) => (
              <List.Item
                onClick={() => history.push(`/chat/${item.id}`)}
                style={{ cursor: "pointer" }}
              >
                <List.Item.Meta
                  title={
                    <Typography.Text>
                      {item.title ?? "未命名会话"}
                    </Typography.Text>
                  }
                  description={`更新时间：${new Date(item.updatedAt).toLocaleString()}`}
                />
              </List.Item>
            )}
          />
        </Card>
      </Space>
    </div>
  );
}

