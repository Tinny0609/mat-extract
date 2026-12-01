import { Layout, Menu, Dropdown, Avatar, Modal, Form, Input, message, Space, Typography } from 'antd';
import {
  FileTextOutlined,
  SettingOutlined,
  TagOutlined,
  MessageOutlined,
  DownloadOutlined,
  DatabaseOutlined,
  SwapOutlined,
  TeamOutlined,
  UserOutlined,
  LogoutOutlined,
  KeyOutlined,
} from '@ant-design/icons';
import { useState, useEffect } from 'react';
import { apiChangePassword, type AuthUser } from '../api/auth';

const { Sider, Content, Header } = Layout;
const { Text } = Typography;

interface LayoutProps {
  children: React.ReactNode;
  user: AuthUser;
  onLogout: () => void;
}

const baseMenuItems = [
  { key: 'tasks', label: '任务管理', icon: <FileTextOutlined /> },
  { key: 'knowledge', label: '知识库', icon: <DatabaseOutlined /> },
  { key: 'models', label: '模型配置', icon: <MessageOutlined /> },
  { key: 'fields', label: '字段配置', icon: <TagOutlined /> },
  { key: 'field-mappings', label: '字段映射', icon: <SwapOutlined /> },
  { key: 'prompts', label: '提示词模板', icon: <SettingOutlined /> },
  { key: 'export', label: '数据导出', icon: <DownloadOutlined /> },
];

const adminMenuItem = { key: 'users', label: '用户管理', icon: <TeamOutlined /> };

export function AppLayout({ children, user, onLogout }: LayoutProps) {
  const menuItems = user.role === 'admin' ? [...baseMenuItems, adminMenuItem] : baseMenuItems;

  const getDefaultKey = () => {
    const hash = window.location.hash.slice(1);
    if (hash.startsWith('/task/')) return 'tasks';
    const key = hash.slice(1); // 去掉开头的 '/'
    return menuItems.some(item => item.key === key) ? key : 'tasks';
  };

  const [selectedKey, setSelectedKey] = useState(getDefaultKey);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwdLoading, setPwdLoading] = useState(false);
  const [form] = Form.useForm();

  useEffect(() => {
    const handleHashChange = () => {
      setSelectedKey(getDefaultKey());
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  const handleMenuClick = (e: { key: string }) => {
    setSelectedKey(e.key);
    window.location.href = `/#/${e.key}`;
  };

  const handleChangePassword = async () => {
    const values = await form.validateFields();
    if (values.newPassword !== values.confirm) {
      message.error('两次输入的新密码不一致');
      return;
    }
    setPwdLoading(true);
    try {
      await apiChangePassword(values.oldPassword, values.newPassword);
      message.success('密码已修改，请重新登录');
      setPwdOpen(false);
      form.resetFields();
      onLogout();
    } catch (e: any) {
      message.error(e?.message || '修改密码失败');
    } finally {
      setPwdLoading(false);
    }
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider width={200} theme="light">
        <div style={{ padding: '16px', fontSize: '18px', fontWeight: 'bold', color: '#1890ff' }}>
          MatExtract
        </div>
        <Menu
          mode="inline"
          selectedKeys={[selectedKey]}
          onClick={handleMenuClick}
          style={{ height: 'calc(100% - 56px)', borderRight: 0 }}
          items={menuItems}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            background: '#fff',
            padding: '0 24px',
            height: 52,
            lineHeight: '52px',
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
          <Dropdown
            menu={{
              items: [
                { key: 'pwd', icon: <KeyOutlined />, label: '修改密码' },
                { type: 'divider' },
                { key: 'logout', icon: <LogoutOutlined />, label: '退出登录' },
              ],
              onClick: ({ key }) => {
                if (key === 'logout') onLogout();
                if (key === 'pwd') setPwdOpen(true);
              },
            }}
          >
            <Space style={{ cursor: 'pointer' }}>
              <Avatar size={26} style={{ background: '#1890ff' }} icon={<UserOutlined />} />
              <Text>{user.displayName || user.username}</Text>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {user.role === 'admin' ? '管理员' : user.role === 'service' ? '机器通道' : '普通用户'}
              </Text>
            </Space>
          </Dropdown>
        </Header>
        <Content style={{ padding: '24px', background: '#f0f2f5' }}>
          {children}
        </Content>
      </Layout>

      <Modal
        title="修改密码"
        open={pwdOpen}
        onOk={handleChangePassword}
        confirmLoading={pwdLoading}
        onCancel={() => { setPwdOpen(false); form.resetFields(); }}
        okText="保存"
        cancelText="取消"
        destroyOnClose
      >
        <Form form={form} layout="vertical" requiredMark={false} style={{ marginTop: 12 }}>
          <Form.Item name="oldPassword" label="原密码" rules={[{ required: true, message: '请输入原密码' }]}>
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <Form.Item name="newPassword" label="新密码" rules={[{ required: true, message: '请输入新密码' }, { min: 8, message: '至少 8 位' }]}>
            <Input.Password autoComplete="new-password" placeholder="至少 8 位，含字母与数字" />
          </Form.Item>
          <Form.Item name="confirm" label="确认新密码" rules={[{ required: true, message: '请再次输入新密码' }]}>
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>
    </Layout>
  );
}
