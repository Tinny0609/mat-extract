/**
 * 试验方法标准专用配置初始化脚本
 * 创建一套配置：试验方法标准（通用）
 * 
 * 运行：npm run db:seed-test-standard
 */

import { db } from './index';
import { fieldConfigs, promptTemplates } from './schema';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

// ===== 试验方法标准字段配置 =====

const testStandardFields = [
  // 标准基本信息
  { name: 'std_no', label: '标准号', type: 'text', category: '标准基本信息' },
  { name: 'std_name', label: '标准名称', type: 'text', category: '标准基本信息' },
  { name: 'std_name_en', label: '标准英文名称', type: 'text', category: '标准基本信息' },
  { name: 'publish_date', label: '发布日期', type: 'text', category: '标准基本信息' },
  { name: 'implement_date', label: '实施日期', type: 'text', category: '标准基本信息' },
  { name: 'issue_agency', label: '发布机构', type: 'text', category: '标准基本信息' },
  { name: 'implement_agency', label: '归口机构', type: 'text', category: '标准基本信息' },
  { name: 'replace_std', label: '代替标准', type: 'text', category: '标准基本信息' },
  { name: 'scope', label: '适用范围', type: 'text', category: '标准基本信息' },
  { name: 'test_method_name', label: '试验方法名称', type: 'text', category: '标准基本信息' },
  { name: 'test_temp', label: '试验温度(℃)', type: 'text', category: '标准基本信息' },
  { name: 'method_overview', label: '方法概述', type: 'text', category: '标准基本信息' },

  // 引用文件
  { name: 'reference_documents', label: '引用文件列表(JSON)', type: 'json', category: '引用文件' },
  { name: 'reference_count', label: '引用文件数量', type: 'number', category: '引用文件' },

  // 术语定义
  { name: 'term_definitions', label: '术语定义列表(JSON)', type: 'json', category: '术语定义' },
  { name: 'term_count', label: '术语数量', type: 'number', category: '术语定义' },

  // 仪器设备
  { name: 'instruments', label: '仪器设备列表(JSON)', type: 'json', category: '仪器设备' },
  { name: 'instrument_count', label: '仪器设备数量', type: 'number', category: '仪器设备' },

  // 试验试剂
  { name: 'reagents', label: '试验试剂列表(JSON)', type: 'json', category: '试验试剂' },
  { name: 'reagent_count', label: '试剂数量', type: 'number', category: '试验试剂' },

  // 试样类型及尺寸
  { name: 'specimen_types', label: '试样类型列表(JSON)', type: 'json', category: '试样类型及尺寸' },
  { name: 'specimen_count', label: '试样类型数量', type: 'number', category: '试样类型及尺寸' },

  // 试验准备
  { name: 'test_preparations', label: '试验准备列表(JSON)', type: 'json', category: '试验准备' },
  { name: 'preparation_count', label: '准备项数量', type: 'number', category: '试验准备' },

  // 试验步骤
  { name: 'test_steps', label: '试验步骤列表(JSON)', type: 'json', category: '试验步骤' },
  { name: 'step_count', label: '步骤数量', type: 'number', category: '试验步骤' },
  { name: 'test_items', label: '检测项目列表(逗号分隔)', type: 'text', category: '试验步骤' },

  // 试验结果
  { name: 'test_results', label: '试验结果列表(JSON)', type: 'json', category: '试验结果' },
  { name: 'result_count', label: '结果项数量', type: 'number', category: '试验结果' },

  // 参考公式
  { name: 'reference_formulas', label: '参考公式列表(JSON)', type: 'json', category: '参考公式' },
  { name: 'formula_count', label: '公式数量', type: 'number', category: '参考公式' },

  // 参考示意图
  { name: 'reference_figures', label: '参考示意图列表(JSON)', type: 'json', category: '参考示意图' },
  { name: 'figure_count', label: '示意图数量', type: 'number', category: '参考示意图' },

  // 尺寸名词对照表
  { name: 'dimension_terms', label: '尺寸名词对照表(JSON)', type: 'json', category: '尺寸名词对照表' },
  { name: 'dimension_term_count', label: '尺寸名词数量', type: 'number', category: '尺寸名词对照表' },
];

const testStandardCategories = {
  '标准基本信息': testStandardFields.filter(f => f.category === '标准基本信息').map(f => f.name),
  '引用文件': testStandardFields.filter(f => f.category === '引用文件').map(f => f.name),
  '术语定义': testStandardFields.filter(f => f.category === '术语定义').map(f => f.name),
  '仪器设备': testStandardFields.filter(f => f.category === '仪器设备').map(f => f.name),
  '试验试剂': testStandardFields.filter(f => f.category === '试验试剂').map(f => f.name),
  '试样类型及尺寸': testStandardFields.filter(f => f.category === '试样类型及尺寸').map(f => f.name),
  '试验准备': testStandardFields.filter(f => f.category === '试验准备').map(f => f.name),
  '试验步骤': testStandardFields.filter(f => f.category === '试验步骤').map(f => f.name),
  '试验结果': testStandardFields.filter(f => f.category === '试验结果').map(f => f.name),
  '参考公式': testStandardFields.filter(f => f.category === '参考公式').map(f => f.name),
  '参考示意图': testStandardFields.filter(f => f.category === '参考示意图').map(f => f.name),
  '尺寸名词对照表': testStandardFields.filter(f => f.category === '尺寸名词对照表').map(f => f.name),
};

// ===== 试验方法标准系统提示词 =====

const testStandardSystemPrompt = `你是专业的试验方法标准数据提取AI，负责从试验方法标准文档中提取结构化数据。

### 重要限制（必须严格遵守）
1. **仅从给定文本中提取信息**，不得添加文本中没有的内容
2. **禁止编造或填充**任何数据，找不到的字段填 null
3. **严格基于原文**，不做任何推测、扩展或补充
4. 如果某个字段或数据项在文本中不存在，填 null 即可，不要生成替代内容
5. 不要根据常识或其他知识补充文本中没有的信息

### 试验方法标准提取规则
1. 每个标准提取一条完整记录，包含所有维度的数据
2. 标准号和标准名称是核心标识，必须准确提取
3. 引用文件、仪器设备、试验步骤等列表类型数据，提取为JSON数组格式
4. 公式提取保留LaTeX格式，用$$包裹
5. 尺寸名词对照应基于产品类别进行归纳
6. 试验步骤按检测项目分类整理

### 各字段提取说明

#### 标准基本信息
- std_no: 标准号，如 GB/T 3251-2023
- std_name: 标准中文名称
- std_name_en: 标准英文名称
- publish_date: 发布日期
- implement_date: 实施日期
- scope: 适用范围描述

#### 引用文件 (reference_documents)
- 提取所有规范性引用文件
- 每条包含：doc_no（文件编号）、doc_name（文件名称）
- 格式：[{serialNo, docNo, docName}, ...]

#### 术语定义 (term_definitions)
- 提取第3章术语和定义中的内容
- 格式：[{serialNo, termName, termDefinition, englishTerm?}, ...]

#### 仪器设备 (instruments)
- 提取第6章仪器设备中的所有设备
- 格式：[{serialNo, equipmentName, specification?, requirement?}, ...]

#### 试验试剂 (reagents)
- 提取试验所需的试剂和材料
- 格式：[{serialNo, reagentName, purity?, concentration?}, ...]

#### 试样类型 (specimen_types)
- 提取所有试样型号和尺寸规格
- 格式：[{serialNo, specimenType, modelNo, diameter?, width?, length?, ...}, ...]

#### 试验准备 (test_preparations)
- 提取第8章试验准备的内容
- 格式：[{serialNo, object, item, description}, ...]

#### 试验步骤 (test_steps)
- 提取第9章试验步骤，按检测项目分类
- 格式：[{serialNo, testItem, stepOrder, stepContent, description?}, ...]

#### 试验结果 (test_results)
- 提取第10章试验结果的计算和判定方法
- 格式：[{serialNo, testItem, resultDescription, formulaRef?}, ...]

#### 参考公式 (reference_formulas)
- 提取所有计算公式，保留LaTeX格式
- 格式：[{serialNo, formula, formulaDescription}, ...]
- formula字段用$$包裹LaTeX公式

#### 参考示意图 (reference_figures)
- 提取所有示意图和图片
- 格式：[{serialNo, figureName, figurePath?, figureDescription?}, ...]

#### 尺寸名词对照表 (dimension_terms)
- 提取不同产品类别的尺寸名词对照
- 格式：[{serialNo, productCategory1, productCategory2, thicknessTerm, widthTerm?}, ...]

### 输出要求
1. 输出严格的 JSON 对象格式（单条记录，不是数组）
2. 所有列表类型字段输出为 JSON 数组字符串
3. 无数据字段填 null
4. 确保 JSON 格式正确，无额外文本`;

const testStandardUserPromptTemplate = `【关键指令】提取试验方法标准中的结构化数据。每个标准提取一条完整记录。

【重要限制】仅从给定文本中提取信息，禁止编造或填充任何文本中没有的数据。找不到的字段填 null。

提取字段：{fields}

文本内容：
{text}

要求：
1. 严格输出 JSON 对象格式，键名使用字段的 name 值
2. 列表类型字段（reference_documents, instruments, test_steps等）输出为JSON数组字符串
3. 公式字段用$$包裹LaTeX格式
4. 仅提取文本中明确存在的信息，无数据填 null
5. 输出格式：{...}（单个JSON对象，不是数组）`;

async function seedTestStandardConfig() {
  console.log('=== 开始初始化试验方法标准配置 ===\n');

  const existingConfigs = await db.select({ name: fieldConfigs.name }).from(fieldConfigs);
  const existingNames = existingConfigs.map(c => c.name);

  // 1. 创建试验方法标准字段配置
  if (!existingNames.includes('试验方法标准')) {
    await db.insert(fieldConfigs).values({
      id: uuidv4(),
      name: '试验方法标准',
      fields: JSON.stringify(testStandardFields),
      fieldsJson: JSON.stringify(testStandardFields),
      categories: JSON.stringify(testStandardCategories),
      categoriesJson: JSON.stringify(testStandardCategories),
      isDefault: 0,
      currentVersion: '1.0.0',
    });
    console.log('✅ 创建试验方法标准字段配置');
    console.log(`   字段数量: ${testStandardFields.length}`);
    console.log(`   分组: ${Object.keys(testStandardCategories).join(', ')}`);
  } else {
    console.log('ℹ️  试验方法标准配置已存在，跳过');
  }

  // 2. 创建试验方法标准提示词模板
  const existingPrompts = await db.select({ name: promptTemplates.name }).from(promptTemplates);
  const existingPromptNames = existingPrompts.map(p => p.name);

  if (!existingPromptNames.includes('试验方法标准')) {
    await db.insert(promptTemplates).values({
      id: uuidv4(),
      name: '试验方法标准',
      systemPrompt: testStandardSystemPrompt,
      userPromptTemplate: testStandardUserPromptTemplate,
      isDefault: 0,
      currentVersion: '1.0.0',
    });
    console.log('\n✅ 创建试验方法标准提示词模板');
  } else {
    console.log('\nℹ️  试验方法标准提示词模板已存在，跳过');
  }

  console.log('\n=== 试验方法标准配置初始化完成 ===');
  console.log('\n使用说明：');
  console.log('1. 试验方法标准配置：用于提取试验方法标准（如 GB/T 3251）的完整数据');
  console.log('2. 包含12个维度：基本信息、引用文件、术语、仪器、试剂、试样、准备、步骤、结果、公式、示意图、尺寸名词');
  console.log('3. 每个标准提取一条记录，列表类字段用JSON数组存储');
}

seedTestStandardConfig()
  .then(() => {
    console.log('\n✅ 执行成功');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ 执行失败:', error);
    process.exit(1);
  });
