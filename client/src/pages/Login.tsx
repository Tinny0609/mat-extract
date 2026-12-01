import { useState } from 'react';
import { Card, Form, Input, Button, Typography, message, Alert, Space } from 'antd';
import { UserOutlined, LockOutlined } from '@ant-design/icons';
import { apiLogin, apiChangePassword, type AuthUser } from '../api/auth';

const { Title, Text } = Typography;

interface LoginProps {
  onSuccess: (user: AuthUser) => void;
}

export function Login({ onSuccess }: LoginProps) {
  const [loading, setLoading] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [changing, setChanging] = useState(false);

  const handleLogin = async (values: { username: string; password: string }) => {
    setLoading(true);
    try {
      const res = await apiLogin(values.username.trim(), values.password);
      if (res.mustChangePassword) {
        setUser(res.user);
        message.warning('首次登录或密码已被重置，请先设置新密码');
      } else {
        message.success(`欢迎回来，${res.user.displayName || res.user.username}`);
        onSuccess(res.user);
      }
    } catch (e: any) {
      message.error(e?.message || '登录失败');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = async (values: { oldPassword: string; newPassword: string; confirm: string }) => {
    if (values.newPassword !== values.confirm) {
      message.error('两次输入的新密码不一致');
      return;
    }
    setChanging(true);
    try {
      await apiChangePassword(values.oldPassword, values.newPassword);
      message.success('密码已更新，请重新登录');
      setUser(null);
    } catch (e: any) {
      message.error(e?.message || '修改密码失败');
    } finally {
      setChanging(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f5f6f7' }}>
      <Card bordered={false} style={{ width: 380, boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
        <Space direction="vertical" size={2} style={{ width: '100%', marginBottom: 24, textAlign: 'center' }}>
          <Title level={3} style={{ margin: 0 }}>MatExtract</Title>
          <Text type="secondary">材料数据提取系统</Text>
        </Space>

        {!user ? (
          <Form layout="vertical" onFinish={handleLogin} requiredMark={false} size="large">
            <Form.Item name="username" rules={[{ required: true, message: '请输入用户名' }]}>
              <Input prefix={<UserOutlined />} placeholder="用户名" autoComplete="username" autoFocus />
            </Form.Item>
            <Form.Item name="password" rules={[{ required: true, message: '请输入密码' }]}>
              <Input.Password prefix={<LockOutlined />} placeholder="密码" autoComplete="current-password" />
            </Form.Item>
            <Form.Item style={{ marginBottom: 0 }}>
              <Button type="primary" htmlType="submit" block loading={loading}>登录</Button>
            </Form.Item>
          </Form>
        ) : (
          <Form layout="vertical" onFinish={handleChange} requiredMark={false} size="large">
            <Alert type="warning" showIcon style={{ marginBottom: 16 }} message="首次登录需修改密码" />
            <Form.Item name="oldPassword" rules={[{ required: true, message: '请输入原密码' }]}>
              <Input.Password prefix={<LockOutlined />} placeholder="原密码" autoComplete="current-password" />
            </Form.Item>
            <Form.Item name="newPassword" rules={[{ required: true, message: '请输入新密码' }, { min: 8, message: '至少 8 位' }]}>
              <Input.Password prefix={<LockOutlined />} placeholder="新密码（至少 8 位，含字母与数字）" autoComplete="new-password" />
            </Form.Item>
            <Form.Item name="confirm" rules={[{ required: true, message: '请再次输入新密码' }]}>
              <Input.Password prefix={<LockOutlined />} placeholder="确认新密码" autoComplete="new-password" />
            </Form.Item>
            <Form.Item style={{ marginBottom: 8 }}>
              <Button type="primary" htmlType="submit" block loading={changing}>保存并重新登录</Button>
            </Form.Item>
            <Button type="link" block onClick={() => setUser(null)}>返回登录</Button>
          </Form>
        )}
      </Card>
    </div>
  );
}
