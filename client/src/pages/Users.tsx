import { useEffect, useState } from 'react';
import { Table, Button, Space, Tag, Modal, Form, Input, Select, message, Popconfirm, Alert, Typography } from 'antd';
import { PlusOutlined, ReloadOutlined, UserAddOutlined } from '@ant-design/icons';
import { fetchUsers, createUser, updateUser, resetUserPassword, deleteUser, type AuthUser } from '../api/auth';

const { Title, Text } = Typography;

interface UsersProps {
  currentUser: AuthUser;
}

export function Users({ currentUser }: UsersProps) {
  const [rows, setRows] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form] = Form.useForm();

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchUsers();
      setRows(res.users);
    } catch (e: any) {
      message.error(e?.message || '加载用户失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async () => {
    const v = await form.validateFields();
    setCreating(true);
    try {
      await createUser({
        username: v.username.trim(),
        password: v.password,
        displayName: v.displayName?.trim() || undefined,
        role: v.role,
      });
      message.success('用户已创建，首次登录需修改密码');
      setCreateOpen(false);
      form.resetFields();
      load();
    } catch (e: any) {
      message.error(e?.message || '创建失败');
    } finally {
      setCreating(false);
    }
  };

  const handleReset = async (u: AuthUser) => {
    try {
      const res = await resetUserPassword(u.id);
      Modal.success({
        title: '密码已重置',
        content: (
          <div>
            <div>用户：<b>{res.username}</b></div>
            <div>临时密码：<Text code copyable>{res.password || '（按管理员指定）'}</Text></div>
            <div style={{ marginTop: 8, color: '#888' }}>该用户下次登录时必须修改密码。</div>
          </div>
        ),
      });
      load();
    } catch (e: any) {
      message.error(e?.message || '重置失败');
    }
  };

  const columns = [
    { title: '用户名', dataIndex: 'username', key: 'username' },
    { title: '显示名', dataIndex: 'displayName', key: 'displayName', render: (v: string) => v || '-' },
    {
      title: '角色', dataIndex: 'role', key: 'role', width: 140,
      render: (role: string, row: AuthUser) => (
        <Select
          size="small"
          value={role}
          style={{ width: 110 }}
          disabled={row.id === currentUser.id}
          onChange={async (v) => {
            try { await updateUser(row.id, { role: v }); message.success('角色已更新'); load(); }
            catch (e: any) { message.error(e?.message || '更新失败'); }
          }}
          options={[{ value: 'admin', label: '管理员' }, { value: 'user', label: '普通用户' }]}
        />
      ),
    },
    {
      title: '状态', dataIndex: 'status', key: 'status', width: 100,
      render: (s: number) => (s === 1 ? <Tag color="green">启用</Tag> : <Tag>已禁用</Tag>),
    },
    {
      title: '最后登录', dataIndex: 'lastLoginAt', key: 'lastLoginAt', width: 180,
      render: (v: string) => v || '从未登录',
    },
    { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 180, render: (v: string) => v || '-' },
    {
      title: '操作', key: 'action', width: 260,
      render: (_: unknown, row: AuthUser) => (
        <Space size="small">
          <a onClick={() => handleReset(row)}>重置密码</a>
          <a
            onClick={async () => {
              try {
                await updateUser(row.id, { status: row.status === 1 ? 0 : 1 });
                message.success(row.status === 1 ? '已禁用' : '已启用');
                load();
              } catch (e: any) { message.error(e?.message || '操作失败'); }
            }}
          >
            {row.status === 1 ? '禁用' : '启用'}
          </a>
          <Popconfirm
            title="确认删除该用户？"
            onConfirm={async () => {
              try { await deleteUser(row.id); message.success('已删除'); load(); }
              catch (e: any) { message.error(e?.message || '删除失败'); }
            }}
            okText="删除"
            cancelText="取消"
          >
            <a style={{ color: '#cf1322' }}>删除</a>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>用户管理</Title>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>刷新</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>新建用户</Button>
        </Space>
      </Space>

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="账号说明"
        description="新建用户与重置密码后，用户首次登录必须修改密码；禁用用户会立即清除其在线会话。系统至少保留一个可用管理员。"
      />

      <Table
        rowKey="id"
        size="middle"
        loading={loading}
        columns={columns as any}
        dataSource={rows}
        pagination={false}
      />

      <Modal
        title={<Space><UserAddOutlined />新建用户</Space>}
        open={createOpen}
        onOk={handleCreate}
        confirmLoading={creating}
        onCancel={() => { setCreateOpen(false); form.resetFields(); }}
        okText="创建"
        cancelText="取消"
        destroyOnClose
      >
        <Form form={form} layout="vertical" requiredMark={false} style={{ marginTop: 12 }} initialValues={{ role: 'user' }}>
          <Form.Item
            name="username"
            label="用户名"
            rules={[
              { required: true, message: '请输入用户名' },
              { pattern: /^[A-Za-z0-9_.-]{3,32}$/, message: '3-32 位字母、数字、下划线、点或短横线' },
            ]}
          >
            <Input placeholder="例如 zhangsan" autoComplete="off" />
          </Form.Item>
          <Form.Item name="displayName" label="显示名">
            <Input placeholder="例如 张三" autoComplete="off" />
          </Form.Item>
          <Form.Item
            name="password"
            label="初始密码"
            rules={[{ required: true, message: '请输入初始密码' }, { min: 8, message: '至少 8 位' }]}
          >
            <Input.Password placeholder="至少 8 位，含字母与数字" autoComplete="new-password" />
          </Form.Item>
          <Form.Item name="role" label="角色">
            <Select options={[{ value: 'user', label: '普通用户' }, { value: 'admin', label: '管理员' }]} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
