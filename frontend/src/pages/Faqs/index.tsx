import { history, request } from "umi";
import {
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  List,
  Select,
  Space,
  Switch,
  Typography,
  message,
} from "antd";
import { useEffect, useRef, useState } from "react";

type Faq = {
  id: string;
  question: string;
  answer: string;
  keywords: string[];
  enabled: boolean;
  priority: number;
  createdAt: string;
  updatedAt: string;
};

export default function FaqsPage() {
  const [form] = Form.useForm<{
    question: string;
    answer: string;
    keywords: string[];
    enabled: boolean;
    priority: number;
  }>();
  const [items, setItems] = useState<Faq[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [q, setQ] = useState("");
  const [onlyEnabled, setOnlyEnabled] = useState(true);
  const skipFilterEffectOnce = useRef(true);

  async function load() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (onlyEnabled) params.set("enabled", "true");
      if (q.trim()) params.set("q", q.trim());
      const query = params.toString();
      const path = query ? `/api/faqs?${query}` : "/api/faqs";
      const res = await request<Faq[]>(path);
      setItems(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      history.push("/login");
      return;
    }
    void load();
  }, []);

  useEffect(() => {
    if (skipFilterEffectOnce.current) {
      skipFilterEffectOnce.current = false;
      return;
    }
    const token = localStorage.getItem("token");
    if (!token) return;
    const t = window.setTimeout(() => {
      void load();
    }, 300);
    return () => window.clearTimeout(t);
  }, [q, onlyEnabled]);

  async function onFinish(values: {
    question: string;
    answer: string;
    keywords?: string[];
    enabled: boolean;
    priority: number;
  }) {
    setSubmitting(true);
    try {
      await request<Faq>("/api/faqs", {
        method: "POST",
        data: {
          question: values.question.trim(),
          answer: values.answer.trim(),
          keywords: values.keywords ?? [],
          enabled: values.enabled,
          priority: values.priority,
        },
      });
      message.success("已保存");
      form.resetFields();
      form.setFieldsValue({
        enabled: true,
        priority: 0,
      });
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ maxWidth: 840, margin: "32px auto" }}>
      <Space direction="vertical" style={{ width: "100%" }} size={16}>
        <Card
          title="FAQ 管理"
          extra={
            <Space>
              <Button onClick={() => history.push("/conversations")}>
                返回会话列表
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
          <Form
            form={form}
            layout="vertical"
            onFinish={onFinish}
            initialValues={{ enabled: true, priority: 0, keywords: [] }}
          >
            <Form.Item
              name="question"
              label="标准问题"
              rules={[{ required: true, message: "请输入问题" }]}
            >
              <Input placeholder="例如：如何重置密码？" />
            </Form.Item>
            <Form.Item
              name="answer"
              label="标准答案"
              rules={[{ required: true, message: "请输入答案" }]}
            >
              <Input.TextArea rows={4} placeholder="面向用户的回复内容" />
            </Form.Item>
            <Form.Item name="keywords" label="关键词（用于命中）">
              <Select
                mode="tags"
                placeholder="输入后回车添加，可多选"
                tokenSeparators={[","]}
              />
            </Form.Item>
            <Space wrap>
              <Form.Item name="enabled" label="启用" valuePropName="checked">
                <Switch />
              </Form.Item>
              <Form.Item name="priority" label="优先级（越大越优先）">
                <InputNumber min={0} step={1} style={{ width: 160 }} />
              </Form.Item>
            </Space>
            <Form.Item>
              <Button type="primary" htmlType="submit" loading={submitting}>
                保存本条
              </Button>
            </Form.Item>
          </Form>
        </Card>

        <Card title="已录入列表">
          <Space wrap style={{ marginBottom: 16 }}>
            <Input
              allowClear
              placeholder="按问题/答案搜索"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              style={{ width: 280 }}
            />
            <Space>
              <Typography.Text type="secondary">仅显示启用</Typography.Text>
              <Switch checked={onlyEnabled} onChange={setOnlyEnabled} />
            </Space>
            <Button onClick={() => load()} loading={loading}>
              刷新
            </Button>
          </Space>
          <List
            loading={loading}
            dataSource={items}
            locale={{ emptyText: "暂无 FAQ，可在上方逐条添加" }}
            renderItem={(item) => (
              <List.Item>
                <List.Item.Meta
                  title={
                    <Space wrap>
                      <Typography.Text strong>{item.question}</Typography.Text>
                      {!item.enabled && (
                        <Typography.Text type="secondary">（已停用）</Typography.Text>
                      )}
                      <Typography.Text type="secondary">
                        priority={item.priority}
                      </Typography.Text>
                    </Space>
                  }
                  description={
                    <Space direction="vertical" size={4} style={{ width: "100%" }}>
                      <Typography.Paragraph style={{ marginBottom: 0 }}>
                        {item.answer}
                      </Typography.Paragraph>
                      {(item.keywords?.length ?? 0) > 0 && (
                        <Typography.Text type="secondary">
                          关键词：{item.keywords.join("、")}
                        </Typography.Text>
                      )}
                    </Space>
                  }
                />
              </List.Item>
            )}
          />
        </Card>
      </Space>
    </div>
  );
}
