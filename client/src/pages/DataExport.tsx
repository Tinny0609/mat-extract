import { useState, useEffect } from 'react';
import { Button, Checkbox, message, Space } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { fetchTasks } from '../api';
import type { Task } from '../types';

export function DataExport() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [format, setFormat] = useState<'csv' | 'json'>('csv');

  useEffect(() => {
    fetchTasks().then(data => setTasks(data.tasks.filter(t => t.status === 'done')));
  }, []);

  const handleSelectAll = (e: { target: { checked: boolean } }) => {
    if (e.target.checked) {
      setSelectedIds(tasks.map(t => t.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelect = (id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter(i => i !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const handleExport = () => {
    if (selectedIds.length === 0) {
      message.warning('请选择要导出的任务');
      return;
    }

    if (selectedIds.length === 1) {
      window.open(`/api/tasks/${selectedIds[0]}/export?format=${format}`);
    } else {
      fetch('/api/export/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task_ids: selectedIds, format }),
      }).then(res => {
        res.blob().then(blob => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `batch_export.${format}`;
          a.click();
          URL.revokeObjectURL(url);
        });
      });
    }
  };

  return (
    <div>
      <h2>数据导出</h2>
      
      <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
        <div>
          <span>导出格式：</span>
          <Space.Compact>
            <Button type={format === 'csv' ? 'primary' : 'default'} onClick={() => setFormat('csv')}>CSV</Button>
            <Button type={format === 'json' ? 'primary' : 'default'} onClick={() => setFormat('json')}>JSON</Button>
          </Space.Compact>
        </div>
        <Button type="primary" onClick={handleExport} disabled={selectedIds.length === 0}>
          <DownloadOutlined />
          导出选中 ({selectedIds.length})
        </Button>
      </div>

      <div style={{ background: '#fff', padding: 16, borderRadius: 8 }}>
        <Checkbox checked={selectedIds.length === tasks.length} onChange={handleSelectAll}>
          全选 ({tasks.length})
        </Checkbox>
        <div style={{ marginTop: 16 }}>
          {tasks.map(task => (
            <div key={task.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 8, borderBottom: '1px solid #f0f0f0' }}>
              <Checkbox checked={selectedIds.includes(task.id)} onChange={() => handleSelect(task.id)} />
              <span>{task.title}</span>
              <span style={{ color: '#999', fontSize: 12 }}>- {new Date(task.createdAt).toLocaleString()}</span>
            </div>
          ))}
          {tasks.length === 0 && (
            <div style={{ textAlign: 'center', color: '#999', padding: 24 }}>
              暂无已完成的任务
            </div>
          )}
        </div>
      </div>
    </div>
  );
}