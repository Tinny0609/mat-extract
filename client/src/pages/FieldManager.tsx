import { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Input, message, Tag, Checkbox } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, DragOutlined, FolderOutlined } from '@ant-design/icons';
import { fetchFields } from '../api';
import type { FieldConfig } from '../types';

interface CategoryConfig {
  name: string;
  fields: string[];
}

export function FieldManager() {
  const [configs, setConfigs] = useState<FieldConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingConfig, setEditingConfig] = useState<FieldConfig | null>(null);
  const [form] = Form.useForm();
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  

  useEffect(() => {
    fetchFields().then(data => {
      setConfigs(data.configs);
      setLoading(false);
    });
  }, []);

  const columns = [
    { 
      title: '配置名称', 
      dataIndex: 'name', 
      key: 'name',
      render: (name: string, record: FieldConfig) => (
        <div>
          {name}
          {record.isDefault && <Tag color="green" style={{ marginLeft: 8 }}>默认</Tag>}
        </div>
      )
    },
    { 
      title: '字段数量', 
      dataIndex: 'fields', 
      key: 'fields', 
      render: (f: string | string[]) => {
        const fields = typeof f === 'string' ? JSON.parse(f) : f;
        return fields?.length || 0;
      }
    },
    { 
      title: '分组', 
      dataIndex: 'categories', 
      key: 'categories', 
      render: (cats: string | Record<string, string[]> | undefined) => {
        if (!cats) return '-';
        const categories = typeof cats === 'string' ? JSON.parse(cats) : cats;
        return Object.keys(categories).length > 0 ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {Object.keys(categories).map(cat => (
              <Tag key={cat} color="blue">{cat}</Tag>
            ))}
          </div>
        ) : '-';
      }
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
      render: (_: unknown, record: FieldConfig) => (
        <>
          <Button size="small" onClick={() => editConfig(record)}>
            <EditOutlined />
          </Button>
          <Button size="small" danger onClick={() => deleteConfig(record.id)}>
            <DeleteOutlined />
          </Button>
        </>
      )
    },
  ];

  const editConfig = (config: FieldConfig) => {
    setEditingConfig(config);
    const cats = config.categories 
      ? (typeof config.categories === 'string' ? JSON.parse(config.categories) : config.categories)
      : {};
    
    // 构建分类结构
    const categoryList: CategoryConfig[] = [];
    Object.keys(cats).forEach(catName => {
      categoryList.push({
        name: catName,
        fields: cats[catName]
      });
    });
    setCategories(categoryList);
    
    form.setFieldsValue({
      name: config.name,
      is_default: config.isDefault,
    });
    setModalVisible(true);
  };

  const deleteConfig = async (id: string) => {
    const res = await fetch(`/api/fields/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setConfigs(configs.filter(c => c.id !== id));
      message.success('删除成功');
    }
  };

  const addCategory = () => {
    setCategories([...categories, { name: '', fields: [] }]);
  };

  const updateCategoryName = (index: number, name: string) => {
    const newCategories = [...categories];
    newCategories[index].name = name;
    setCategories(newCategories);
  };

  const addFieldToCategory = (index: number) => {
    const newCategories = [...categories];
    newCategories[index].fields.push('');
    setCategories(newCategories);
  };

  const updateFieldInCategory = (catIndex: number, fieldIndex: number, value: string) => {
    const newCategories = [...categories];
    newCategories[catIndex].fields[fieldIndex] = value;
    setCategories(newCategories);
  };

  const removeFieldFromCategory = (catIndex: number, fieldIndex: number) => {
    const newCategories = [...categories];
    newCategories[catIndex].fields.splice(fieldIndex, 1);
    setCategories(newCategories);
  };

  const removeCategory = (index: number) => {
    const newCategories = [...categories];
    newCategories.splice(index, 1);
    setCategories(newCategories);
  };

  const handleSubmit = async (values: any) => {
    // 收集所有字段（包括未分组的和分组的）
    let allFields: string[] = [];
    const categoryMap: Record<string, string[]> = {};
    
    categories.forEach(cat => {
      if (cat.name && cat.fields.length > 0) {
        categoryMap[cat.name] = cat.fields.filter(f => f.trim());
        allFields = [...allFields, ...cat.fields.filter(f => f.trim())];
      }
    });

    const data = {
      name: values.name,
      fields: allFields,
      categories: Object.keys(categoryMap).length > 0 ? categoryMap : undefined,
      is_default: values.is_default,
    };

    if (editingConfig) {
      const res = await fetch(`/api/fields/${editingConfig.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        fetchFields().then(d => setConfigs(d.configs));
        message.success('更新成功');
      }
    } else {
      const res = await fetch('/api/fields', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        fetchFields().then(d => setConfigs(d.configs));
        message.success('创建成功');
      }
    }

    setModalVisible(false);
    setEditingConfig(null);
    setCategories([]);
    form.resetFields();
  };



  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2>字段配置管理</h2>
        <Button type="primary" onClick={() => { setEditingConfig(null); setCategories([]); setModalVisible(true); }}>
          <PlusOutlined />
          新建配置
        </Button>
      </div>
      <Table
        columns={columns}
        dataSource={configs}
        rowKey="id"
        loading={loading}
      />

      <Modal
        title={editingConfig ? '编辑配置' : '新建配置'}
        open={modalVisible}
        onCancel={() => { setModalVisible(false); setEditingConfig(null); setCategories([]); }}
        footer={null}
        width={800}
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Form.Item label="配置名称" name="name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>

          <Form.Item label="字段分组管理">
            <div style={{ border: '1px dashed #d9d9d9', borderRadius: 6, padding: 16, minHeight: 200 }}>
              {categories.length === 0 ? (
                <div style={{ textAlign: 'center', color: '#999' }}>
                  <p>暂无分组，点击下方按钮添加分组</p>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  {categories.map((cat, catIndex) => (
                    <div key={catIndex} style={{ width: 280, border: '1px solid #e8e8e8', borderRadius: 6, padding: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
                        <FolderOutlined style={{ marginRight: 8 }} />
                        <Input
                          value={cat.name}
                          onChange={(e) => updateCategoryName(catIndex, e.target.value)}
                          placeholder="分组名称"
                          style={{ flex: 1 }}
                        />
                        <Button 
                          size="small" 
                          danger 
                          onClick={() => removeCategory(catIndex)}
                          style={{ marginLeft: 8 }}
                        >
                          删除
                        </Button>
                      </div>
                      
                      <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                        {cat.fields.map((field, fieldIndex) => (
                          <div key={fieldIndex} style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
                            <DragOutlined style={{ marginRight: 8, cursor: 'move', color: '#999' }} />
                            <Input
                              value={field}
                              onChange={(e) => updateFieldInCategory(catIndex, fieldIndex, e.target.value)}
                              placeholder="字段名称"
                              style={{ flex: 1 }}
                            />
                            <Button 
                              size="small" 
                              danger 
                              onClick={() => removeFieldFromCategory(catIndex, fieldIndex)}
                              style={{ marginLeft: 8 }}
                            >
                              ×
                            </Button>
                          </div>
                        ))}
                      </div>
                      
                      <Button 
                        size="small" 
                        style={{ width: '100%', marginTop: 8 }}
                        onClick={() => addFieldToCategory(catIndex)}
                      >
                        + 添加字段
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              
              <Button 
                type="dashed" 
                style={{ width: '100%', marginTop: 16 }}
                onClick={addCategory}
              >
                <PlusOutlined /> 添加分组
              </Button>
            </div>
          </Form.Item>

          <Form.Item label="设为默认" name="is_default" valuePropName="checked">
            <Checkbox />
          </Form.Item>

          <Form.Item>
            <Button type="primary" htmlType="submit">保存</Button>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}