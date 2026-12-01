import { useEffect, useState } from 'react';
import { Button, Tabs, Table, Tag, Space, Card, Descriptions, Empty, Progress, message } from 'antd';
import { LeftOutlined, ReloadOutlined, DownloadOutlined, FileTextOutlined } from '@ant-design/icons';
import { fetchTask, retryTask, exportTestStandardExcel } from '../api';
import type { TaskDetail } from '../types';

interface StandardBasicInfo {
  stdNo: string;
  stdName: string;
  stdNameEn?: string;
  publishDate?: string;
  implementDate?: string;
  issueAgency?: string;
  implementAgency?: string;
  replaceStd?: string;
  scope?: string;
}

interface ReferenceDocument {
  serialNo: number;
  stdNo: string;
  docNo: string;
  docName: string;
  remark?: string;
}

interface TermDefinition {
  serialNo: number;
  stdNo: string;
  termName: string;
  termDefinition: string;
  englishTerm?: string;
}

interface InstrumentEquipment {
  serialNo: number;
  stdNo: string;
  equipmentName: string;
  specification?: string;
  requirement?: string;
  verificationInterval?: string;
  remark?: string;
}

interface TestReagent {
  serialNo: number;
  stdNo: string;
  reagentName: string;
  purity?: string;
  concentration?: string;
  preparation?: string;
  remark?: string;
}

interface SpecimenType {
  serialNo: number;
  stdNo: string;
  testItem: string;
  specimenType: string;
  modelNo: string;
  diameter?: string;
  diameterTolerance?: string;
  width?: string;
  widthTolerance?: string;
  length: string;
  lengthTolerance?: string;
  gaugeLength?: string;
  coaxiality?: string;
  applicableTests?: string;
  remark?: string;
}

interface TestPreparation {
  serialNo: number;
  stdNo: string;
  object: string;
  item: string;
  description: string;
  formulaRef?: string;
  figureRef?: string;
}

interface TestStep {
  serialNo: number;
  stdNo: string;
  testItem: string;
  stepOrder: string;
  stepContent: string;
  description?: string;
  possibleSituation?: string;
  handlingMethod?: string;
}

interface TestResult {
  serialNo: number;
  stdNo: string;
  testItem: string;
  resultDescription: string;
  formulaRef?: string;
  figureRef?: string;
}

interface ReferenceFormula {
  serialNo: number;
  stdNo: string;
  formula: string;
  formulaDescription: string;
}

interface ReferenceFigure {
  serialNo: number;
  stdNo: string;
  figureName: string;
  figureImage?: string;
  figureDescription?: string;
  figurePath?: string;
}

interface DimensionTerm {
  serialNo: number;
  stdNo: string;
  productCategory1: string;
  productCategory2: string;
  thicknessTerm: string;
  widthTerm?: string;
}

interface ExtractedData {
  basicInfo: StandardBasicInfo;
  referenceDocuments: ReferenceDocument[];
  termDefinitions: TermDefinition[];
  instruments: InstrumentEquipment[];
  reagents: TestReagent[];
  specimenTypes: SpecimenType[];
  testPreparations: TestPreparation[];
  testSteps: TestStep[];
  testResults: TestResult[];
  referenceFormulas: ReferenceFormula[];
  referenceFigures: ReferenceFigure[];
  dimensionTerms: DimensionTerm[];
}

export function TestStandardDetail() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const taskId = params.get('/test-standard/id') || window.location.hash.split('/').pop() || '';

  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadData = async () => {
    if (!taskId) return;
    setLoading(true);
    try {
      const data = await fetchTask(taskId);
      setDetail(data);
    } catch (error) {
      console.error('Failed to load task:', error);
      message.error('加载任务失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(() => {
      if (detail?.task?.status === 'extracting' || detail?.task?.status === 'pending') {
        loadData();
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [taskId]);

  useEffect(() => {
    if (detail?.task?.status === 'done') {
      loadData();
    }
  }, [detail?.task?.status]);

  const getExtractedData = (): ExtractedData | null => {
    if (!detail?.task?.mergedResult) return null;
    try {
      const parsed = JSON.parse(detail.task.mergedResult);
      return parsed.extractedData || parsed;
    } catch {
      return null;
    }
  };

  const data = getExtractedData();

  const statusColors: Record<string, string> = {
    pending: 'default',
    extracting: 'processing',
    done: 'success',
    error: 'error',
  };

  const statusLabels: Record<string, string> = {
    pending: '待处理',
    extracting: '提取中',
    done: '已完成',
    error: '失败',
  };

  const handleRetry = async () => {
    if (!taskId) return;
    setRetrying(true);
    try {
      await retryTask(taskId);
      message.success('重试成功');
      loadData();
    } catch {
      message.error('重试失败');
    } finally {
      setRetrying(false);
    }
  };

  const handleExport = async () => {
    if (!taskId) return;
    setExporting(true);
    try {
      const blob = await exportTestStandardExcel(taskId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `test-standard-${taskId.substring(0, 8)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      message.success('导出成功');
    } catch (error: any) {
      message.error('导出失败: ' + (error.message || '未知错误'));
    } finally {
      setExporting(false);
    }
  };

  const renderBasicInfo = () => {
    if (!data?.basicInfo) return <Empty description="暂无数据" />;
    const info = data.basicInfo;
    return (
      <Descriptions
        bordered
        column={2}
        size="small"
        items={[
          { key: '1', label: '标准号', children: info.stdNo || '-' },
          { key: '2', label: '标准名称', children: info.stdName || '-' },
          { key: '3', label: '英文名称', children: info.stdNameEn || '-' },
          { key: '4', label: '发布日期', children: info.publishDate || '-' },
          { key: '5', label: '实施日期', children: info.implementDate || '-' },
          { key: '6', label: '发布机构', children: info.issueAgency || '-' },
          { key: '7', label: '归口机构', children: info.implementAgency || '-' },
          { key: '8', label: '代替标准', children: info.replaceStd || '-' },
          { key: '9', label: '适用范围', children: info.scope || '-', span: 2 },
        ]}
      />
    );
  };

  const renderTable = (columns: any[], dataSource: any[], emptyText: string) => {
    if (!dataSource || dataSource.length === 0) {
      return <Empty description={emptyText} />;
    }
    return (
      <Table
        columns={columns}
        dataSource={dataSource}
        rowKey={(_record, index) => index?.toString() || Math.random().toString()}
        size="small"
        pagination={false}
      />
    );
  };

  const referenceColumns = [
    { title: '序号', dataIndex: 'serialNo', key: 'serialNo', width: 80 },
    { title: '标准号', dataIndex: 'stdNo', key: 'stdNo', width: 150 },
    { title: '文件编号', dataIndex: 'docNo', key: 'docNo', width: 150 },
    { title: '文件名称', dataIndex: 'docName', key: 'docName' },
    { title: '备注', dataIndex: 'remark', key: 'remark' },
  ];

  const termColumns = [
    { title: '序号', dataIndex: 'serialNo', key: 'serialNo', width: 80 },
    { title: '标准号', dataIndex: 'stdNo', key: 'stdNo', width: 150 },
    { title: '术语名称', dataIndex: 'termName', key: 'termName', width: 150 },
    { title: '英文术语', dataIndex: 'englishTerm', key: 'englishTerm', width: 150 },
    { title: '术语定义', dataIndex: 'termDefinition', key: 'termDefinition' },
  ];

  const instrumentColumns = [
    { title: '序号', dataIndex: 'serialNo', key: 'serialNo', width: 80 },
    { title: '标准号', dataIndex: 'stdNo', key: 'stdNo', width: 150 },
    { title: '设备名称', dataIndex: 'equipmentName', key: 'equipmentName', width: 180 },
    { title: '规格要求', dataIndex: 'specification', key: 'specification' },
    { title: '技术要求', dataIndex: 'requirement', key: 'requirement' },
    { title: '检定周期', dataIndex: 'verificationInterval', key: 'verificationInterval', width: 120 },
    { title: '备注', dataIndex: 'remark', key: 'remark' },
  ];

  const reagentColumns = [
    { title: '序号', dataIndex: 'serialNo', key: 'serialNo', width: 80 },
    { title: '标准号', dataIndex: 'stdNo', key: 'stdNo', width: 150 },
    { title: '试剂名称', dataIndex: 'reagentName', key: 'reagentName', width: 180 },
    { title: '纯度', dataIndex: 'purity', key: 'purity', width: 100 },
    { title: '浓度', dataIndex: 'concentration', key: 'concentration', width: 120 },
    { title: '配制方法', dataIndex: 'preparation', key: 'preparation' },
    { title: '备注', dataIndex: 'remark', key: 'remark' },
  ];

  const specimenColumns = [
    { title: '序号', dataIndex: 'serialNo', key: 'serialNo', width: 80 },
    { title: '标准号', dataIndex: 'stdNo', key: 'stdNo', width: 150 },
    { title: '试验项目', dataIndex: 'testItem', key: 'testItem', width: 120 },
    { title: '试样类型', dataIndex: 'specimenType', key: 'specimenType', width: 120 },
    { title: '型号', dataIndex: 'modelNo', key: 'modelNo', width: 100 },
    { title: '直径', dataIndex: 'diameter', key: 'diameter', width: 100 },
    { title: '宽度', dataIndex: 'width', key: 'width', width: 100 },
    { title: '长度', dataIndex: 'length', key: 'length', width: 100 },
    { title: '标距', dataIndex: 'gaugeLength', key: 'gaugeLength', width: 100 },
    { title: '适用试验', dataIndex: 'applicableTests', key: 'applicableTests' },
    { title: '备注', dataIndex: 'remark', key: 'remark' },
  ];

  const preparationColumns = [
    { title: '序号', dataIndex: 'serialNo', key: 'serialNo', width: 80 },
    { title: '标准号', dataIndex: 'stdNo', key: 'stdNo', width: 150 },
    { title: '对象', dataIndex: 'object', key: 'object', width: 120 },
    { title: '项目', dataIndex: 'item', key: 'item', width: 150 },
    { title: '描述', dataIndex: 'description', key: 'description' },
    { title: '公式引用', dataIndex: 'formulaRef', key: 'formulaRef', width: 120 },
    { title: '图表引用', dataIndex: 'figureRef', key: 'figureRef', width: 120 },
  ];

  const stepColumns = [
    { title: '序号', dataIndex: 'serialNo', key: 'serialNo', width: 80 },
    { title: '标准号', dataIndex: 'stdNo', key: 'stdNo', width: 150 },
    { title: '试验项目', dataIndex: 'testItem', key: 'testItem', width: 120 },
    { title: '步骤顺序', dataIndex: 'stepOrder', key: 'stepOrder', width: 100 },
    { title: '步骤内容', dataIndex: 'stepContent', key: 'stepContent' },
    { title: '说明', dataIndex: 'description', key: 'description' },
    { title: '可能情况', dataIndex: 'possibleSituation', key: 'possibleSituation', width: 150 },
    { title: '处理方法', dataIndex: 'handlingMethod', key: 'handlingMethod', width: 150 },
  ];

  const resultColumns = [
    { title: '序号', dataIndex: 'serialNo', key: 'serialNo', width: 80 },
    { title: '标准号', dataIndex: 'stdNo', key: 'stdNo', width: 150 },
    { title: '试验项目', dataIndex: 'testItem', key: 'testItem', width: 150 },
    { title: '结果描述', dataIndex: 'resultDescription', key: 'resultDescription' },
    { title: '公式引用', dataIndex: 'formulaRef', key: 'formulaRef', width: 120 },
    { title: '图表引用', dataIndex: 'figureRef', key: 'figureRef', width: 120 },
  ];

  const formulaColumns = [
    { title: '序号', dataIndex: 'serialNo', key: 'serialNo', width: 80 },
    { title: '标准号', dataIndex: 'stdNo', key: 'stdNo', width: 150 },
    { title: '公式', dataIndex: 'formula', key: 'formula', width: 300 },
    { title: '公式说明', dataIndex: 'formulaDescription', key: 'formulaDescription' },
  ];

  const figureColumns = [
    { title: '序号', dataIndex: 'serialNo', key: 'serialNo', width: 80 },
    { title: '标准号', dataIndex: 'stdNo', key: 'stdNo', width: 150 },
    { title: '图名', dataIndex: 'figureName', key: 'figureName', width: 200 },
    { title: '图示', dataIndex: 'figureImage', key: 'figureImage', width: 150 },
    { title: '图说明', dataIndex: 'figureDescription', key: 'figureDescription' },
    { title: '图路径', dataIndex: 'figurePath', key: 'figurePath' },
  ];

  const dimensionColumns = [
    { title: '序号', dataIndex: 'serialNo', key: 'serialNo', width: 80 },
    { title: '标准号', dataIndex: 'stdNo', key: 'stdNo', width: 150 },
    { title: '产品类别1', dataIndex: 'productCategory1', key: 'productCategory1', width: 150 },
    { title: '产品类别2', dataIndex: 'productCategory2', key: 'productCategory2', width: 150 },
    { title: '厚度术语', dataIndex: 'thicknessTerm', key: 'thicknessTerm', width: 150 },
    { title: '宽度术语', dataIndex: 'widthTerm', key: 'widthTerm', width: 150 },
  ];

  const tabItems = [
    {
      key: 'basic',
      label: '标准基本信息',
      children: renderBasicInfo(),
    },
    {
      key: 'references',
      label: `引用文件 (${data?.referenceDocuments?.length || 0})`,
      children: renderTable(referenceColumns, data?.referenceDocuments || [], '暂无引用文件数据'),
    },
    {
      key: 'terms',
      label: `术语定义 (${data?.termDefinitions?.length || 0})`,
      children: renderTable(termColumns, data?.termDefinitions || [], '暂无术语定义数据'),
    },
    {
      key: 'instruments',
      label: `仪器设备 (${data?.instruments?.length || 0})`,
      children: renderTable(instrumentColumns, data?.instruments || [], '暂无仪器设备数据'),
    },
    {
      key: 'reagents',
      label: `试验试剂 (${data?.reagents?.length || 0})`,
      children: renderTable(reagentColumns, data?.reagents || [], '暂无试验试剂数据'),
    },
    {
      key: 'specimens',
      label: `试样类型 (${data?.specimenTypes?.length || 0})`,
      children: renderTable(specimenColumns, data?.specimenTypes || [], '暂无试样类型数据'),
    },
    {
      key: 'preparations',
      label: `试验准备 (${data?.testPreparations?.length || 0})`,
      children: renderTable(preparationColumns, data?.testPreparations || [], '暂无试验准备数据'),
    },
    {
      key: 'steps',
      label: `试验步骤 (${data?.testSteps?.length || 0})`,
      children: renderTable(stepColumns, data?.testSteps || [], '暂无试验步骤数据'),
    },
    {
      key: 'results',
      label: `试验结果 (${data?.testResults?.length || 0})`,
      children: renderTable(resultColumns, data?.testResults || [], '暂无试验结果数据'),
    },
    {
      key: 'formulas',
      label: `参考公式 (${data?.referenceFormulas?.length || 0})`,
      children: renderTable(formulaColumns, data?.referenceFormulas || [], '暂无参考公式数据'),
    },
    {
      key: 'figures',
      label: `参考示意图 (${data?.referenceFigures?.length || 0})`,
      children: renderTable(figureColumns, data?.referenceFigures || [], '暂无参考示意图数据'),
    },
    {
      key: 'dimensions',
      label: `尺寸名词对照 (${data?.dimensionTerms?.length || 0})`,
      children: renderTable(dimensionColumns, data?.dimensionTerms || [], '暂无尺寸名词对照数据'),
    },
  ];

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Button onClick={() => window.location.href = '#/tasks'}>
          <LeftOutlined />
          返回任务列表
        </Button>
        <Button icon={<ReloadOutlined />} onClick={loadData} loading={loading}>
          刷新
        </Button>
        {detail?.task?.status === 'error' && (
          <Button icon={<ReloadOutlined />} onClick={handleRetry} loading={retrying} type="primary">
            重试
          </Button>
        )}
        {detail?.task?.status === 'done' && (
          <Button icon={<DownloadOutlined />} onClick={handleExport} loading={exporting} type="primary">
            导出Excel
          </Button>
        )}
      </Space>

      <Card style={{ marginBottom: 16 }} loading={loading}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <FileTextOutlined style={{ fontSize: 28, color: '#52c41a' }} />
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: 0 }}>{detail?.task?.title || '试验方法标准提取任务'}</h2>
            <div style={{ marginTop: 8 }}>
              <Space>
                <Tag color="green">试验方法标准</Tag>
                <Tag color={statusColors[detail?.task?.status || 'pending'] as any}>
                  {statusLabels[detail?.task?.status || 'pending']}
                </Tag>
              </Space>
            </div>
          </div>
        </div>

        {(detail?.task?.status === 'extracting' || detail?.task?.status === 'pending') && (
          <div style={{ marginTop: 16 }}>
            <Progress
              percent={detail?.task?.progressTotal ? Math.round((detail?.task?.progressCurrent || 0) / (detail?.task?.progressTotal || 1) * 100) : 0}
              status="active"
            />
            <p style={{ color: '#999', fontSize: 12, marginTop: 8 }}>
              {detail?.task?.progressStage === 'extracting' ? '正在提取数据...' : '准备中...'}
            </p>
          </div>
        )}

        {detail?.task?.errorMessage && (
          <div style={{ color: '#ff4d4f', marginTop: 8 }}>
            错误信息: {detail.task.errorMessage}
          </div>
        )}
      </Card>

      {detail?.task?.status === 'done' && data && (
        <Card title="提取结果">
          <Tabs items={tabItems} />
        </Card>
      )}

      {detail?.task?.status === 'done' && !data && (
        <Empty description="暂无提取结果" />
      )}
    </div>
  );
}
