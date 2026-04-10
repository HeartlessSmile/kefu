import { history, request } from "umi";
import {
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  List,
  Modal,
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
  aliases: string[];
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
    aliases: string[];
    enabled: boolean;
    priority: number;
  }>();
  const [items, setItems] = useState<Faq[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [q, setQ] = useState("");
  const [onlyEnabled, setOnlyEnabled] = useState(true);
  const [importJson, setImportJson] = useState("");
  const [importing, setImporting] = useState(false);
  const [editForm] = Form.useForm<{
    question: string;
    answer: string;
    keywords: string[];
    aliases: string[];
    enabled: boolean;
    priority: number;
  }>();
  const [editOpen, setEditOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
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

  async function patchFaq(
    id: string,
    patch: Partial<{ enabled: boolean; priority: number }>,
  ) {
    await request<Faq>(`/api/faqs/${id}`, { method: "PATCH", data: patch });
    message.success("已更新");
    await load();
  }

  function openEdit(item: Faq) {
    setEditingId(item.id);
    editForm.setFieldsValue({
      question: item.question,
      answer: item.answer,
      keywords: item.keywords ?? [],
      aliases: item.aliases ?? [],
      enabled: item.enabled,
      priority: item.priority,
    });
    setEditOpen(true);
  }

  function closeEdit() {
    setEditOpen(false);
    setEditingId(null);
    editForm.resetFields();
  }

  async function onEditFinish(values: {
    question: string;
    answer: string;
    keywords?: string[];
    aliases?: string[];
    enabled: boolean;
    priority: number;
  }) {
    if (!editingId) return;
    setEditSubmitting(true);
    try {
      await request<Faq>(`/api/faqs/${editingId}`, {
        method: "PATCH",
        data: {
          question: values.question.trim(),
          answer: values.answer.trim(),
          keywords: values.keywords ?? [],
          aliases: values.aliases ?? [],
          enabled: values.enabled,
          priority: values.priority,
        },
      });
      message.success("已保存修改");
      closeEdit();
      await load();
    } finally {
      setEditSubmitting(false);
    }
  }

  async function importBulk() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(importJson);
    } catch {
      message.error("JSON 格式无效");
      return;
    }
    const items = (parsed as { items?: unknown })?.items ?? parsed;
    if (!Array.isArray(items) || items.length === 0) {
      message.error("需要是非空数组，或使用 { items: [...] }");
      return;
    }
    setImporting(true);
    try {
      await request<{ created: number }>("/api/faqs/import", {
        method: "POST",
        data: { items },
      });
      message.success("导入完成");
      setImportJson("");
      await load();
    } finally {
      setImporting(false);
    }
  }

  async function onFinish(values: {
    question: string;
    answer: string;
    keywords?: string[];
    aliases?: string[];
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
          aliases: values.aliases ?? [],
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
            initialValues={{ enabled: true, priority: 0, keywords: [], aliases: [] }}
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
            <Form.Item name="aliases" label="别名词条（与关键词同级参与命中）">
              <Select
                mode="tags"
                placeholder="同义词、口语说法"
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

        <Card title="批量导入（JSON）">
          <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
            支持直接粘贴数组，或使用 <Typography.Text code>{`{ "items": [ ... ] }`}</Typography.Text>
            ；每条字段与单条创建相同（question、answer、keywords、aliases、enabled、priority）。
          </Typography.Paragraph>
          <Input.TextArea
            rows={8}
            placeholder={`[\n  {\n    "question": "如何重置密码？",\n    "answer": "…",\n    "keywords": ["密码"],\n    "aliases": ["口令"]\n  }\n]`}
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
          />
          <Button
            type="primary"
            style={{ marginTop: 12 }}
            loading={importing}
            onClick={() => void importBulk()}
          >
            导入
          </Button>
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
              <List.Item
                actions={[
                  <Button key="edit" type="link" onClick={() => openEdit(item)}>
                    编辑
                  </Button>,
                  <Switch
                    key="en"
                    checked={item.enabled}
                    checkedChildren="启用"
                    unCheckedChildren="停用"
                    onChange={(checked) => void patchFaq(item.id, { enabled: checked })}
                  />,
                ]}
              >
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
                      {(item.aliases?.length ?? 0) > 0 && (
                        <Typography.Text type="secondary">
                          别名：{item.aliases.join("、")}
                        </Typography.Text>
                      )}
                    </Space>
                  }
                />
              </List.Item>
            )}
          />
        </Card>

        <Modal
          title="编辑 FAQ"
          open={editOpen}
          onCancel={closeEdit}
          footer={null}
          destroyOnClose
          width={560}
        >
          <Form
            form={editForm}
            layout="vertical"
            onFinish={onEditFinish}
            preserve={false}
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
            <Form.Item name="aliases" label="别名词条（与关键词同级参与命中）">
              <Select
                mode="tags"
                placeholder="同义词、口语说法"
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
            <Form.Item style={{ marginBottom: 0 }}>
              <Space>
                <Button type="primary" htmlType="submit" loading={editSubmitting}>
                  保存
                </Button>
                <Button onClick={closeEdit}>取消</Button>
              </Space>
            </Form.Item>
          </Form>
        </Modal>
      </Space>
    </div>
  );
}
