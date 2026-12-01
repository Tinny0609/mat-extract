import { useState, useEffect, useRef } from 'react';
import { Form, Input, Select, Button, message, Tag, Space, Radio, Card, List, Progress, Divider } from 'antd';
import { LeftOutlined, FileTextOutlined, MessageOutlined, RocketOutlined, UploadOutlined, DeleteOutlined, FilePdfOutlined, FileImageOutlined, FolderOutlined } from '@ant-design/icons';
import { createTask, createBatchTask, uploadFiles, fetchPrompts, fetchFields, fetchModels } from '../api';
import type { PromptTemplate, FieldConfig, ModelConfig, UploadedFile } from '../types';

const ACCEPTED_FILE_TYPES = '.pdf,.png,.jpg,.jpeg,.tiff,.md,.markdown,.txt,.docx,.zip';
const MAX_FILE_SIZE = 500 * 1024 * 1024;
const MAX_FILES_COUNT = 50;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

export function TaskCreate() {
  const [form] = Form.useForm();
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);
  const [fields, setFields] = useState<FieldConfig[]>([]);
  const [models, setModels] = useState<ModelConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [inputMode, setInputMode] = useState<'text' | 'file'>('text');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    Promise.all([fetchPrompts(), fetchFields(), fetchModels()]).then(([p, f, m]) => {
      setPrompts(p.prompts);
      setFields(f.configs);
      setModels(m.models);
      
      const defaultPrompt = p.prompts.find(p => p.isDefault);
      const defaultField = f.configs.find(f => f.isDefault);
      
      // 优先按名称角色标识 (Model A/B/C) 结尾 + provider 精确匹配，未命中时回退 provider
      // 注意：库中存在同名干扰项（如"混元Hy3 (Model A)"），故必须同时校验 provider
      const pickModel = (role: string, provider: string) =>
        m.models.find(model => model.name.endsWith(`(${role})`) && model.provider === provider) ||
        m.models.find(model => model.provider === provider);

      const modelA = pickModel('Model A', 'deepseek');
      const modelB = pickModel('Model B', 'deepseek');
      const modelC = pickModel('Model C', 'moonshot');
      
      if (defaultPrompt) {
        form.setFieldsValue({ prompt_template_id: defaultPrompt.id });
      }
      if (defaultField) {
        form.setFieldsValue({ field_config_id: defaultField.id });
      }
      if (modelA) {
        form.setFieldsValue({ model_a_id: modelA.id });
      }
      if (modelB) {
        form.setFieldsValue({ model_b_id: modelB.id });
      }
      if (modelC) {
        form.setFieldsValue({ model_c_id: modelC.id });
      }
    });
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const errors: string[] = [];
    
    const validFiles = files.filter(file => {
      const ext = file.name.toLowerCase().split('.').pop();
      const typeValid = ['pdf', 'png', 'jpg', 'jpeg', 'tiff', 'md', 'markdown', 'txt', 'docx', 'zip'].includes(ext || '');
      
      if (!typeValid) {
        errors.push(`${file.name}: 不支持的文件类型`);
        return false;
      }
      
      if (file.size > MAX_FILE_SIZE) {
        errors.push(`${file.name}: 文件大小超过500MB限制（${formatFileSize(file.size)}）`);
        return false;
      }
      
      return true;
    });
    
    const totalCount = selectedFiles.length + validFiles.length;
    if (totalCount > MAX_FILES_COUNT) {
      const allowed = MAX_FILES_COUNT - selectedFiles.length;
      errors.push(`文件数量超过限制，最多${MAX_FILES_COUNT}个，还可添加${allowed}个`);
      validFiles.splice(allowed);
    }
    
    if (errors.length > 0) {
      message.warning(errors.join('\n'), 5);
    }
    
    if (validFiles.length > 0) {
      setSelectedFiles(prev => [...prev, ...validFiles]);
      message.success(`已添加 ${validFiles.length} 个文件`);
    }
    
    if (e.target) e.target.value = '';
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleUploadFiles = async (): Promise<string[]> => {
    if (selectedFiles.length === 0) {
      message.error('请先选择文件');
      return [];
    }

    setIsUploading(true);
    setUploadProgress(0);

    try {
      const response: any = await uploadFiles(selectedFiles, (percent) => {
        setUploadProgress(percent);
      });
      const ok = response?.success !== false && Array.isArray(response?.files);
      const files = response?.files || [];
      if (ok) {
        setUploadedFiles(files);
        message.success(`成功上传 ${files.length} 个文件`);
        return files.map((f: any) => f.id);
      } else {
        message.error(response?.error || '文件上传失败');
        return [];
      }
    } catch (error: any) {
      console.error('Upload error:', error);
      const errorMsg = error?.message || error?.error || '文件上传失败';
      message.error(errorMsg);
      return [];
    } finally {
      setIsUploading(false);
      setUploadProgress(100);
    }
  };

  const handleSubmit = async (values: any) => {
    setLoading(true);
    
    try {
      if (inputMode === 'file') {
        if (selectedFiles.length === 0) {
          message.error('请先选择文件');
          setLoading(false);
          return;
        }

        const fileIds = await handleUploadFiles();
        if (fileIds.length === 0) {
          setLoading(false);
          return;
        }

        console.log('Creating batch task with:', {
          name: values.title,
          fileIds,
          modelAId: values.model_a_id,
          modelBId: values.model_b_id,
          modelCId: values.model_c_id,
          promptTemplateId: values.prompt_template_id,
          fieldConfigId: values.field_config_id,
          stdType: values.std_type,
        });

        const response = await createBatchTask({
          name: values.title,
          fileIds,
          modelAId: values.model_a_id,
          modelBId: values.model_b_id,
          modelCId: values.model_c_id,
          promptTemplateId: values.prompt_template_id,
          fieldConfigId: values.field_config_id,
          stdType: values.std_type,
        });

        console.log('Batch task response:', response);

        if (!response || !response.taskIds || response.taskIds.length === 0) {
          message.error('任务创建失败：未知错误');
          setLoading(false);
          return;
        }

        message.success(`成功创建 ${response.taskIds.length} 个批量任务`);
        window.location.href = '#/tasks';
      } else {
        await createTask({
          title: values.title,
          input_text: values.input_text,
          model_a_id: values.model_a_id,
          model_b_id: values.model_b_id,
          model_c_id: values.model_c_id,
          prompt_template_id: values.prompt_template_id,
          field_config_id: values.field_config_id,
          batch_size: values.batch_size,
          std_type: values.std_type,
        });
        
        message.success('任务创建成功');
        window.location.href = '#/tasks';
      }
    } catch (error) {
      console.error('Create task error:', error);
      message.error('任务创建失败');
    } finally {
      setLoading(false);
    }
  };

  const getFileIcon = (fileName: string) => {
    const ext = fileName.toLowerCase().split('.').pop();
    if (ext === 'pdf') return <FilePdfOutlined style={{ color: '#ff4d4f', fontSize: 20 }} />;
    if (ext === 'md' || ext === 'markdown') return <FileTextOutlined style={{ color: '#52c41a', fontSize: 20 }} />;
    if (ext === 'txt') return <FileTextOutlined style={{ color: '#1890ff', fontSize: 20 }} />;
    if (ext === 'docx') return <FileTextOutlined style={{ color: '#722ed1', fontSize: 20 }} />;
    if (ext === 'zip') return <FolderOutlined style={{ color: '#faad14', fontSize: 20 }} />;
    return <FileImageOutlined style={{ color: '#1890ff', fontSize: 20 }} />;
  };

  return (
    <div>
      <Button style={{ marginBottom: 16 }} onClick={() => window.location.href = '#/tasks'}>
        <LeftOutlined />
        返回任务列表
      </Button>
      
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <FileTextOutlined style={{ fontSize: 28, color: '#1890ff' }} />
        <div>
          <h2>创建提取任务</h2>
          <p style={{ color: '#999', margin: 0 }}>配置模型、字段和提示词，开始提取材料数据</p>
        </div>
      </div>

      <Form
        form={form}
        layout="vertical"
        onFinish={handleSubmit}
        style={{ maxWidth: 900 }}
      >
        <Form.Item
          label="任务标题"
          name="title"
          rules={[{ required: true, message: '请输入任务标题' }]}
        >
          <Input placeholder="例如：提取GB/T 699-2015标准信息" />
        </Form.Item>

        <Form.Item
          label="标准类型"
          name="std_type"
          initialValue="material"
          rules={[{ required: true, message: '请选择标准类型' }]}
        >
          <Radio.Group>
            <Radio.Button value="material">材料成分标准</Radio.Button>
            <Radio.Button value="test_method">试验方法标准</Radio.Button>
            <Radio.Button value="literature">文献数据提取</Radio.Button>
          </Radio.Group>
        </Form.Item>

        <Form.Item label="输入方式">
          <Radio.Group value={inputMode} onChange={(e) => setInputMode(e.target.value)}>
            <Radio.Button value="text">文本输入</Radio.Button>
            <Radio.Button value="file">文件上传</Radio.Button>
          </Radio.Group>
        </Form.Item>

        {inputMode === 'text' ? (
          <Form.Item
            label="输入文本"
            name="input_text"
            rules={[{ required: true, message: '请输入要提取的文本' }]}
          >
            <Input.TextArea 
              rows={10} 
              placeholder="粘贴或输入材料标准文档内容...&#10;&#10;示例：&#10;GB/T 699-2015 优质碳素结构钢，发布日期2015-12-10，实施日期2016-11-01，代替GB/T 699-1999，主管部门：中国钢铁工业协会"
            />
          </Form.Item>
        ) : (
          <Card title="文件上传" style={{ marginBottom: 24 }}>
            <div style={{ marginBottom: 16 }}>
              <Space>
                <Button 
                  icon={<UploadOutlined />} 
                  onClick={() => fileInputRef.current?.click()}
                >
                  选择文件
                </Button>
                <Button 
                  icon={<FolderOutlined />} 
                  onClick={() => folderInputRef.current?.click()}
                >
                  选择文件夹
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_FILE_TYPES}
                  style={{ display: 'none' }}
                  onChange={handleFileSelect}
                />
                <input
                  ref={folderInputRef}
                  type="file"
                  {...{ webkitdirectory: 'true', directory: '' }}
                  multiple
                  style={{ display: 'none' }}
                  onChange={handleFileSelect}
                />
              </Space>
              <p style={{ color: '#999', fontSize: 12, marginTop: 8 }}>
                支持格式：PDF、PNG、JPG、JPEG、TIFF、MD、TXT、DOCX、ZIP | 
                单个文件最大500MB | 单次最多{MAX_FILES_COUNT}个文件
              </p>
            </div>

            {selectedFiles.length > 0 && (
              <>
                <Divider style={{ margin: '12px 0' }} />
                <List
                  size="small"
                  header={<div>已选择 {selectedFiles.length} 个文件</div>}
                  style={{ maxHeight: 300, overflow: 'auto' }}
                  dataSource={selectedFiles}
                  renderItem={(file, index) => (
                    <List.Item
                      actions={[
                        <Button 
                          type="text" 
                          danger 
                          icon={<DeleteOutlined />}
                          onClick={() => handleRemoveFile(index)}
                        >
                          删除
                        </Button>
                      ]}
                    >
                      <List.Item.Meta
                        avatar={getFileIcon(file.name)}
                        title={file.name}
                        description={formatFileSize(file.size)}
                      />
                    </List.Item>
                  )}
                />
                {isUploading && (
                  <Progress percent={uploadProgress} status="active" style={{ marginTop: 12 }} />
                )}
              </>
            )}
          </Card>
        )}

        <div style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <MessageOutlined />
            <span style={{ fontWeight: 'bold' }}>模型选择</span>
            <Tag color="blue">双模型提取 + 模型比对</Tag>
          </div>
          
          <div style={{ display: 'flex', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <Form.Item label="Model A（提取）" name="model_a_id" rules={[{ required: true, message: '请选择模型A' }]}>
                <Select placeholder="选择提取模型A">
                  {models.map(m => <Select.Option key={m.id} value={m.id}>{m.name}</Select.Option>)}
                </Select>
              </Form.Item>
            </div>
            <div style={{ flex: 1 }}>
              <Form.Item label="Model B（提取）" name="model_b_id" rules={[{ required: true, message: '请选择模型B' }]}>
                <Select placeholder="选择提取模型B">
                  {models.map(m => <Select.Option key={m.id} value={m.id}>{m.name}</Select.Option>)}
                </Select>
              </Form.Item>
            </div>
            <div style={{ flex: 1 }}>
              <Form.Item label="Model C（比对）" name="model_c_id" rules={[{ required: true, message: '请选择模型C' }]}>
                <Select placeholder="选择比对模型C">
                  {models.map(m => <Select.Option key={m.id} value={m.id}>{m.name}</Select.Option>)}
                </Select>
              </Form.Item>
            </div>
          </div>
          
          <p style={{ color: '#999', fontSize: 12, marginTop: 8 }}>
            工作原理：Model A 和 Model B 并行提取数据，Model C 负责比对两个结果的差异并生成最终推荐结果
          </p>
        </div>

        <div style={{ display: 'flex', gap: 12 }}>
          <div style={{ flex: 1 }}>
            <Form.Item
              label="提示词模板"
              name="prompt_template_id"
              rules={[{ required: true }]}
            >
              <Select placeholder="选择提示词模板">
                {prompts.map(p => (
                  <Select.Option key={p.id} value={p.id}>
                    {p.name} {p.isDefault && '(默认)'}
                  </Select.Option>
                ))}
              </Select>
            </Form.Item>
          </div>
          <div style={{ flex: 1 }}>
            <Form.Item
              label="字段配置"
              name="field_config_id"
              rules={[{ required: true }]}
            >
              <Select placeholder="选择字段配置">
                {fields.map(f => (
                  <Select.Option key={f.id} value={f.id}>
                    {f.name} {f.isDefault && '(默认)'}
                  </Select.Option>
                ))}
              </Select>
            </Form.Item>
          </div>
          {inputMode === 'text' && (
            <div style={{ width: 180 }}>
              <Form.Item
                label="分批大小"
                name="batch_size"
              >
                <Input 
                  type="number" 
                  placeholder="3000" 
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </div>
          )}
        </div>

        <Form.Item>
          <Space>
            <Button type="primary" htmlType="submit" loading={loading} size="large">
              <RocketOutlined />
              {inputMode === 'file' ? '上传并创建批量任务' : '提交任务'}
            </Button>
            <Button onClick={() => window.location.href = '#/tasks'}>
              取消
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </div>
  );
}
