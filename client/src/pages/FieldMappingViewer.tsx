import { useState, useEffect, useMemo } from 'react';
import { Table, Tag, Input, Card, Row, Col, Statistic, Empty, Spin } from 'antd';
import { SwapOutlined, SearchOutlined } from '@ant-design/icons';
import { fetchFieldMappings, type FieldMapping } from '../api';

const CATEGORY_COLORS: Record<string, string> = {
  '基础信息': 'blue',
  '力学性能': 'gold',
  '氢脆相关': 'red',
  '氢环境': 'orange',
  '氢渗透': 'purple',
  '研究信息': 'cyan',
  '材料信息': 'green',
  '试样信息': 'geekblue',
  '断口分析': 'magenta',
  '微观组织': 'volcano',
  '工艺信息': 'lime',
  '文献信息': 'blue',
  '公式相关': 'geekblue',
  '其他': 'default',
};

export function FieldMappingViewer() {
  const [mappings, setMappings] = useState<FieldMapping[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [filterCategory, setFilterCategory] = useState<string | null>(null);

  useEffect(() => {
    fetchFieldMappings().then(data => {
      setMappings(data.mappings);
      setLoading(false);
    });
  }, []);

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    mappings.forEach(m => {
      map.set(m.category, (map.get(m.category) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [mappings]);

  const totalVariants = useMemo(() => {
    return mappings.reduce((sum, m) => sum + m.variantCount, 0);
  }, [mappings]);

  const filteredData = useMemo(() => {
    let result = mappings;
    if (searchText) {
      const lower = searchText.toLowerCase();
      result = result.filter(m =>
        m.standardField.toLowerCase().includes(lower) ||
        m.variants.some(v => v.toLowerCase().includes(lower)) ||
        m.category.includes(searchText)
      );
    }
    if (filterCategory) {
      result = result.filter(m => m.category === filterCategory);
    }
    return result;
  }, [mappings, searchText, filterCategory]);

  const columns = [
    {
      title: '标准字段名',
      dataIndex: 'standardField',
      key: 'standardField',
      width: 220,
      render: (text: string) => (
        <code style={{ fontWeight: 600, color: '#1890ff' }}>{text}</code>
      ),
    },
    {
      title: '分类',
      dataIndex: 'category',
      key: 'category',
      width: 120,
      render: (cat: string) => (
        <Tag color={CATEGORY_COLORS[cat] || 'default'}>{cat}</Tag>
      ),
    },
    {
      title: '同义字段变体',
      dataIndex: 'variants',
      key: 'variants',
      render: (variants: string[]) => (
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
      ),
    },
    {
      title: '变体数',
      dataIndex: 'variantCount',
      key: 'variantCount',
      width: 80,
      align: 'center' as const,
      sorter: (a: FieldMapping, b: FieldMapping) => a.variantCount - b.variantCount,
      render: (count: number) => (
        <span style={{ fontWeight: 'bold', color: count > 5 ? '#cf1322' : '#666' }}>{count}</span>
      ),
    },
  ];

  return (
    <div>
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col span={6}>
          <Card>
            <Statistic
              title="标准字段数"
              value={mappings.length}
              prefix={<SwapOutlined />}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="变体总数"
              value={totalVariants}
              suffix="个"
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="字段分类数"
              value={categories.length}
              suffix="类"
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="平均变体/字段"
              value={mappings.length > 0 ? (totalVariants / mappings.length).toFixed(1) : '0'}
            />
          </Card>
        </Col>
      </Row>

      <Card
        title="字段归一化映射表"
        extra={
          <Input
            placeholder="搜索字段名或变体..."
            prefix={<SearchOutlined />}
            allowClear
            style={{ width: 280 }}
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
          />
        }
      >
        <div style={{ marginBottom: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Tag
            style={{ cursor: 'pointer', padding: '2px 12px' }}
            color={filterCategory === null ? 'blue' : 'default'}
            onClick={() => setFilterCategory(null)}
          >
            全部 ({mappings.length})
          </Tag>
          {categories.map(([cat, count]) => (
            <Tag
              key={cat}
              style={{ cursor: 'pointer', padding: '2px 12px' }}
              color={filterCategory === cat ? (CATEGORY_COLORS[cat] || 'blue') : 'default'}
              onClick={() => setFilterCategory(filterCategory === cat ? null : cat)}
            >
              {cat} ({count})
            </Tag>
          ))}
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: 60 }}>
            <Spin tip="加载中..." size="large"><div /></Spin>
          </div>
        ) : filteredData.length === 0 ? (
          <Empty description="未找到匹配的字段映射" />
        ) : (
          <Table
            columns={columns}
            dataSource={filteredData}
            rowKey="standardField"
            pagination={{ pageSize: 15, showSizeChanger: true, showTotal: (total) => `共 ${total} 条` }}
            size="middle"
            expandable={{
              expandedRowRender: (record: FieldMapping) => (
                <div style={{ padding: '8px 0' }}>
                  <p style={{ color: '#999', marginBottom: 4 }}>归一化规则：</p>
                  <p style={{ margin: 0 }}>
                    提取结果中出现 <code style={{ color: '#389e0d' }}>{record.standardField}</code> 的任一变体时，
                    统一归一化为标准字段名 <code style={{ color: '#1890ff' }}>{record.standardField}</code>
                  </p>
                </div>
              ),
            }}
          />
        )}
      </Card>
    </div>
  );
}
