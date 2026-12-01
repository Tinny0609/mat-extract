import { useEffect, useMemo, useState } from 'react';
import { Button, Tabs, Table, Tag, Space, Card, Empty, Progress, Collapse, Drawer, Tooltip, message, Image } from 'antd';
import {
  LeftOutlined, ReloadOutlined, DownloadOutlined, CheckCircleOutlined,
  WarningOutlined, FilePdfOutlined, FileTextOutlined, EyeOutlined,
  SwapOutlined, CloudSyncOutlined, PictureOutlined
} from '@ant-design/icons';
import { useTaskDetail } from '../hooks/useTask';
import { fetchModels, fetchPrompts, fetchFields, syncKnowledge, fetchTaskImages, ExtractedImage } from '../api';
import type { ModelConfig, PromptTemplate, FieldConfig } from '../types';
import type { MergedRecord, MergedField } from '../types/merged';
import { formatFieldLabel, buildFieldLabelMap, SYSTEM_FIELD_LABELS } from '../utils/fieldNormalize';
import { createFieldKeyResolver } from '../utils/fieldAliases';

export function TaskDetail() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const taskId = params.get('/task/id') || window.location.hash.split('/').pop() || '';
  
  const { detail, loading, refetch } = useTaskDetail(taskId);
  const [modelMap, setModelMap] = useState<Record<string, ModelConfig>>({});
  const [prompt, setPrompt] = useState<PromptTemplate | null>(null);
  const [fieldConfig, setFieldConfig] = useState<FieldConfig | null>(null);
  // 字段名统一来源：任务所用「字段设置」的字段名（name → label）
  const fieldLabelMap = useMemo(() => buildFieldLabelMap(fieldConfig?.fields), [fieldConfig]);
  // 字段所属类别（name → category）
  const fieldCategoryMap = useMemo(() => {
    const m: Record<string, string> = {};
    (fieldConfig?.fields || []).forEach((f) => {
      if (typeof f !== 'string' && f.category) m[f.name] = f.category;
    });
    return m;
  }, [fieldConfig]);
  // 类别顺序：优先取字段设置的 categories 键序，缺失时按字段定义出现顺序推导
  const categoryOrder = useMemo(() => {
    const fromCats = fieldConfig?.categories ? Object.keys(fieldConfig.categories) : [];
    if (fromCats.length) return fromCats;
    const seen: string[] = [];
    (fieldConfig?.fields || []).forEach((f) => {
      if (typeof f !== 'string' && f.category && !seen.includes(f.category)) seen.push(f.category);
    });
    return seen;
  }, [fieldConfig]);
  // 字段在「字段设置」中的顺序（用于组内排序）
  const fieldIndexMap = useMemo(() => {
    const m: Record<string, number> = {};
    let i = 0;
    const cats = fieldConfig?.categories;
    if (cats && Object.keys(cats).length) {
      for (const cat of Object.keys(cats)) {
        for (const key of cats[cat] || []) m[key] = i++;
      }
    } else {
      (fieldConfig?.fields || []).forEach((f) => {
        if (typeof f !== 'string') m[f.name] = i++;
      });
    }
    return m;
  }, [fieldConfig]);
  // 字段 key 归一器：把模型输出的变体 key 归一到字段设置字段名
  const resolveFieldKey = useMemo(() => {
    const names = (fieldConfig?.fields || [])
      .map((f) => (typeof f === 'string' ? f : f.name))
      .filter(Boolean) as string[];
    return createFieldKeyResolver(names);
  }, [fieldConfig]);
  const [activeTab, setActiveTab] = useState('comparison');
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [images, setImages] = useState<ExtractedImage[]>([]);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const [traceRecordId, setTraceRecordId] = useState<string>('');
  const [traceField, setTraceField] = useState<string>('');
  const [traceLoading, setTraceLoading] = useState(false);
  const [traceData, setTraceData] = useState<any>(null);

  // 同步到知识库
  const handleSyncToKnowledge = async () => {
    if (!taskId) return;
    setSyncing(true);
    try {
      const res = await syncKnowledge(taskId);
      message.success(res.message || '同步到知识库成功');
    } catch {
      message.error('同步到知识库失败');
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    if (detail?.task) {
      Promise.all([
        fetchModels(),
        fetchPrompts(),
        fetchFields(),
      ]).then(([models, prompts, fields]) => {
        const map: Record<string, ModelConfig> = {};
        models.models.forEach(m => map[m.id] = m);
        setModelMap(map);
        setPrompt(prompts.prompts.find(p => p.id === detail!.task!.promptTemplateId) || null);
        setFieldConfig(fields.configs.find(f => f.id === detail!.task!.fieldConfigId) || null);
      });
    }
  }, [detail]);

  // 加载提取的图片
  const loadImages = async () => {
    if (!taskId) return;
    setImagesLoading(true);
    try {
      const res = await fetchTaskImages(taskId);
      setImages(res.images || []);
    } catch (err) {
      console.error('加载图片失败', err);
      setImages([]);
    } finally {
      setImagesLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'images' && taskId) {
      loadImages();
    }
  }, [activeTab, taskId]);

  // ========== 字段级溯源 ==========
  const [traceIndex, setTraceIndex] = useState<Record<string, { recordId: string; method: string; confidence: string; value: string }>>({});
  const [traceStats, setTraceStats] = useState<any>(null);

  const loadTraces = async () => {
    if (!taskId) return;
    try {
      const res = await fetch(`/api/tasks/${taskId}/traces`).then((r) => r.json());
      const data = res.data || res;
      const index: Record<string, { recordId: string; method: string; confidence: string; value: string }> = {};
      (data.records || []).forEach((rec: any) => {
        (rec.anchors || []).forEach((a: any) => {
          const key = `${rec.gradeName}||${a.field}||${a.value}`;
          if (!index[key]) {
            index[key] = { recordId: rec.recordId, method: a.method, confidence: a.confidence, value: a.value };
          }
        });
      });
      setTraceIndex(index);
      setTraceStats(data.stats);
    } catch {
      setTraceIndex({});
    }
  };

  useEffect(() => {
    if (taskId) loadTraces();
  }, [taskId, detail?.task?.status]);

  const openTrace = async (recordId: string, field: string) => {
    setTraceRecordId(recordId);
    setTraceField(field);
    setTraceOpen(true);
    setTraceLoading(true);
    setTraceData(null);
    try {
      const res = await fetch(
        `/api/tasks/${taskId}/trace-context?recordId=${recordId}&field=${encodeURIComponent(field)}`
      ).then((r) => r.json());
      setTraceData(res.data || res);
    } finally {
      setTraceLoading(false);
    }
  };

  const traceMethodLabels: Record<string, string> = {
    table: '表格单元格',
    labeled: '正文（含字段关键词）',
    exact: '正文（原值命中）',
    fragment: '正文（分句片段）',
    grade: '牌号所在块（弱）',
    none: '未定位',
  };

  const traceMethodColors: Record<string, string> = {
    table: 'green',
    labeled: 'blue',
    exact: 'blue',
    fragment: 'cyan',
    grade: 'orange',
    none: 'default',
  };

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

  const progressStageLabels: Record<string, string> = {
    extracting_a: 'Model A 提取中',
    extracting_b: 'Model B 提取中',
    comparing: '比对中',
    completed: '已完成',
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

  const parseResult = (results: any[]): any[] => {
    const merged = results?.reduce((acc: any[], item: any) => {
      if (item.result) {
        const result = typeof item.result === 'string' ? JSON.parse(item.result) : item.result;
        if (Array.isArray(result)) {
          acc.push(...result);
        } else if (typeof result === 'object' && result !== null) {
          acc.push(result);
        }
      }
      return acc;
    }, []);
    return merged || [];
  };

  const resultA = parseResult(detail?.results?.model_a || []);
  const resultB = parseResult(detail?.results?.model_b || []);
  const diffFields: any[] = detail?.comparison?.result?.diffs || [];
  // 仲裁降级计数（fallback 为 'unclear' | 'error' 时表示该字段未真正经过模型C判定）
  const fallbackCount = diffFields.filter((d: any) => d.fallback).length;
  
  const finalResultData = detail?.comparison?.final;
  const finalResult: any[] = Array.isArray(finalResultData) 
    ? finalResultData 
    : (typeof finalResultData === 'object' && finalResultData !== null ? [finalResultData] : []);

  const getDiffByGrade = (gradeName: string) => {
    return diffFields.filter(d => d.gradeName === gradeName);
  };

  // ========== 合并视图相关 ==========
  const mergedData = detail?.merged as { model_a: MergedRecord[]; model_b: MergedRecord[] } | null;
  const [mergedView, setMergedView] = useState<'model_a' | 'model_b'>('model_a');

  const mergedRecords = mergedView === 'model_a' ? (mergedData?.model_a || []) : (mergedData?.model_b || []);
  const hallucinatedCount = mergedRecords.filter(r => r.isHallucinated).length;
  const conflictedCount = mergedRecords.filter(r => Object.values(r.fields).some(f => (f as MergedField).hasConflict)).length;

  // 渲染幻觉牌号
  const renderGradeCell = (record: MergedRecord) => {
    if (record.isHallucinated) {
      return (
        <Tooltip title={record.hallucinationNote || '原文未检出此牌号'}>
          <span style={{ color: '#999', backgroundColor: '#fff2f0', padding: '2px 8px', borderRadius: 4, border: '1px solid #ffccc7' }}>
            {record.牌号} ⚠️
          </span>
        </Tooltip>
      );
    }
    return <span style={{ fontWeight: 500 }}>{record.牌号}</span>;
  };

  // 渲染合并字段
  const renderMergedField = (field: MergedField) => {
    if (!field.value) return <span style={{ color: '#ccc' }}>—</span>;

    const content = typeof field.value === 'object'
      ? Object.entries(field.value).map(([k, v]) => `${k}: ${v}`).join(', ')
      : String(field.value);

    if (field.hasConflict) {
      const conflictDetail = field.sources
        .map(s => `batch${s.batchIndex}: ${JSON.stringify(s.value)}`)
        .join('\n');
      return (
        <Tooltip title={`字段冲突，各批次值：\n${conflictDetail}`}>
          <span style={{ backgroundColor: '#fffbe6', border: '1px solid #ffe58f', padding: '2px 4px', borderRadius: 4 }}>
            {content} 🔀
          </span>
        </Tooltip>
      );
    }

    return <span>{content}</span>;
  };

  // 统计栏组件
  const MergeStats = () => (
    <Space style={{ marginBottom: 16 }}>
      <Tag color="blue">合并后 {mergedRecords.length} 条</Tag>
      {hallucinatedCount > 0 && (
        <Tag color="red" icon={<WarningOutlined />}>
          ⚠️ 疑似幻觉 {hallucinatedCount} 条
        </Tag>
      )}
      {conflictedCount > 0 && (
        <Tag color="orange" icon={<SwapOutlined />}>
          🔀 字段冲突 {conflictedCount} 条
        </Tag>
      )}
    </Space>
  );

  // 合并视图列定义
  const mergedColumns = [
    {
      title: '牌号',
      dataIndex: '牌号',
      key: '牌号',
      width: 150,
      render: (_: any, record: MergedRecord) => renderGradeCell(record),
    },
    {
      title: '重复次数',
      dataIndex: 'totalCount',
      key: 'totalCount',
      width: 100,
      render: (count: number) => count > 1 ? <Tag color="orange">×{count}</Tag> : '×1',
    },
    {
      title: '来源批次',
      dataIndex: 'sourceBatches',
      key: 'sourceBatches',
      width: 200,
      render: (batches: number[]) => batches.map(b => <Tag key={b} style={{ marginRight: 4 }}>batch{b}</Tag>),
    },
    {
      title: '化学成分 (C)',
      dataIndex: 'C',
      key: 'C',
      width: 80,
      render: (_: any, record: MergedRecord) => renderMergedField(record.fields['C'] || { value: null, sources: [], hasConflict: false }),
    },
    {
      title: '化学成分 (Mn)',
      dataIndex: 'Mn',
      key: 'Mn',
      width: 80,
      render: (_: any, record: MergedRecord) => renderMergedField(record.fields['Mn'] || { value: null, sources: [], hasConflict: false }),
    },
    {
      title: '化学成分 (Si)',
      dataIndex: 'Si',
      key: 'Si',
      width: 80,
      render: (_: any, record: MergedRecord) => renderMergedField(record.fields['Si'] || { value: null, sources: [], hasConflict: false }),
    },
    {
      title: '抗拉强度',
      dataIndex: 'tensileStrength',
      key: 'tensileStrength',
      width: 100,
      render: (_: any, record: MergedRecord) => renderMergedField(record.fields['tensileStrength'] || { value: null, sources: [], hasConflict: false }),
    },
    {
      title: '屈服强度',
      dataIndex: 'yieldStrength',
      key: 'yieldStrength',
      width: 100,
      render: (_: any, record: MergedRecord) => renderMergedField(record.fields['yieldStrength'] || { value: null, sources: [], hasConflict: false }),
    },
  ];

  const comparisonColumns = [
    { 
      title: '字段', 
      dataIndex: 'field', 
      key: 'field', 
      width: 140,
      render: (f: string) => formatFieldLabel(resolveFieldKey(f), fieldLabelMap),
    },
    { 
      title: 'Model A', 
      dataIndex: 'valueA', 
      key: 'valueA', 
      render: (val: string, record: any) => (
        <span style={{ color: record.resolution === '采纳A' ? '#52c41a' : undefined }}>
          {val === '' ? <span style={{color: '#ccc'}}>空</span> : (val || '-')}
        </span>
      )
    },
    { 
      title: 'Model B', 
      dataIndex: 'valueB', 
      key: 'valueB', 
      render: (val: string, record: any) => (
        <span style={{ color: record.resolution === '采纳B' ? '#52c41a' : undefined }}>
          {val === '' ? <span style={{color: '#ccc'}}>空</span> : (val || '-')}
        </span>
      )
    },
    { 
      title: '判定', 
      dataIndex: 'resolution', 
      key: 'resolution', 
      render: (r: string, record: any) => {
        const fb = record?.fallback;
        if (fb) {
          return (
            <Tag color={fb === 'error' ? 'red' : 'orange'}>
              {r}（降级）
            </Tag>
          );
        }
        return <Tag color={r === '采纳A' ? 'blue' : 'green'}>{r}</Tag>;
      }
    },
    { 
      title: '理由', 
      dataIndex: 'reason', 
      key: 'reason', 
      render: (reason: string) => (
        <span style={{ fontSize: 12, color: '#666' }}>{reason || '-'}</span>
      )
    },
  ];

  const resultColumns = [
    {
      title: '字段',
      dataIndex: 'field',
      key: 'field',
      width: 190,
      onCell: (record: any) => (record.isGroupHeader ? { colSpan: 3 } : {}),
      render: (f: string, record: any) =>
        record.isGroupHeader ? (
          <div style={{ fontWeight: 600, color: '#1f1f1f', background: '#fafafa', padding: '2px 8px', borderRadius: 4 }}>
            {f}
          </div>
        ) : (
          formatFieldLabel(resolveFieldKey(f), fieldLabelMap)
        ),
    },
    {
      title: '值',
      dataIndex: 'value',
      key: 'value',
      onCell: (record: any) => (record.isGroupHeader ? { colSpan: 0 } : {}),
    },
    {
      title: '溯源',
      key: 'trace',
      width: 150,
      onCell: (record: any) => (record.isGroupHeader ? { colSpan: 0 } : {}),
      render: (_: any, record: any) => {
        const trace = record.trace;
        if (!trace) return <span style={{ color: '#bbb' }}>—</span>;
        return (
          <Button size="small" type="link" onClick={() => openTrace(trace.recordId, record.traceFieldKey)}>
            <Tag color={traceMethodColors[trace.method] || 'default'} style={{ marginRight: 0 }}>
              {traceMethodLabels[trace.method] || trace.method}
            </Tag>
          </Button>
        );
      },
    },
  ];

  // 按牌号分组记录
  const groupByGrade = (records: any[]): Record<string, any[]> => {
    const groups: Record<string, any[]> = {};
    for (const record of records) {
      const gradeKey = record.gradeName || record.grade_name || record.steel_grade || `未知牌号_${Object.keys(groups).length + 1}`;
      if (!groups[gradeKey]) {
        groups[gradeKey] = [];
      }
      groups[gradeKey].push(record);
    }
    return groups;
  };

  const METADATA_FIELDS = [
    'sourceTaskId', 'sourceFileName', 'sourceFileId', 'sourceTaskTitle', 'sourceStdType',
  ];

  const resultDataSource = (data: Record<string, any>, gradeName?: string) => {
    const entries = Object.entries(data);
    
    const metadataRows: any[] = [];
    const customFieldRows: any[] = [];
    // 类别名 → 字段行（组内按「字段设置」顺序排序）
    const grouped = new Map<string, any[]>();

    // 字段级溯源：按「牌号||字段||值」匹配锚点
    const anchorFor = (fieldKey: string, rawValue: any) => {
      if (!gradeName) return undefined;
      return traceIndex[`${gradeName}||${fieldKey}||${String(rawValue ?? '').trim()}`];
    };
    
    let actualFileName = data.sourceFileName || data.sourceTaskTitle || '';
    
    entries.forEach(([field, value]) => {
      let displayValue = value;
      
      if (field === 'fileName' && (!value || value === null || value === '')) {
        displayValue = actualFileName;
      }
      
      // 展开 customFields 中的字段为独立行
      if (field === 'customFields' && displayValue && typeof displayValue === 'object' && !Array.isArray(displayValue)) {
        Object.entries(displayValue).forEach(([customKey, customValue]) => {
          let cv = customValue;
          if (cv && typeof cv === 'object') {
            cv = JSON.stringify(cv, null, 2);
          }
          customFieldRows.push({
            field: customKey,
            value: cv || '-',
            key: `custom_${customKey}`,
            traceFieldKey: customKey,
            trace: typeof customValue === 'string' ? anchorFor(customKey, customValue) : undefined,
          });
        });
        return;
      }
      
      // 处理其他对象类型字段
      if (displayValue && typeof displayValue === 'object') {
        displayValue = JSON.stringify(displayValue, null, 2);
      }
      
      // 归一到字段设置字段名（用于显示、类别、排序）；溯源仍用原始 key
      const canonical = resolveFieldKey(field);
      const row = {
        field: canonical,
        value: displayValue || '-',
        key: field,
        traceFieldKey: field,
        order: fieldIndexMap[canonical] ?? Number.MAX_SAFE_INTEGER,
        trace: typeof value === 'string' || typeof value === 'number' ? anchorFor(field, value) : undefined,
      };

      if (METADATA_FIELDS.includes(field)) {
        metadataRows.push(row);
      } else {
        const cat = SYSTEM_FIELD_LABELS[canonical]
          ? '系统元数据'
          : fieldCategoryMap[canonical] || '其他字段';
        const list = grouped.get(cat) || [];
        list.push(row);
        grouped.set(cat, list);
      }
    });

    // 输出顺序：来源追溯 → 字段设置的类别（按顺序）→ 其他字段 → 系统元数据 → 自定义字段
    const tailGroups = ['其他字段', '系统元数据', '自定义字段'];
    const orderedCats = [...categoryOrder, ...tailGroups].filter((c, i, arr) => arr.indexOf(c) === i);

    const out: any[] = [];
    if (metadataRows.length) {
      out.push({ key: 'grp_meta', isGroupHeader: true, field: '来源追溯' });
      out.push(...metadataRows);
    }
    for (const cat of orderedCats) {
      const rows = cat === '自定义字段' ? customFieldRows : grouped.get(cat);
      if (!rows || !rows.length) continue;
      out.push({ key: `grp_${cat}`, isGroupHeader: true, field: cat });
      out.push(...rows.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
    }
    return out;
  };

  const handleExport = (format: 'csv' | 'json') => {
    window.open(`/api/tasks/${taskId}/export?format=${format}`);
  };

  if (loading) return <div style={{ textAlign: 'center', padding: 40 }}>加载中...</div>;
  if (!detail) return <div style={{ textAlign: 'center', padding: 40 }}>任务不存在</div>;

  const task = detail.task;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Button onClick={() => window.location.href = '#/tasks'}>
          <LeftOutlined />
          返回任务列表
        </Button>
        <Space.Compact>
          <Button onClick={refetch}>
            <ReloadOutlined />
          </Button>
          <Button
            onClick={handleSyncToKnowledge}
            loading={syncing}
            disabled={detail.task.status !== 'done'}
          >
            <CloudSyncOutlined />
            同步知识库
          </Button>
          <Button
            onClick={() => handleExport('csv')}
            disabled={detail.task.status !== 'done'}
          >
            <DownloadOutlined />
            导出 CSV
          </Button>
          <Button
            onClick={() => handleExport('json')}
            disabled={detail.task.status !== 'done'}
          >
            <DownloadOutlined />
            导出 JSON
          </Button>
        </Space.Compact>
      </div>

      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: 0, marginBottom: 8 }}>
              <Space>
                {task.sourceType === 'file' ? (
                  <FilePdfOutlined style={{ color: '#ff4d4f' }} />
                ) : (
                  <FileTextOutlined style={{ color: '#1890ff' }} />
                )}
                {task.title}
              </Space>
            </h2>
            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
              <span>
                状态: <Tag color={statusColors[task.status]}>{statusLabels[task.status]}</Tag>
              </span>
              {task.progressStage && task.status !== 'done' && task.status !== 'error' && (
                <span>
                  <Progress
                    type="circle"
                    size={28}
                    percent={task.progressTotal ? Math.round((task.progressCurrent || 0) / task.progressTotal * 100) : 0}
                    format={() => ''}
                    style={{ marginRight: 6, verticalAlign: 'middle' }}
                  />
                  {progressStageLabels[task.progressStage] || task.progressStage}
                  {task.progressTotal ? ` ${task.progressCurrent || 0}/${task.progressTotal} 批次` : ''}
                </span>
              )}
              <span>
                来源: <Tag color={task.sourceType === 'file' ? 'orange' : 'blue'}>
                  {task.sourceType === 'file' ? '文件' : '文本'}
                </Tag>
              </span>
              {task.sourceType === 'file' && task.ocrStatus && (
                <span>
                  OCR: <Tag color={ocrStatusColors[task.ocrStatus]}>{ocrStatusLabels[task.ocrStatus]}</Tag>
                </span>
              )}
              {task.originalFileName && (
                <span>原始文件: {task.originalFileName}</span>
              )}
              <span>模型A: {modelMap[task.modelA]?.name || task.modelA}</span>
              <span>模型B: {modelMap[task.modelB]?.name || task.modelB}</span>
              <span>模型C: {modelMap[task.modelC]?.name || task.modelC}</span>
              <span>提示词: {prompt?.name || '-'}</span>
              <span>字段配置: {fieldConfig?.name || '-'}</span>
              <span>创建时间: {new Date(task.createdAt).toLocaleString()}</span>
            </div>
          </div>
          
          {task.sourceType === 'file' && task.fileId && (
                <Button
                  type="primary"
                  onClick={() => setShowPdfPreview(true)}
                  style={{ marginLeft: 16 }}
                >
                  <EyeOutlined />
                  预览PDF
                </Button>
              )}
              {task.status === 'done' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 8, background: '#f6ffed', borderRadius: 6 }}>
              <CheckCircleOutlined style={{ color: '#52c41a', fontSize: 20 }} />
              <span style={{ color: '#52c41a', fontWeight: 'bold' }}>任务已完成</span>
            </div>
          )}
        </div>
      </Card>

      <Tabs activeKey={activeTab} onChange={setActiveTab} items={[
        {
          key: 'merged',
          label: mergedData ? (
            <span>
              <SwapOutlined style={{ marginRight: 4 }} />
              合并视图
              {mergedRecords.length > 0 && ` (${mergedRecords.length})`}
            </span>
          ) : '合并视图',
          children: (
            <Card>
              {!mergedData ? (
                <Empty description="合并结果尚未生成（需要重新执行提取任务）" />
              ) : mergedRecords.length === 0 ? (
                <Empty description="暂无合并结果" />
              ) : (
                <div>
                  <div style={{ marginBottom: 16 }}>
                    <Space>
                      <Button
                        type={mergedView === 'model_a' ? 'primary' : 'default'}
                        onClick={() => setMergedView('model_a')}
                      >
                        Model A ({mergedData.model_a.length} 条)
                      </Button>
                      <Button
                        type={mergedView === 'model_b' ? 'primary' : 'default'}
                        onClick={() => setMergedView('model_b')}
                      >
                        Model B ({mergedData.model_b.length} 条)
                      </Button>
                    </Space>
                  </div>
                  <MergeStats />
                  <Table
                    columns={mergedColumns}
                    dataSource={mergedRecords.map((r, i) => ({ ...r, key: i }))}
                    pagination={false}
                    scroll={{ x: 800, y: 500 }}
                    size="small"
                  />
                </div>
              )}
            </Card>
          )
        },
        {
          key: 'text',
          label: '原始文本',
          children: (
            <Card>
              {task.sourceType === 'file' && task.ocrText && (
                <pre style={{ 
                  whiteSpace: 'pre-wrap', 
                  wordBreak: 'break-all', 
                  padding: 16, 
                  background: '#f6ffed', 
                  borderRadius: 6,
                  maxHeight: 400,
                  overflowY: 'auto',
                  marginBottom: 16
                }}>
                  OCR识别文本：{task.ocrText}
                </pre>
              )}
              <pre style={{ 
                whiteSpace: 'pre-wrap', 
                wordBreak: 'break-all', 
                padding: 16, 
                background: '#fafafa', 
                borderRadius: 6,
                maxHeight: 400,
                overflowY: 'auto'
              }}>
                {task.inputText || '无输入文本'}
              </pre>
            </Card>
          )
        },
        {
          key: 'modelA',
          label: `Model A 提取结果 (${resultA.length} 条)`,
          children: (
            <Card title={`模型: ${modelMap[task.modelA]?.name || task.modelA}`}>
              {resultA.length > 0 ? (
                (() => {
                  const groupedA = groupByGrade(resultA);
                  const gradeNamesA = Object.keys(groupedA);
                  return (
                    <div>
                      <div style={{ marginBottom: 12, color: '#666' }}>
                        共识别 {gradeNamesA.length} 个不同牌号，{resultA.length} 条原始记录
                        {gradeNamesA.length < resultA.length && (
                          <Tag color="blue" style={{ marginLeft: 8 }}>
                            {resultA.length - gradeNamesA.length} 条重复
                          </Tag>
                        )}
                      </div>
                      <Collapse 
                        defaultActiveKey="0"
                        items={gradeNamesA.map((gradeName, idx) => ({
                          key: String(idx),
                          label: (
                            <span>
                              {gradeName}
                              {groupedA[gradeName].length > 1 && (
                                <Tag color="orange" style={{ marginLeft: 8 }}>
                                  ×{groupedA[gradeName].length}
                                </Tag>
                              )}
                            </span>
                          ),
                          children: (
                            <div>
                              {groupedA[gradeName].length > 1 && (
                                <div style={{ marginBottom: 12 }}>
                                  <Tag color="processing">该牌号在多个批次中被提取</Tag>
                                </div>
                              )}
                              {groupedA[gradeName].map((record, recIdx) => (
                                <div key={recIdx} style={{ marginBottom: 16 }}>
                                  <div style={{ fontWeight: 'bold', marginBottom: 8, color: '#1890ff' }}>
                                    批次记录 {recIdx + 1}
                                  </div>
                                  <Table
                                    columns={resultColumns}
                                    dataSource={resultDataSource(record, gradeName)}
                                    pagination={false}
                                    size="small"
                                  />
                                </div>
                              ))}
                            </div>
                          )
                        }))}
                      />
                    </div>
                  );
                })()
              ) : (
                <Empty description="暂无提取结果" />
              )}
            </Card>
          )
        },
        {
          key: 'modelB',
          label: `Model B 提取结果 (${resultB.length} 条)`,
          children: (
            <Card title={`模型: ${modelMap[task.modelB]?.name || task.modelB}`}>
              {resultB.length > 0 ? (
                (() => {
                  const groupedB = groupByGrade(resultB);
                  const gradeNamesB = Object.keys(groupedB);
                  return (
                    <div>
                      <div style={{ marginBottom: 12, color: '#666' }}>
                        共识别 {gradeNamesB.length} 个不同牌号，{resultB.length} 条原始记录
                        {gradeNamesB.length < resultB.length && (
                          <Tag color="blue" style={{ marginLeft: 8 }}>
                            {resultB.length - gradeNamesB.length} 条重复
                          </Tag>
                        )}
                      </div>
                      <Collapse 
                        defaultActiveKey="0"
                        items={gradeNamesB.map((gradeName, idx) => ({
                          key: String(idx),
                          label: (
                            <span>
                              {gradeName}
                              {groupedB[gradeName].length > 1 && (
                                <Tag color="orange" style={{ marginLeft: 8 }}>
                                  ×{groupedB[gradeName].length}
                                </Tag>
                              )}
                            </span>
                          ),
                          children: (
                            <div>
                              {groupedB[gradeName].length > 1 && (
                                <div style={{ marginBottom: 12 }}>
                                  <Tag color="processing">该牌号在多个批次中被提取</Tag>
                                </div>
                              )}
                              {groupedB[gradeName].map((record, recIdx) => (
                                <div key={recIdx} style={{ marginBottom: 16 }}>
                                  <div style={{ fontWeight: 'bold', marginBottom: 8, color: '#1890ff' }}>
                                    批次记录 {recIdx + 1}
                                  </div>
                                  <Table
                                    columns={resultColumns}
                                    dataSource={resultDataSource(record, gradeName)}
                                    pagination={false}
                                    size="small"
                                  />
                                </div>
                              ))}
                            </div>
                          )
                        }))}
                      />
                    </div>
                  );
                })()
              ) : (
                <Empty description="暂无提取结果" />
              )}
            </Card>
          )
        },
        {
          key: 'comparison',
          label: `Model C 比对结果 (${finalResult.length} 条)`,
          children: (
            detail.comparison ? (
              <div>
                <Card 
                  title={`比对模型: ${modelMap[task.modelC]?.name || task.modelC}`}
                  style={{ marginBottom: 16 }}
                >
                  <div style={{ marginBottom: 12 }}>
                    <h4 style={{ marginBottom: 12 }}>差异比对详情</h4>
                    {fallbackCount > 0 && (
                      <div style={{
                        marginBottom: 12,
                        padding: '8px 12px',
                        background: '#fffbe6',
                        border: '1px solid #ffe58f',
                        borderRadius: 4,
                        fontSize: 13,
                        color: '#d46b08',
                      }}>
                        本次仲裁有 {fallbackCount} 处降级（未真正经过模型C判定，已默认采纳A）
                      </div>
                    )}
                    {diffFields.length > 0 ? (
                      (() => {
                        const groupedDiffs: Record<string, any[]> = diffFields.reduce((acc, diff) => {
                          const key = diff.gradeName || '未知牌号';
                          if (!acc[key]) acc[key] = [];
                          acc[key].push(diff);
                          return acc;
                        }, {} as Record<string, any[]>);
                        return (
                          <Collapse 
                            items={Object.entries(groupedDiffs).map(([gradeName, diffList], idx) => ({
                              key: String(idx),
                              label: (
                                <span>
                                  {gradeName}
                                  <Tag color="warning" style={{ marginLeft: 8 }}>
                                    {diffList.length} 处差异
                                  </Tag>
                                </span>
                              ),
                              children: (
                                <Table
                                  columns={comparisonColumns}
                                  dataSource={diffList.map((d: any, i: number) => ({ ...d, key: `${d.gradeName}_${d.field}_${i}` }))}
                                  pagination={false}
                                  size="small"
                                />
                              )
                            }))}
                          />
                        );
                      })()
                    ) : (
                      <Empty description="两个模型提取结果完全一致，无需比对" />
                    )}
                  </div>
                </Card>

                <Card title={`最终结果 (共 ${finalResult.length} 条)`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
                    <CheckCircleOutlined style={{ color: '#52c41a' }} />
                    <span style={{ color: '#52c41a', fontWeight: 'bold' }}>
                      已通过 Model C 比对验证
                    </span>
                    {traceStats && traceStats.anchors > 0 && (
                      <>
                        <Tag color="blue">溯源锚点 {traceStats.anchors}</Tag>
                        <Tag color="green">
                          强锚点 {['table', 'labeled', 'exact'].reduce((s, m) => s + (traceStats.byMethod?.[m] || 0), 0)}
                        </Tag>
                        {traceStats.byMethod?.grade > 0 && (
                          <Tag color="orange">弱锚点（仅牌号定位）{traceStats.byMethod.grade}</Tag>
                        )}
                      </>
                    )}
                  </div>
                  {finalResult.length > 0 ? (
                    (() => {
                      const finalGrouped = groupByGrade(finalResult);
                      const finalGradeNames = Object.keys(finalGrouped);
                      return (
                        <div>
                          <div style={{ marginBottom: 12, color: '#666' }}>
                            共 {finalGradeNames.length} 个不同牌号
                          </div>
                          <Collapse 
                            defaultActiveKey="0"
                            items={finalGradeNames.map((gradeName, index) => {
                              const records = finalGrouped[gradeName];
                              const gradeDiffs = getDiffByGrade(gradeName);
                              const hasDiff = gradeDiffs.length > 0;
                              return {
                                key: String(index),
                                label: (
                                  <span>
                                    {gradeName}
                                    {hasDiff && (
                                      <Tag color="warning" style={{ marginLeft: 8 }}>有差异</Tag>
                                    )}
                                  </span>
                                ),
                                children: (
                                  <div>
                                    {records.length > 1 && (
                                      <div style={{ marginBottom: 12 }}>
                                        <Tag color="processing">警告：相同牌号出现 {records.length} 次</Tag>
                                      </div>
                                    )}
                                    {hasDiff && (
                                      <div style={{ marginBottom: 16, padding: 12, background: '#fff7e6', borderRadius: 6 }}>
                                        <h5 style={{ margin: 0, marginBottom: 8, color: '#d46b08' }}>差异字段：</h5>
                                        <Table
                                          columns={comparisonColumns}
                                          dataSource={gradeDiffs.map((d, i) => ({ ...d, key: `${d.gradeName}_${d.field}_${i}` }))}
                                          pagination={false}
                                          size="small"
                                        />
                                      </div>
                                    )}
                                    {records.map((record, recIdx) => (
                                      <div key={recIdx} style={{ marginBottom: 16 }}>
                                        {records.length > 1 && (
                                          <div style={{ fontWeight: 'bold', marginBottom: 8, color: '#1890ff' }}>
                                            记录 {recIdx + 1}
                                          </div>
                                        )}
                                        <Table
                                          columns={resultColumns}
                                          dataSource={resultDataSource(record, gradeName)}
                                          pagination={false}
                                          size="small"
                                        />
                                      </div>
                                    ))}
                                  </div>
                                )
                              };
                            })}
                          />
                        </div>
                      );
                    })()
                  ) : (
                    <Empty description="暂无最终结果" />
                  )}
                </Card>
              </div>
            ) : (
              <Card>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40 }}>
                  <WarningOutlined style={{ color: '#faad14', fontSize: 24, marginRight: 12 }} />
                  <span>比对结果尚未生成</span>
                </div>
              </Card>
            )
          )
        },
        {
          key: 'images',
          label: (
            <span>
              <PictureOutlined style={{ marginRight: 4 }} />
              提取图片
              {images.length > 0 && ` (${images.length})`}
            </span>
          ),
          children: (
            <Card
              extra={
                <Button size="small" onClick={loadImages} loading={imagesLoading}>
                  <ReloadOutlined /> 刷新
                </Button>
              }
            >
              {imagesLoading ? (
                <div style={{ textAlign: 'center', padding: 40 }}>
                  <Progress type="circle" percent={100} status="active" size={40} />
                  <div style={{ marginTop: 12, color: '#999' }}>加载中...</div>
                </div>
              ) : images.length === 0 ? (
                <Empty description="暂无提取的图片" />
              ) : (
                <div>
                  <div style={{ marginBottom: 16, color: '#666' }}>
                    共提取 {images.length} 张图片
                  </div>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                    gap: 16,
                  }}>
                    {images.map((img) => (
                      <Card
                        key={img.id}
                        size="small"
                        hoverable
                        style={{ overflow: 'hidden' }}
                        bodyStyle={{ padding: 0 }}
                      >
                        <div
                          style={{
                            width: '100%',
                            height: 180,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: '#fafafa',
                            overflow: 'hidden',
                          }}
                        >
                          <Image
                            src={img.imageUrl}
                            alt={img.imageName || '提取图片'}
                            width="100%"
                            height="100%"
                            style={{ objectFit: 'contain' }}
                            preview={{
                              mask: <EyeOutlined />,
                            }}
                          />
                        </div>
                        <div style={{ padding: 12 }}>
                          <div style={{
                            fontWeight: 500,
                            fontSize: 13,
                            marginBottom: 6,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }} title={img.imageName || ''}>
                            {img.imageName || `图片 ${img.imageIndex + 1}`}
                          </div>
                          {img.imageCaption && (
                            <div style={{
                              fontSize: 12,
                              color: '#666',
                              marginBottom: 6,
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            }} title={img.imageCaption}>
                              📝 {img.imageCaption}
                            </div>
                          )}
                          {img.imageDescription && (
                            <div style={{
                              fontSize: 12,
                              color: '#999',
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            }} title={img.imageDescription}>
                              {img.imageDescription}
                            </div>
                          )}
                          <div style={{
                            fontSize: 11,
                            color: '#bbb',
                            marginTop: 8,
                          }}>
                            {img.fileSize && `${(img.fileSize / 1024).toFixed(1)} KB`}
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          )
        }
      ]} />

      <Drawer
        title={`PDF预览 - ${task.originalFileName || '文件'}`}
        placement="right"
        onClose={() => setShowPdfPreview(false)}
        open={showPdfPreview}
        width={600}
        extra={
          <Space>
            <Button
              onClick={() => {
                window.open(`/api/files/${task.fileId}/download`, '_blank');
              }}
            >
              <DownloadOutlined />
              下载文件
            </Button>
          </Space>
        }
      >
        <div style={{ height: 'calc(100vh - 180px)', display: 'flex', flexDirection: 'column' }}>
          {task.sourceType === 'file' && task.fileId && task.originalFileName?.toLowerCase().endsWith('.pdf') ? (
            <div style={{ flex: 1, overflow: 'auto', background: '#f5f5f5', borderRadius: 8, padding: 16 }}>
              <object
                data={`/api/files/${task.fileId}/download`}
                type="application/pdf"
                style={{ width: '100%', height: '100%', minHeight: '500px' }}
                title={task.originalFileName}
              >
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#999' }}>
                  <FilePdfOutlined style={{ fontSize: 48, marginBottom: 16 }} />
                  <p>无法直接预览PDF，请点击下载按钮查看</p>
                  <Button
                    type="primary"
                    onClick={() => {
                      window.open(`/api/files/${task.fileId}/download`, '_blank');
                    }}
                    style={{ marginTop: 16 }}
                  >
                    <DownloadOutlined />
                    下载PDF
                  </Button>
                </div>
              </object>
            </div>
          ) : task.sourceType === 'file' && task.fileId ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#f5f5f5', borderRadius: 8, padding: 16 }}>
              <FileTextOutlined style={{ fontSize: 48, marginBottom: 16, color: '#1890ff' }} />
              <p>当前文件不是PDF格式</p>
              <p style={{ color: '#999', fontSize: 12 }}>{task.originalFileName}</p>
              <Button
                type="primary"
                onClick={() => {
                  window.open(`/api/files/${task.fileId}/download`, '_blank');
                }}
                style={{ marginTop: 16 }}
              >
                <DownloadOutlined />
                下载文件
              </Button>
            </div>
          ) : (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#999' }}>
              <WarningOutlined style={{ fontSize: 48, marginBottom: 16 }} />
              <p>没有关联的文件</p>
            </div>
          )}
        </div>
      </Drawer>

      <Drawer
        title={`字段溯源 — ${traceField}`}
        placement="right"
        onClose={() => setTraceOpen(false)}
        open={traceOpen}
        width={720}
      >
        {traceLoading ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <Progress type="circle" percent={100} status="active" size={40} />
            <div style={{ marginTop: 12, color: '#999' }}>加载原文证据...</div>
          </div>
        ) : !traceData ? (
          <Empty description="未找到溯源信息" />
        ) : (
          <div>
            <Space wrap style={{ marginBottom: 16 }}>
              <Tag color={traceMethodColors[traceData.anchor?.method] || 'default'}>
                {traceMethodLabels[traceData.anchor?.method] || traceData.anchor?.method}
              </Tag>
              <Tag>{traceData.anchor?.confidence === 'high' ? '高置信' : traceData.anchor?.confidence === 'medium' ? '中置信' : '低置信'}</Tag>
              <span style={{ color: '#666' }}>
                第 {traceData.anchor?.pageNum} 页
                {traceData.anchor?.bbox ? ` · bbox [${traceData.anchor.bbox.join(', ')}]` : ''}
              </span>
            </Space>

            {traceData.table && (
              <Card size="small" title="表格定位" style={{ marginBottom: 16 }}>
                <div style={{ lineHeight: 2 }}>
                  <div>
                    表头：<strong>{[traceData.table.groupHeader, traceData.table.colHeader].filter(Boolean).join(' > ') || '—'}</strong>
                  </div>
                  <div>
                    行标识：<strong>{traceData.table.rowLabel || '—'}</strong>
                  </div>
                  <div>
                    单元格原文：<Tag color="green">{traceData.table.cell || '—'}</Tag>
                  </div>
                </div>
              </Card>
            )}

            {traceData.imageUrl && traceData.pageWidth && traceData.pageHeight ? (
              <div style={{ marginBottom: 16 }}>
                <div style={{ marginBottom: 8, color: '#666' }}>原文页图（红框为命中区域）</div>
                <div style={{ border: '1px solid #eee', borderRadius: 6, overflow: 'hidden', background: '#fafafa' }}>
                  <div style={{ position: 'relative', display: 'block' }}>
                    <img src={traceData.imageUrl} alt="原文页面" style={{ display: 'block', width: '100%' }} />
                    {traceData.anchor?.bbox && (
                      <div
                        style={{
                          position: 'absolute',
                          left: `${(traceData.anchor.bbox[0] / traceData.pageWidth) * 100}%`,
                          top: `${(traceData.anchor.bbox[1] / traceData.pageHeight) * 100}%`,
                          width: `${((traceData.anchor.bbox[2] - traceData.anchor.bbox[0]) / traceData.pageWidth) * 100}%`,
                          height: `${((traceData.anchor.bbox[3] - traceData.anchor.bbox[1]) / traceData.pageHeight) * 100}%`,
                          border: '2px solid #f5222d',
                          boxShadow: '0 0 0 9999px rgba(0,0,0,0.06)',
                          pointerEvents: 'none',
                        }}
                      />
                    )}
                  </div>
                </div>
                <div style={{ marginTop: 8 }}>
                  <Button size="small" onClick={() => window.open(traceData.imageUrl, '_blank')}>
                    查看原图
                  </Button>
                </div>
              </div>
            ) : (
              <div style={{ marginBottom: 16, padding: 12, background: '#fffbe6', borderRadius: 6, color: '#ad6800' }}>
                该页无落盘页图，仅提供文本证据。
              </div>
            )}

            {traceData.blockContent && (
              <Collapse
                items={[
                  {
                    key: 'block',
                    label: `命中块原文（${traceData.anchor?.blockLabel || 'block'}）`,
                    children: (
                      <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: 12, margin: 0, maxHeight: 320, overflow: 'auto' }}>
                        {traceData.blockContent}
                      </pre>
                    ),
                  },
                ]}
              />
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
