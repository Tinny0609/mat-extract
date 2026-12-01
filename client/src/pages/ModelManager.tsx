import { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Input, Select, message } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, CheckCircleOutlined } from '@ant-design/icons';
import { fetchModels } from '../api';
import type { ModelConfig } from '../types';

const providers = [
  { value: 'deepseek', label: 'DeepSeek', defaultModel: 'deepseek-chat', defaultBaseUrl: 'https://api.deepseek.com/v1', placeholder: '留空使用默认地址' },
  { value: 'moonshot', label: 'Kimi（Moonshot）', defaultModel: 'kimi-k3', defaultBaseUrl: 'https://api.moonshot.cn/v1', placeholder: '留空使用默认地址' },
  { value: 'dashscope', label: '通义千问', defaultModel: 'qwen-plus', defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', placeholder: '留空使用默认地址' },
  { value: 'doubao', label: '豆包', defaultModel: 'doubao-pro-32k', defaultBaseUrl: 'https://ark.cn-beijing.volces.com/api/v3', placeholder: '留空使用默认地址' },
  { value: 'baidu', label: '文心一言（百度千帆）', defaultModel: 'ernie-4.0-turbo-8k', defaultBaseUrl: 'https://qianfan.baidubce.com/v2', placeholder: '留空使用千帆默认地址' },
  { value: 'hunyuan', label: '混元（腾讯）', defaultModel: 'hy3', defaultBaseUrl: 'https://api.hunyuan.cloud.tencent.com/v1', placeholder: '留空使用默认地址' },
  { value: 'openai', label: 'OpenAI', defaultModel: 'gpt-4o', defaultBaseUrl: 'https://api.openai.com/v1', placeholder: '留空使用官方地址' },
  { value: 'local', label: '本地大模型（Ollama/vLLM）', defaultModel: 'qwen2.5:7b', defaultBaseUrl: 'http://localhost:11434/v1', placeholder: '如 http://localhost:11434/v1' },
];

export function ModelManager() {
  const [models, setModels] = useState<ModelConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingModel, setEditingModel] = useState<ModelConfig | null>(null);
  const [form] = Form.useForm();
  const [selectedProvider, setSelectedProvider] = useState<string>('deepseek');

  useEffect(() => {
    fetchModels().then(data => {
      setModels(data.models);
      setLoading(false);
    });
  }, []);

  const columns = [
    { title: '名称', dataIndex: 'name', key: 'name' },
    { title: '提供商', dataIndex: 'provider', key: 'provider', render: (p: string) => providers.find(pr => pr.value === p)?.label || p },
    { title: '模型ID', dataIndex: 'modelId', key: 'modelId' },
    { title: '温度', dataIndex: 'temperature', key: 'temperature' },
    { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', render: (d: string) => new Date(d).toLocaleString() },
    { title: '操作', key: 'actions', render: (_: unknown, record: ModelConfig) => (
      <>
        <Button size="small" onClick={() => testModel(record.id)}>
          <CheckCircleOutlined />
        </Button>
        <Button size="small" onClick={() => editModel(record)}>
          <EditOutlined />
        </Button>
        <Button size="small" danger onClick={() => deleteModel(record.id)}>
          <DeleteOutlined />
        </Button>
      </>
    )},
  ];

  const editModel = (model: ModelConfig) => {
    setEditingModel(model);
    setSelectedProvider(model.provider);
    form.setFieldsValue({
      name: model.name,
      provider: model.provider,
      api_key: '',
      base_url: model.baseUrl,
      model_id: model.modelId,
      max_tokens: model.maxTokens,
      temperature: model.temperature,
    });
    setModalVisible(true);
  };

  const deleteModel = async (id: string) => {
    const res = await fetch(`/api/models/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setModels(models.filter(m => m.id !== id));
      message.success('删除成功');
    }
  };

  const testModel = async (id: string) => {
    const res = await fetch(`/api/models/${id}/test`, { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      message.success('连接测试成功');
    } else {
      message.error(data.error || '连接测试失败');
    }
  };

  const handleSubmit = async (values: any) => {
    const data: any = {
      name: values.name,
      provider: values.provider,
      model_id: values.model_id,
      max_tokens: values.max_tokens,
      temperature: values.temperature,
    };

    if (values.api_key) data.api_key = values.api_key;
    if (values.base_url) data.base_url = values.base_url;

    if (editingModel) {
      const res = await fetch(`/api/models/${editingModel.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        fetchModels().then(d => setModels(d.models));
        message.success('更新成功');
      }
    } else {
      const res = await fetch('/api/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        fetchModels().then(d => setModels(d.models));
        message.success('创建成功');
      }
    }

    setModalVisible(false);
    setEditingModel(null);
    form.resetFields();
  };

  const currentProvider = providers.find(p => p.value === selectedProvider);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2>模型管理</h2>
        <Button type="primary" onClick={() => { setEditingModel(null); setModalVisible(true); }}>
          <PlusOutlined />
          新建模型
        </Button>
      </div>
      <Table
        columns={columns}
        dataSource={models}
        rowKey="id"
        loading={loading}
      />

      <Modal
        title={editingModel ? '编辑模型' : '新建模型'}
        open={modalVisible}
        onCancel={() => { setModalVisible(false); setEditingModel(null); }}
        footer={null}
        width={600}
      >
        <Form 
          form={form} 
          layout="vertical" 
          onFinish={handleSubmit}
          initialValues={{
            max_tokens: 4096,
            temperature: 0.1,
          }}
        >
          <Form.Item label="模型名称" name="name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item label="提供商" name="provider" rules={[{ required: true }]}>
            <Select onChange={(v) => setSelectedProvider(v)}>
              {providers.map(p => <Select.Option key={p.value} value={p.value}>{p.label}</Select.Option>)}
            </Select>
          </Form.Item>
          <Form.Item 
            label="API Key" 
            name="api_key"
            rules={[{ required: selectedProvider !== 'local' }]}
            extra={
              selectedProvider === 'baidu' 
                ? '百度千帆 IAM Bearer Token（格式：bce-v3/ALTAK-xxx/xxx），在千帆控制台获取'
                : selectedProvider === 'local'
                ? '本地模型（如 Ollama）通常不需要 API Key，可留空'
                : selectedProvider === 'hunyuan'
                ? '腾讯混元 API Key，在腾讯云控制台获取'
                : selectedProvider === 'moonshot'
                ? 'Kimi（Moonshot）API Key，在 platform.kimi.com 控制台获取'
                : undefined
            }
          >
            <Input.Password placeholder={
              selectedProvider === 'local' 
                ? '本地模型可留空' 
                : editingModel ? '不填则保持原密钥' : '请输入API Key'
            } />
          </Form.Item>
          <Form.Item 
            label="Base URL" 
            name="base_url"
            extra={currentProvider ? `默认: ${currentProvider.defaultBaseUrl}` : undefined}
          >
            <Input placeholder={currentProvider?.placeholder || '留空使用默认地址'} />
          </Form.Item>
          <Form.Item label="模型ID" name="model_id" rules={[{ required: true }]}>
            <Input placeholder={currentProvider?.defaultModel || '请输入模型ID'} />
          </Form.Item>
          <Form.Item label="最大Token数" name="max_tokens">
            <Input type="number" />
          </Form.Item>
          <Form.Item
            label="温度"
            name="temperature"
            extra={selectedProvider === 'moonshot' ? 'Kimi K3 仅支持 temperature=1，调用时会自动省略该参数' : undefined}
          >
            <Input type="number" step={0.1} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit">保存</Button>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}