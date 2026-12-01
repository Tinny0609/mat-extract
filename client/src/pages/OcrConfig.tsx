import { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Input, Select, Switch, message, Space } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, CheckCircleOutlined } from '@ant-design/icons';
import { fetchOcrConfigs, createOcrConfig, updateOcrConfig, deleteOcrConfig, testOcrConfig } from '../api';
import type { OcrConfig } from '../types';

const { Option } = Select;

export default function OcrConfig() {
  const [configs, setConfigs] = useState<OcrConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<OcrConfig | null>(null);
  const [form] = Form.useForm();

  useEffect(() => {
    loadConfigs();
  }, []);

  const loadConfigs = async () => {
    setLoading(true);
    try {
      const res = await fetchOcrConfigs();
      setConfigs(res.configs);
    } catch (error) {
      message.error('加载配置失败');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({
      provider: 'local-ocr',
      base_url: 'http://localhost:8868',
      model_id: 'deepseek-ocr2',
      is_primary: false,
      enabled: true,
    });
    setVisible(true);
  };

  const handleEdit = (config: OcrConfig) => {
    setEditing(config);
    form.setFieldsValue({
      name: config.name,
      provider: config.provider,
      api_key: config.apiKey,
      base_url: config.baseUrl,
      model_id: config.modelId,
      is_primary: config.isPrimary,
      enabled: config.enabled,
    });
    setVisible(true);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('确定删除该配置吗？')) return;
    try {
      await deleteOcrConfig(id);
      message.success('删除成功');
      loadConfigs();
    } catch (error) {
      message.error('删除失败');
    }
  };

  const handleTest = async (config: OcrConfig) => {
    setLoading(true);
    try {
      const res = await testOcrConfig(config.id);
      if (res.success) {
        message.success(res.message);
      } else {
        message.error(res.message);
      }
    } catch (error) {
      message.error('测试失败: ' + (error as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      if (editing) {
        await updateOcrConfig(editing.id, values);
        message.success('更新成功');
      } else {
        await createOcrConfig(values);
        message.success('创建成功');
      }
      setVisible(false);
      loadConfigs();
    } catch (error) {
      message.error('提交失败');
    }
  };

  const columns = [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: '提供商',
      dataIndex: 'provider',
      key: 'provider',
      render: (text: string) => {
        if (text === 'qwen-vl') return 'Qwen-VL';
        if (text === 'paddleocr') return 'PaddleOCR';
        if (text === 'local-ocr') return '本地OCR';
        return text;
      },
    },
    {
      title: '模型',
      dataIndex: 'modelId',
      key: 'modelId',
    },
    {
      title: '状态',
      dataIndex: 'enabled',
      key: 'enabled',
      render: (text: boolean) => text ? '启用' : '禁用',
    },
    {
      title: '角色',
      dataIndex: 'isPrimary',
      key: 'isPrimary',
      render: (text: boolean) => text ? '主力' : '兜底',
    },
    {
      title: '操作',
      key: 'actions',
      render: (_: unknown, record: OcrConfig) => (
        <Space>
          <Button icon={<CheckCircleOutlined />} size="small" onClick={() => handleTest(record)}>
            测试
          </Button>
          <Button icon={<EditOutlined />} size="small" onClick={() => handleEdit(record)}>
            编辑
          </Button>
          <Button
            icon={<DeleteOutlined />}
            size="small"
            danger
            onClick={() => handleDelete(record.id)}
          >
            删除
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2>OCR配置管理</h2>
        <Button type="primary" icon={<PlusOutlined />} onClick={handleCreate}>
          添加配置
        </Button>
      </div>

      <Table
        columns={columns}
        dataSource={configs}
        rowKey="id"
        loading={loading}
        bordered
      />

      <Modal
        title={editing ? '编辑OCR配置' : '添加OCR配置'}
        open={visible}
        onCancel={() => setVisible(false)}
        onOk={handleSubmit}
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="name"
            label="名称"
            rules={[{ required: true, message: '请输入名称' }]}
          >
            <Input />
          </Form.Item>

          <Form.Item
            name="provider"
            label="提供商"
            rules={[{ required: true, message: '请选择提供商' }]}
          >
            <Select onChange={(value) => {
              if (value === 'local-ocr') {
                form.setFieldsValue({
                  base_url: 'http://localhost:8868',
                  model_id: 'deepseek-ocr2',
                });
              } else if (value === 'qwen-vl') {
                form.setFieldsValue({
                  base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
                  model_id: 'qwen-vl-max',
                });
              } else if (value === 'paddleocr') {
                form.setFieldsValue({
                  base_url: 'https://paddleocr.aistudio-app.com/api/v2/ocr',
                  model_id: 'PaddleOCR-VL-1.6',
                });
              }
            }}>
              <Option value="qwen-vl">Qwen-VL（阿里云）</Option>
              <Option value="paddleocr">PaddleOCR（云端）</Option>
              <Option value="local-ocr">本地OCR（DeepSeek-OCR-2 / Unlimited-OCR）</Option>
            </Select>
          </Form.Item>

          <Form.Item
            name="api_key"
            label="API Key"
          >
            <Input.Password placeholder="Qwen-VL需要配置API Key，本地OCR无需配置" />
          </Form.Item>

          <Form.Item
            name="base_url"
            label="服务地址"
          >
            <Input placeholder="本地OCR默认: http://localhost:8868" />
          </Form.Item>

          <Form.Item
            name="model_id"
            label="模型ID"
          >
            <Select>
              <Option value="deepseek-ocr2">DeepSeek-OCR-2（文档理解，保留布局）</Option>
              <Option value="unlimited-ocr">Unlimited-OCR（百度，高精度端到端）</Option>
              <Option value="qwen-vl-max">Qwen-VL-Max</Option>
              <Option value="PaddleOCR-VL-1.6">PaddleOCR-VL-1.6</Option>
            </Select>
          </Form.Item>

          <Form.Item
            name="is_primary"
            label="主力引擎"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>

          <Form.Item
            name="enabled"
            label="启用"
            valuePropName="checked"
          >
            <Switch defaultChecked />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}