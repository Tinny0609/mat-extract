import { Table, Button, Tag, Space, message, Popconfirm } from 'antd';
import { PlusOutlined, ReloadOutlined, EyeOutlined, RotateLeftOutlined, DeleteOutlined, FileTextOutlined, FilePdfOutlined } from '@ant-design/icons';
import { useTasks } from '../hooks/useTask';
import type { Task } from '../types';

const statusColors: Record<string, string> = {
  pending: 'default',
  extracting: 'processing',
  comparing: 'processing',
  done: 'success',
  error: 'error',
};

const statusLabels: Record<string, string> = {
  pending: '待处理',
  extracting: '提取中',
  comparing: '比对中',
  done: '已完成',
  error: '失败',
};

const ocrStatusColors: Record<string, string> = {
  pending: 'default',
  processing: 'processing',
  done: 'success',
  failed: 'error',
  skipped: 'default',
};

const ocrStatusLabels: Record<string, string> = {
  pending: '待处理',
  processing: '识别中',
  done: '已完成',
  failed: '失败',
  skipped: '跳过',
};

export function TaskList() {
  const { tasks, loading, pagination, loadPage, refetch, handleDelete, handleRetry } = useTasks();

  const columns = [
    { 
      title: '任务标题', 
      dataIndex: 'title', 
      key: 'title', 
      ellipsis: true,
      render: (title: string, record: Task) => (
        <Space>
          {record.sourceType === 'file' ? (
            <FilePdfOutlined style={{ color: '#ff4d4f' }} />
          ) : (
            <FileTextOutlined style={{ color: '#1890ff' }} />
          )}
          <span>{title}</span>
        </Space>
      )
    },
    { 
      title: '来源', 
      key: 'source', 
      width: 120,
      render: (_: unknown, record: Task) => (
        <Space direction="vertical" size={0}>
          <Tag color={record.sourceType === 'file' ? 'orange' : 'blue'}>
            {record.sourceType === 'file' ? '文件' : '文本'}
          </Tag>
          {record.sourceType === 'file' && record.ocrStatus && (
            <Tag color={ocrStatusColors[record.ocrStatus]} style={{ fontSize: 10 }}>
              OCR: {ocrStatusLabels[record.ocrStatus]}
            </Tag>
          )}
        </Space>
      )
    },
    { 
      title: '原始文件', 
      dataIndex: 'originalFileName', 
      key: 'originalFileName', 
      ellipsis: true,
      render: (fileName: string | undefined) => fileName || '-'
    },
    { 
      title: '状态', 
      dataIndex: 'status', 
      key: 'status', 
      width: 100,
      render: (status: string) => (
        <Tag color={statusColors[status]}>{statusLabels[status]}</Tag>
      )
    },
    { 
      title: '标准类型', 
      dataIndex: 'stdType', 
      key: 'stdType', 
      width: 130,
      render: (stdType: string | undefined) => (
        <Tag color={stdType === 'test_method' ? 'green' : stdType === 'literature' ? 'purple' : 'blue'}>
          {stdType === 'test_method' ? '试验方法标准' : stdType === 'literature' ? '文献数据提取' : '材料成分标准'}
        </Tag>
      )
    },
    { 
      title: '创建时间', 
      dataIndex: 'createdAt', 
      key: 'createdAt', 
      render: (date: string) => new Date(date).toLocaleString() 
    },
    { 
      title: '操作', 
      key: 'actions', 
      width: 150,
      render: (_: unknown, record: Task) => (
        <Space>
          <Button 
            size="small" 
            onClick={() => {
              if (record.stdType === 'test_method') {
                window.location.href = `/#/test-standard/${record.id}`;
              } else {
                window.location.href = `/#/task/${record.id}`;
              }
            }}
          >
            <EyeOutlined />
          </Button>
          {record.status === 'error' && (
            <Button size="small" onClick={() => handleRetry(record.id)}>
              <RotateLeftOutlined />
            </Button>
          )}
          <Popconfirm
            title="确定删除此任务？"
            onConfirm={() => handleDelete(record.id).then(() => message.success('删除成功'))}
          >
            <Button size="small" danger>
              <DeleteOutlined />
            </Button>
          </Popconfirm>
        </Space>
      )
    },
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2>提取任务</h2>
        <Space>
          <Button onClick={refetch} loading={loading}>
            <ReloadOutlined />
          </Button>
          <Button type="primary" onClick={() => window.location.href = '#/create'}>
            <PlusOutlined />
            创建任务
          </Button>
        </Space>
      </div>
      <Table
        columns={columns}
        dataSource={tasks}
        rowKey="id"
        loading={loading}
        pagination={{
          current: pagination.current,
          pageSize: pagination.pageSize,
          total: pagination.total,
          showSizeChanger: true,
          showTotal: (total) => `共 ${total} 条`,
          onChange: (page, size) => loadPage(page, size),
        }}
      />
    </div>
  );
}
