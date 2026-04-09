import { history, request } from "umi";
import { Button, Card, Form, Input, message } from "antd";

export default function RegisterPage() {
  const [form] = Form.useForm();

  async function onFinish(values: { email: string; password: string }) {
    await request("/api/auth/register", {
      method: "POST",
      data: values,
    });
    message.success("注册成功，请登录");
    history.push("/login");
  }

  return (
    <div style={{ maxWidth: 420, margin: "64px auto" }}>
      <Card title="注册">
        <Form form={form} layout="vertical" onFinish={onFinish}>
          <Form.Item name="email" label="邮箱" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="password" label="密码" rules={[{ required: true, min: 6 }]}>
            <Input.Password />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            注册
          </Button>
          <Button style={{ marginTop: 8 }} block onClick={() => history.push("/login")}>
            返回登录
          </Button>
        </Form>
      </Card>
    </div>
  );
}

