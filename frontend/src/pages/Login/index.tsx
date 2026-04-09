import { history, request } from "umi";
import { Button, Card, Form, Input, message } from "antd";

export default function LoginPage() {
  const [form] = Form.useForm();

  async function onFinish(values: { email: string; password: string }) {
    const res = await request<{ accessToken: string }>("/api/auth/login", {
      method: "POST",
      data: values,
    });
    console.log(res);
    localStorage.setItem("token", res.accessToken);
    message.success("登录成功");
    history.push("/conversations");
  }

  return (
    <div style={{ maxWidth: 420, margin: "64px auto" }}>
      <Card title="登录">
        <Form form={form} layout="vertical" onFinish={onFinish}>
          <Form.Item name="email" label="邮箱" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="password" label="密码" rules={[{ required: true }]}>
            <Input.Password />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            登录
          </Button>
          <Button
            style={{ marginTop: 8 }}
            block
            onClick={() => history.push("/register")}
          >
            去注册
          </Button>
        </Form>
      </Card>
    </div>
  );
}

