import { useState, useEffect } from 'react';
import {
  Card, Statistic, Row, Col, Tabs, Table, Tag, Space, Button,
  Collapse, Descriptions, Empty, message, Popconfirm, Spin, Alert
} from 'antd';
import {
  DatabaseOutlined, FileTextOutlined, WarningOutlined,
  CheckCircleOutlined, ReloadOutlined, SyncOutlined
} from '@ant-design/icons';
import {
  fetchKnowledgeStats, reloadKnowledge, fetchKnowledgeEntries, fetchFieldMappings
} from '../api';

interface KnowledgeStats {
  total: number;
  byType: Record<string, number>;
  standardGrades: Record<string, number>;
  deliveryStatusBlacklist: number;
  fieldAliases: number;
}

interface StandardGradesData {
  stdNo: string;
  title: string;
  grades: Array<{ grade: string; category: string; note?: string }>;
  count: number;
}

interface HallucinatedData {
  stdNo: string;
  title: string;
  hallucinatedGrades: Array<{ grade: string; source: string; reason: string }>;
  count: number;
}

const ENTRY_TYPE_LABELS: Record<string, string> = {
  standard_info: '标准牌号基准',
  hallucinated_grade: '幻觉牌号',
  hallucination_pattern: '系统性幻觉模式',
  field_alias: '字段别名映射',
  delivery_status_blacklist: '交货状态黑名单',
  extraction_result: '提取结果',
  knowledge_doc: '知识库文档',
};

export function KnowledgeBase() {
  const [stats, setStats] = useState<KnowledgeStats | null>(null);
  const [stdGrades, setStdGrades] = useState<Record<string, StandardGradesData>>({});
  const [hallucinated, setHallucinated] = useState<Record<string, HallucinatedData>>({});
  const [patterns, setPatterns] = useState<any[]>([]);
  const [fieldAliases, setFieldAliases] = useState<any[]>([]);
  const [blacklist, setBlacklist] = useState<string[]>([]);
  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloading, setReloading] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      const [statsRes, entriesRes, mappingsRes] = await Promise.all([
        fetchKnowledgeStats(),
        fetchKnowledgeEntries({ pageSize: 100 }),
        fetchFieldMappings(),
      ]);

      setStats(statsRes);
      setEntries(entriesRes.data || []);
      setFieldAliases(mappingsRes.mappings || []);

      // 按 entryType 分组处理
      const grouped: Record<string, any[]> = {};
      for (const entry of entriesRes.data || []) {
        const type = entry.entry_type || entry.entryType;
        if (!grouped[type]) grouped[type] = [];
        grouped[type].push(entry);
      }

      // 解析 standard_info
      const stdMap: Record<string, StandardGradesData> = {};
      for (const entry of grouped['standard_info'] || []) {
        const title = entry.title || '';
        const metadata = entry.metadataJson ? JSON.parse(entry.metadataJson) : {};
        const stdNo = metadata.stdNo || title;
        const grades = JSON.parse(entry.content || '[]');
        stdMap[stdNo] = {
          stdNo,
          title,
          grades,
          count: grades.length,
        };
      }
      setStdGrades(stdMap);

      // 解析 hallucinated_grade
      const hallMap: Record<string, HallucinatedData> = {};
      for (const entry of grouped['hallucinated_grade'] || []) {
        const title = entry.title || '';
        const metadata = entry.metadataJson ? JSON.parse(entry.metadataJson) : {};
        const stdNo = metadata.stdNo || title;
        const items = JSON.parse(entry.content || '[]');
        hallMap[stdNo] = {
          stdNo,
          title,
          hallucinatedGrades: items,
          count: items.length,
        };
      }
      setHallucinated(hallMap);

      // 解析 hallucination_pattern
      const patternEntry = grouped['hallucination_pattern']?.[0];
      if (patternEntry) {
        setPatterns(JSON.parse(patternEntry.content || '[]'));
      }

      // 解析 field_alias
      const aliasEntry = grouped['field_alias']?.[0];
      if (aliasEntry) {
        setFieldAliases(JSON.parse(aliasEntry.content || '[]'));
      }

      // 解析 delivery_status_blacklist
      const blacklistEntry = grouped['delivery_status_blacklist']?.[0];
      if (blacklistEntry) {
        setBlacklist(JSON.parse(blacklistEntry.content || '[]'));
      }
    } catch (err) {
      console.error('[知识库] 加载失败', err);
      message.error('加载知识库失败');
    } finally {
      setLoading(false);
    }
  }

  async function handleReload() {
    setReloading(true);
    try {
      await reloadKnowledge();
      message.success('知识库缓存已重新加载');
      await loadData();
    } catch {
      message.error('重新加载失败');
    } finally {
      setReloading(false);
    }
  }

  const stdGradesColumns = [
    { title: '牌号', dataIndex: 'grade', key: 'grade', width: 120 },
    { title: '类别', dataIndex: 'category', key: 'category', width: 180 },
    { title: '备注', dataIndex: 'note', key: 'note', render: (n: string) => n || '-' },
  ];

  const hallGradesColumns = [
    { title: '幻觉牌号', dataIndex: 'grade', key: 'grade', width: 120 },
    { title: '来源', dataIndex: 'source', key: 'source', width: 150 },
    { title: '原因', dataIndex: 'reason', key: 'reason' },
  ];

  const patternColumns = [
    { title: '模式', dataIndex: 'pattern', key: 'pattern', width: 150 },
    { title: '表现', dataIndex: 'manifestation', key: 'manifestation', width: 250 },
    { title: '根因', dataIndex: 'rootCause', key: 'rootCause', width: 250 },
    { title: '修复方向', dataIndex: 'fixDirection', key: 'fixDirection' },
  ];

  const aliasColumns = [
    {
      title: '标准字段名',
      dataIndex: 'standardField',
      key: 'standardField',
      width: 200,
      render: (text: string) => <code style={{ fontWeight: 600, color: '#1890ff' }}>{text}</code>,
    },
    {
      title: '分类',
      dataIndex: 'category',
      key: 'category',
      width: 120,
      render: (cat: string) => cat ? <Tag color="blue">{cat}</Tag> : '-',
    },
    {
      title: '同义变体',
      dataIndex: 'variants',
      key: 'variants',
      render: (variants: string[]) => {
        if (!variants || !Array.isArray(variants)) {
          return '-';
        }
        return (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {variants.map((v, i) => {
              const isChinese = /[\u4e00-\u9fa5]/.test(v);
              return (
                <Tag
                  key={i}
                  style={{
                    margin: 0,
                    fontSize: 12,
                    background: isChinese ? '#f0f5ff' : '#f6ffed',
                    borderColor: isChinese ? '#adc6ff' : '#b7eb8f',
                    color: isChinese ? '#2f54eb' : '#389e0d',
                  }}
                >
                  {v}
                </Tag>
              );
            })}
          </div>
        );
      },
    },
    {
      title: '变体数',
      dataIndex: 'variantCount',
      key: 'variantCount',
      width: 80,
      align: 'center' as const,
      sorter: (a: any, b: any) => a.variantCount - b.variantCount,
      render: (count: number) => <span style={{ fontWeight: 'bold', color: count > 5 ? '#cf1322' : '#666' }}>{count}</span>,
    },
  ];

  const entriesColumns = [
    { title: '类型', dataIndex: 'entryType', key: 'entryType', width: 200,
      render: (t: string) => <Tag color="blue">{ENTRY_TYPE_LABELS[t] || t}</Tag> },
    { title: '标题', dataIndex: 'title', key: 'title', ellipsis: true },
    { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 180,
      render: (d: string) => d ? new Date(d).toLocaleString() : '-' },
  ];

  const stdNoList = ['GB/T 699-2015', 'GB/T 711-2017', 'GB/T 712-2022'];

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 60 }}>
        <Spin size="large" />
        <div style={{ marginTop: 16 }}>加载知识库...</div>
      </div>
    );
  }

  return (
    <div>
      {/* 页面头部 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>
          <DatabaseOutlined style={{ marginRight: 8 }} />
          材料标准知识库
        </h2>
        <Space>
          <Popconfirm
            title="重新加载知识库缓存？"
            onConfirm={handleReload}
            okText="确定"
            cancelText="取消"
          >
            <Button icon={<ReloadOutlined spin={reloading} />} loading={reloading}>
              重载缓存
            </Button>
          </Popconfirm>
          <Button onClick={loadData} icon={<SyncOutlined />}>
            刷新
          </Button>
        </Space>
      </div>

      {/* 统计卡片 */}
      {stats && (
        <Row gutter={16} style={{ marginBottom: 16 }}>
          <Col span={6}>
            <Card>
              <Statistic title="知识条目总数" value={stats.total} prefix={<DatabaseOutlined />} />
            </Card>
          </Col>
          <Col span={6}>
            <Card>
              <Statistic
                title="标准牌号（3个标准）"
                value={Object.values(stats.standardGrades || {}).reduce((a, b) => a + b, 0)}
                prefix={<CheckCircleOutlined style={{ color: '#52c41a' }} />}
              />
            </Card>
          </Col>
          <Col span={6}>
            <Card>
              <Statistic
                title="已知幻觉牌号"
                value={(stats.byType as Record<string, number>)['hallucinated_grade'] || 0}
                prefix={<WarningOutlined style={{ color: '#ff4d4f' }} />}
              />
            </Card>
          </Col>
          <Col span={6}>
            <Card>
              <Statistic
                title="交货状态黑名单"
                value={stats.deliveryStatusBlacklist}
                prefix={<FileTextOutlined />}
              />
            </Card>
          </Col>
        </Row>
      )}

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'overview',
            label: '📊 总览',
            children: (
              <Card>
                <Descriptions title="知识库统计" column={2} bordered>
                  <Descriptions.Item label="标准牌号">
                    <Tag color="green">GB/T 699-2015: {stdGrades['GB/T 699-2015']?.count || 0}个</Tag>
                    <Tag color="green">GB/T 711-2017: {stdGrades['GB/T 711-2017']?.count || 0}个</Tag>
                    <Tag color="green">GB/T 712-2022: {stdGrades['GB/T 712-2022']?.count || 0}个</Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="已知幻觉牌号">
                    <Tag color="red">GB/T 699: {hallucinated['GB/T 699-2015']?.count || 0}个</Tag>
                    <Tag color="red">GB/T 711: {hallucinated['GB/T 711-2017']?.count || 0}个</Tag>
                    <Tag color="red">GB/T 712: {hallucinated['GB/T 712-2022']?.count || 0}个</Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="系统性幻觉模式">{patterns.length} 种</Descriptions.Item>
                  <Descriptions.Item label="字段别名">{fieldAliases.length} 个</Descriptions.Item>
                  <Descriptions.Item label="交货状态黑名单">{blacklist.join(' / ')}</Descriptions.Item>
                </Descriptions>
              </Card>
            ),
          },
          {
            key: 'grades',
            label: '🔢 标准牌号',
            children: (
              <Collapse
                defaultActiveKey={['GB/T 699-2015', 'GB/T 711-2017', 'GB/T 712-2022']}
                items={stdNoList.map(stdNo => ({
                  key: stdNo,
                  label: (
                    <Space>
                      <FileTextOutlined />
                      {stdGrades[stdNo]?.title || stdNo}
                      <Tag color="green">{stdGrades[stdNo]?.count || 0} 个牌号</Tag>
                    </Space>
                  ),
                  children: (
                    <Table
                      columns={stdGradesColumns}
                      dataSource={(stdGrades[stdNo]?.grades || []).map((g, i) => ({ ...g, key: i }))}
                      pagination={{ pageSize: 20 }}
                      size="small"
                    />
                  ),
                }))}
              />
            ),
          },
          {
            key: 'hallucinated',
            label: '⚠️ 幻觉牌号',
            children: (
              <Collapse
                defaultActiveKey={['GB/T 699-2015', 'GB/T 711-2017', 'GB/T 712-2022']}
                items={Object.entries(hallucinated).map(([stdNo, data]) => ({
                  key: stdNo,
                  label: (
                    <Space>
                      <WarningOutlined style={{ color: '#ff4d4f' }} />
                      {data.title || stdNo}
                      <Tag color="red">{data.count} 个幻觉牌号</Tag>
                    </Space>
                  ),
                  children: data.hallucinatedGrades.length > 0 ? (
                    <Table
                      columns={hallGradesColumns}
                      dataSource={data.hallucinatedGrades.map((g, i) => ({ ...g, key: i }))}
                      pagination={false}
                      size="small"
                    />
                  ) : (
                    <Empty description="暂无数据" />
                  ),
                }))}
              />
            ),
          },
          {
            key: 'patterns',
            label: '🔍 系统性幻觉模式',
            children: (
              patterns.length > 0 ? (
                <Table
                  columns={patternColumns}
                  dataSource={patterns.map((p, i) => ({ ...p, key: i }))}
                  pagination={false}
                  size="small"
                />
              ) : (
                <Empty description="暂无数据" />
              )
            ),
          },
          {
            key: 'aliases',
            label: '🔄 字段别名映射',
            children: (
              <div>
                <Alert
                  message="字段别名说明"
                  description="这些别名在数据合并时会自动归一化为标准名称，例如：化学成分_C → C，std_no → stdNo"
                  type="info"
                  showIcon
                  style={{ marginBottom: 16 }}
                />
                {fieldAliases.length > 0 ? (
                  <Table
                    columns={aliasColumns}
                    dataSource={fieldAliases.map((a, i) => ({ ...a, key: i }))}
                    pagination={{ pageSize: 20 }}
                    size="small"
                  />
                ) : (
                  <Empty description="暂无数据" />
                )}
              </div>
            ),
          },
          {
            key: 'entries',
            label: '📋 知识条目列表',
            children: (
              entries.length > 0 ? (
                <Table
                  columns={entriesColumns}
                  dataSource={entries.map((e, i) => ({ ...e, key: i }))}
                  pagination={{ pageSize: 20 }}
                  size="small"
                />
              ) : (
                <Empty description="暂无数据，请先运行 npm run db:seed-knowledge 初始化知识库" />
              )
            ),
          },
        ]}
      />
    </div>
  );
}
