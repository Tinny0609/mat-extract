import { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Input, message, Tabs, Checkbox } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined } from '@ant-design/icons';
import { fetchPrompts } from '../api';
import type { PromptTemplate } from '../types';

export function PromptManager() {
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState<PromptTemplate | null>(null);
  const [form] = Form.useForm();
  const [previewVisible, setPreviewVisible] = useState(false);
  const [previewPrompt, setPreviewPrompt] = useState<PromptTemplate | null>(null);

  useEffect(() => {
    fetchPrompts().then(data => {
      setPrompts(data.prompts);
      setLoading(false);
    });
  }, []);

  const columns = [
    { 
      title: '名称', 
      dataIndex: 'name', 
      key: 'name',
      render: (name: string, record: PromptTemplate) => (
        <div>
          {name}
          {record.isDefault && <span style={{ marginLeft: 8, color: '#52c41a', fontSize: 12 }}>★ 默认</span>}
        </div>
      )
    },
    { 
      title: '系统提示词', 
      dataIndex: 'systemPrompt', 
      key: 'systemPrompt', 
      render: (text: string) => text.length > 50 ? text.substring(0, 50) + '...' : text 
    },
    { 
      title: '创建时间', 
      dataIndex: 'createdAt', 
      key: 'createdAt', 
      render: (d: string) => new Date(d).toLocaleString() 
    },
    { 
      title: '操作', 
      key: 'actions', 
      render: (_: unknown, record: PromptTemplate) => (
        <>
          <Button size="small" onClick={() => previewPromptFn(record)}>
            <EyeOutlined />
          </Button>
          <Button size="small" onClick={() => editPrompt(record)}>
            <EditOutlined />
          </Button>
          <Button size="small" danger onClick={() => deletePrompt(record.id)}>
            <DeleteOutlined />
          </Button>
        </>
      )
    },
  ];

  const editPrompt = (prompt: PromptTemplate) => {
    setEditingPrompt(prompt);
    form.setFieldsValue({
      name: prompt.name,
      system_prompt: prompt.systemPrompt,
      user_prompt_template: prompt.userPromptTemplate,
      is_default: prompt.isDefault,
    });
    setModalVisible(true);
  };

  const previewPromptFn = (prompt: PromptTemplate) => {
    setPreviewPrompt(prompt);
    setPreviewVisible(true);
  };

  const deletePrompt = async (id: string) => {
    const res = await fetch(`/api/prompts/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setPrompts(prompts.filter(p => p.id !== id));
      message.success('删除成功');
    }
  };

  const handleSubmit = async (values: any) => {
    const data = {
      name: values.name,
      system_prompt: values.system_prompt,
      user_prompt_template: values.user_prompt_template,
      is_default: values.is_default,
    };

    if (editingPrompt) {
      const res = await fetch(`/api/prompts/${editingPrompt.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        fetchPrompts().then(d => setPrompts(d.prompts));
        message.success('更新成功');
      }
    } else {
      const res = await fetch('/api/prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        fetchPrompts().then(d => setPrompts(d.prompts));
        message.success('创建成功');
      }
    }

    setModalVisible(false);
    setEditingPrompt(null);
    form.resetFields();
  };

  // 简单的Markdown渲染函数
  const renderMarkdown = (text: string) => {
    let html = text
      .replace(/```(\w+)?\n([\s\S]*?)```/g, '<pre class="code-block"><code>$2</code></pre>')
      .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/^### (.+)$/gm, '<h3>$1</h3>')
      .replace(/^## (.+)$/gm, '<h2>$1</h2>')
      .replace(/^# (.+)$/gm, '<h1>$1</h1>')
      .replace(/^(\d+)\. (.+)$/gm, '<li>$1. $2</li>')
      .replace(/^- (.+)$/gm, '<li>• $1</li>')
      .replace(/\n/g, '<br/>');
    
    // 包裹列表项
    html = html.replace(/(<li>[\s\S]*?<\/li>)/g, '<ul>$1</ul>');
    
    return html;
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2>提示词模板管理</h2>
        <Button type="primary" onClick={() => { setEditingPrompt(null); setModalVisible(true); }}>
          <PlusOutlined />
          新建模板
        </Button>
      </div>
      <Table
        columns={columns}
        dataSource={prompts}
        rowKey="id"
        loading={loading}
      />

      <Modal
        title={editingPrompt ? '编辑模板' : '新建模板'}
        open={modalVisible}
        onCancel={() => { setModalVisible(false); setEditingPrompt(null); }}
        footer={null}
        width={900}
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Form.Item label="模板名称" name="name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          
          <Tabs defaultActiveKey="system" items={[
            {
              key: 'system',
              label: '系统提示词',
              children: (
                <Form.Item label="系统提示词" name="system_prompt" rules={[{ required: true }]}>
                  <Input.TextArea 
                    rows={8} 
                    placeholder="输入系统提示词，描述AI助手的角色和任务..."
                  />
                </Form.Item>
              )
            },
            {
              key: 'user',
              label: '用户提示词模板',
              children: (
                <Form.Item label="用户提示词模板" name="user_prompt_template" rules={[{ required: true }]}>
                  <Input.TextArea 
                    rows={8} 
                    placeholder="输入用户提示词模板，支持 {fields} 和 {text} 占位符..."
                  />
                </Form.Item>
              )
            }
          ]} />

          <Form.Item label="设为默认" name="is_default" valuePropName="checked">
            <Checkbox />
          </Form.Item>
          
          <Form.Item>
            <Button type="primary" htmlType="submit">保存</Button>
          </Form.Item>
        </Form>
      </Modal>

      {/* 预览弹窗 */}
      <Modal
        title={`预览: ${previewPrompt?.name}`}
        open={previewVisible}
        onCancel={() => { setPreviewVisible(false); setPreviewPrompt(null); }}
        footer={null}
        width={800}
      >
        <Tabs defaultActiveKey="system" items={[
          {
            key: 'system',
            label: '系统提示词',
            children: (
              <div 
                className="markdown-preview"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(previewPrompt?.systemPrompt || '') }}
                style={{ 
                  background: '#fafafa', 
                  padding: 16, 
                  borderRadius: 6,
                  minHeight: 200,
                  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
                }}
              />
            )
          },
          {
            key: 'user',
            label: '用户提示词模板',
            children: (
              <div 
                className="markdown-preview"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(previewPrompt?.userPromptTemplate || '') }}
                style={{ 
                  background: '#fafafa', 
                  padding: 16, 
                  borderRadius: 6,
                  minHeight: 200,
                  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
                }}
              />
            )
          }
        ]} />
      </Modal>
    </div>
  );
}