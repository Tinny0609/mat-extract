/**
 * 铝合金标准专用配置初始化脚本
 * 创建两套配置：
 * 1. 铝合金-化学成分：侧重化学成分范围
 * 2. 铝合金-性能指标：侧重力学性能、物理性能
 * 
 * 运行：npm run db:seed-aluminum
 */

import { db } from './index';
import { fieldConfigs, promptTemplates } from './schema';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

// ===== 铝合金-化学成分字段配置 =====

const aluminumChemFields = [
  // 基础信息
  { name: 'serial_no', label: '序号', type: 'text', category: '基础信息' },
  { name: 'std_no', label: '标准号', type: 'text', category: '基础信息' },
  { name: 'std_name', label: '标准名称', type: 'text', category: '基础信息' },
  { name: 'publish_date', label: '发布日期', type: 'text', category: '基础信息' },
  { name: 'grade_name', label: '牌号名称', type: 'text', category: '基础信息' },
  { name: 'mat_category_tech', label: '材料类别-技术分类', type: 'text', category: '基础信息' },
  { name: 'shape', label: '形状（板材/棒材/管材等）', type: 'text', category: '基础信息' },
  { name: 'delivery_condition', label: '交货状态', type: 'text', category: '基础信息' },
  { name: 'usage', label: '用途', type: 'text', category: '基础信息' },

  // 铝合金化学成分（主成分范围）
  { name: 'Al', label: 'Al（铝）', type: 'number', category: '主成分范围' },
  { name: 'Si', label: 'Si（硅）', type: 'number', category: '主成分范围' },
  { name: 'Fe', label: 'Fe（铁）', type: 'number', category: '主成分范围' },
  { name: 'Cu', label: 'Cu（铜）', type: 'number', category: '主成分范围' },
  { name: 'Mn', label: 'Mn（锰）', type: 'number', category: '主成分范围' },
  { name: 'Mg', label: 'Mg（镁）', type: 'number', category: '主成分范围' },
  { name: 'Cr', label: 'Cr（铬）', type: 'number', category: '主成分范围' },
  { name: 'Ni', label: 'Ni（镍）', type: 'number', category: '主成分范围' },
  { name: 'Zn', label: 'Zn（锌）', type: 'number', category: '主成分范围' },
  { name: 'Ti', label: 'Ti（钛）', type: 'number', category: '主成分范围' },
  { name: 'Zr', label: 'Zr（锆）', type: 'number', category: '主成分范围' },
  { name: 'Li', label: 'Li（锂）', type: 'number', category: '主成分范围' },
  { name: 'Sr', label: 'Sr（锶）', type: 'number', category: '主成分范围' },
  { name: 'Sn', label: 'Sn（锡）', type: 'number', category: '主成分范围' },
  { name: 'Pb', label: 'Pb（铅）', type: 'number', category: '主成分范围' },
  { name: 'Bi', label: 'Bi（铋）', type: 'number', category: '主成分范围' },
  { name: 'Be', label: 'Be（铍）', type: 'number', category: '主成分范围' },

  // 杂质元素（上限）
  { name: 'Si_impurity', label: 'Si杂质上限', type: 'number', category: '杂质元素' },
  { name: 'Fe_impurity', label: 'Fe杂质上限', type: 'number', category: '杂质元素' },
  { name: 'Cu_impurity', label: 'Cu杂质上限', type: 'number', category: '杂质元素' },
  { name: 'Mn_impurity', label: 'Mn杂质上限', type: 'number', category: '杂质元素' },
  { name: 'Mg_impurity', label: 'Mg杂质上限', type: 'number', category: '杂质元素' },
  { name: 'Zn_impurity', label: 'Zn杂质上限', type: 'number', category: '杂质元素' },
  { name: 'Ti_impurity', label: 'Ti杂质上限', type: 'number', category: '杂质元素' },

  // 稀土和微量元素
  { name: 'Re', label: '稀土总量（Re）', type: 'number', category: '稀土/微量元素' },
  { name: 'Nb', label: 'Nb（铌）', type: 'number', category: '稀土/微量元素' },
  { name: 'V', label: 'V（钒）', type: 'number', category: '稀土/微量元素' },
  { name: 'B', label: 'B（硼）', type: 'number', category: '稀土/微量元素' },
  { name: 'Ca', label: 'Ca（钙）', type: 'number', category: '稀土/微量元素' },
  { name: 'Na', label: 'Na（钠）', type: 'number', category: '稀土/微量元素' },
  { name: 'K', label: 'K（钾）', type: 'number', category: '稀土/微量元素' },
  { name: 'Li_content', label: 'Li含量', type: 'number', category: '稀土/微量元素' },

  // 其他元素总和
  { name: 'other_impurity', label: '其他元素总和上限', type: 'number', category: '其他' },
  { name: 'total_impurity', label: '杂质元素总和上限', type: 'number', category: '其他' },

  // 备注
  { name: 'chem_remark', label: '化学成分备注', type: 'text', category: '备注' },
  { name: 'grade_desc', label: '牌号说明', type: 'text', category: '备注' },
];

const aluminumChemCategories = {
  '基础信息': aluminumChemFields.filter(f => f.category === '基础信息').map(f => f.name),
  '主成分范围': aluminumChemFields.filter(f => f.category === '主成分范围').map(f => f.name),
  '杂质元素': aluminumChemFields.filter(f => f.category === '杂质元素').map(f => f.name),
  '稀土/微量元素': aluminumChemFields.filter(f => f.category === '稀土/微量元素').map(f => f.name),
  '其他': aluminumChemFields.filter(f => f.category === '其他').map(f => f.name),
  '备注': aluminumChemFields.filter(f => f.category === '备注').map(f => f.name),
};

// ===== 铝合金-性能指标字段配置 =====

const aluminumPerfFields = [
  // 基础信息
  { name: 'serial_no', label: '序号', type: 'text', category: '基础信息' },
  { name: 'std_no', label: '标准号', type: 'text', category: '基础信息' },
  { name: 'std_name', label: '标准名称', type: 'text', category: '基础信息' },
  { name: 'publish_date', label: '发布日期', type: 'text', category: '基础信息' },
  { name: 'grade_name', label: '牌号名称', type: 'text', category: '基础信息' },
  { name: 'mat_category_tech', label: '材料类别-技术分类', type: 'text', category: '基础信息' },
  { name: 'product_category', label: '产品类别', type: 'text', category: '基础信息' },
  { name: 'shape', label: '形状/规格', type: 'text', category: '基础信息' },
  { name: 'delivery_condition', label: '交货状态/热处理状态', type: 'text', category: '基础信息' },
  { name: 'thickness', label: '厚度(mm)', type: 'number', category: '基础信息' },
  { name: 'width', label: '宽度(mm)', type: 'number', category: '基础信息' },
  { name: 'usage', label: '用途', type: 'text', category: '基础信息' },

  // 力学性能
  { name: 'tensile_strength', label: '抗拉强度 Rm (MPa)', type: 'number', category: '力学性能' },
  { name: 'tensile_strength_min', label: '抗拉强度下限 (MPa)', type: 'number', category: '力学性能' },
  { name: 'tensile_strength_max', label: '抗拉强度上限 (MPa)', type: 'number', category: '力学性能' },
  { name: 'yield_strength', label: '屈服强度 Re/Rp0.2 (MPa)', type: 'number', category: '力学性能' },
  { name: 'yield_strength_min', label: '屈服强度下限 (MPa)', type: 'number', category: '力学性能' },
  { name: 'yield_strength_max', label: '屈服强度上限 (MPa)', type: 'number', category: '力学性能' },
  { name: 'yield_ratio', label: '屈强比', type: 'number', category: '力学性能' },
  { name: 'elongation_a', label: '断后伸长率 A (%)', type: 'number', category: '力学性能' },
  { name: 'elongation_a_min', label: '伸长率下限 (%)', type: 'number', category: '力学性能' },
  { name: 'elongation_a5', label: '伸长率 A5 (%)', type: 'number', category: '力学性能' },
  { name: 'elongation_a50', label: '伸长率 A50 (%)', type: 'number', category: '力学性能' },
  { name: 'reduction_area', label: '断面收缩率 Z (%)', type: 'number', category: '力学性能' },
  { name: 'hardness_hb', label: '布氏硬度 HB', type: 'number', category: '力学性能' },
  { name: 'hardness_hrc', label: '洛氏硬度 HRC', type: 'number', category: '力学性能' },
  { name: 'hardness_hv', label: '维氏硬度 HV', type: 'number', category: '力学性能' },
  { name: 'bend_diameter', label: '弯曲直径 (mm)', type: 'number', category: '力学性能' },
  { name: 'bend_angle', label: '弯曲角度 (°)', type: 'number', category: '力学性能' },
  { name: 'shear_strength', label: '剪切强度 (MPa)', type: 'number', category: '力学性能' },
  { name: 'torsional_strength', label: '扭转强度 (MPa)', type: 'number', category: '力学性能' },
  { name: 'fatigue_limit', label: '疲劳极限 (MPa)', type: 'number', category: '力学性能' },

  // 冲击性能
  { name: 'impact_energy', label: '冲击功 KV/J', type: 'number', category: '冲击性能' },
  { name: 'impact_temp', label: '冲击温度 (°C)', type: 'number', category: '冲击性能' },
  { name: 'impact_ku', label: '冲击功 KU (J)', type: 'number', category: '冲击性能' },
  { name: 'impact_kv', label: '冲击功 KV (J)', type: 'number', category: '冲击性能' },

  // 物理性能
  { name: 'density', label: '密度 (g/cm³)', type: 'number', category: '物理性能' },
  { name: 'melting_point', label: '熔点 (°C)', type: 'number', category: '物理性能' },
  { name: 'thermal_conductivity', label: '热导率 (W/m·K)', type: 'number', category: '物理性能' },
  { name: 'elastic_modulus', label: '弹性模量 (GPa)', type: 'number', category: '物理性能' },
  { name: 'poisson_ratio', label: '泊松比', type: 'number', category: '物理性能' },
  { name: 'electrical_conductivity', label: '电导率 (%IACS)', type: 'number', category: '物理性能' },
  { name: 'coefficient_thermal_expansion', label: '热膨胀系数 (/°C)', type: 'number', category: '物理性能' },

  // 工艺性能
  { name: 'corrosion_resistance', label: '耐蚀性等级', type: 'text', category: '工艺性能' },
  { name: 'weldability', label: '焊接性', type: 'text', category: '工艺性能' },
  { name: 'machinability', label: '切削加工性', type: 'text', category: '工艺性能' },
  { name: 'formability', label: '成型性', type: 'text', category: '工艺性能' },

  // 备注
  { name: 'mech_remark', label: '力学性能备注/试验条件', type: 'text', category: '备注' },
  { name: 'phys_remark', label: '物理性能备注', type: 'text', category: '备注' },
  { name: 'other_remark', label: '其他备注', type: 'text', category: '备注' },
];

const aluminumPerfCategories = {
  '基础信息': aluminumPerfFields.filter(f => f.category === '基础信息').map(f => f.name),
  '力学性能': aluminumPerfFields.filter(f => f.category === '力学性能').map(f => f.name),
  '冲击性能': aluminumPerfFields.filter(f => f.category === '冲击性能').map(f => f.name),
  '物理性能': aluminumPerfFields.filter(f => f.category === '物理性能').map(f => f.name),
  '工艺性能': aluminumPerfFields.filter(f => f.category === '工艺性能').map(f => f.name),
  '备注': aluminumPerfFields.filter(f => f.category === '备注').map(f => f.name),
};

// ===== 铝合金专用系统提示词 =====

const aluminumChemSystemPrompt = `你是专业的铝合金材料标准数据提取AI，负责从铝合金标准文档中提取化学成分数据。

### 重要限制（必须严格遵守）
1. **仅从给定文本中提取信息**，不得添加文本中没有的内容
2. **禁止编造或填充**任何数据，找不到的字段填 null
3. **严格基于原文**，不做任何推测、扩展或补充
4. 如果某个字段或数据项在文本中不存在，填 null 即可，不要生成替代内容
5. 不要根据常识或其他知识补充文本中没有的信息
6. 对于数值数据，只有在文本中明确出现时才提取，不要根据其他数据推算

### 铝合金提取规则
1. 铝合金牌号通常以数字+字母+数字格式，如 6061、2A12、7A04、3003 等
2. 化学成分通常以范围或上限形式给出，如 Si: 0.4~0.8%
3. 特别注意铝合金特有的元素：Si、Fe、Cu、Mn、Mg、Cr、Ni、Zn、Ti、Zr、Li 等
4. "余量"表示该元素为基体，含量为 100% 减去其他元素之和

### 字段提取说明
1. 主成分范围：提取该牌号的主要化学成分范围（如 Si: 0.4~0.8）
2. 杂质上限：提取各杂质元素的上限值（如 Fe≤0.7）
3. 对于范围值，提取为字符串或拆分为 min/max 字段
4. 备注中常包含特殊要求，如"允许加铍"等

### 输出要求
1. 每条记录代表一个牌号的化学成分
2. grade_name（牌号名称）必须填写，这是关联性能数据的标识
3. 输出严格的 JSON 数组格式 [{...}, {...}, ...]
4. 无数据字段填 null，不得省略字段`;

const aluminumChemUserPromptTemplate = `【关键指令】提取铝合金标准中的化学成分数据。每个牌号提取一条记录。

【重要限制】仅从给定文本中提取信息，禁止编造或填充任何文本中没有的数据。找不到的字段填 null。

提取字段：{fields}

文本内容：
{text}

要求：
1. 严格输出 JSON 格式，键名使用字段的 name 值
2. 每条记录必须包含 grade_name 字段（牌号名称）
3. 化学成分为范围的，可填写单一数值或字符串形式
4. 仅提取文本中明确存在的信息，无数据填 null
5. 输出格式：[{...}, {...}, ...]`;

const aluminumPerfSystemPrompt = `你是专业的铝合金材料标准数据提取AI，负责从铝合金标准文档中提取力学性能和物理性能数据。

### 重要限制（必须严格遵守）
1. **仅从给定文本中提取信息**，不得添加文本中没有的内容
2. **禁止编造或填充**任何数据，找不到的字段填 null
3. **严格基于原文**，不做任何推测、扩展或补充
4. 如果某个字段或数据项在文本中不存在，填 null 即可，不要生成替代内容
5. 不要根据常识或其他知识补充文本中没有的信息
6. 对于数值数据，只有在文本中明确出现时才提取，不要根据其他数据推算

### 铝合金性能提取规则
1. 性能数据通常与牌号、热处理状态、厚度等条件相关
2. 同一牌号可能有不同的热处理状态（T6、T651、O 等），性能不同
3. 厚度范围会影响性能要求
4. 铝合金常用状态：O（退火）、H（加工硬化）、T（热处理），T 系列如 T6、T651、T4 等

### 字段提取说明
1. 力学性能：抗拉强度 Rm、屈服强度 Re/Rp0.2、伸长率 A 等
2. 物理性能：密度 2.7g/cm³、热导率、电导率等
3. 性能数据应与对应的 grade_name（牌号）和 delivery_condition（热处理状态）关联

### 输出要求
1. 每条记录代表一个牌号+热处理状态组合的性能数据
2. grade_name 和 delivery_condition 必须填写，这是关联化学成分数据的标识
3. 性能数据应提取数值范围或上限下限
4. 输出严格的 JSON 数组格式 [{...}, {...}, ...]`;

const aluminumPerfUserPromptTemplate = `【关键指令】提取铝合金标准中的力学性能和物理性能数据。每个牌号+热处理状态组合提取一条记录。

【重要限制】仅从给定文本中提取信息，禁止编造或填充任何文本中没有的数据。找不到的字段填 null。

提取字段：{fields}

文本内容：
{text}

要求：
1. 严格输出 JSON 格式，键名使用字段的 name 值
2. 每条记录必须包含 grade_name（牌号名称）和 delivery_condition（热处理状态）
3. 性能为范围的，可填写单一数值或字符串形式
4. 仅提取文本中明确存在的信息，无数据填 null
5. 输出格式：[{...}, {...}, ...]`;

async function seedAluminumConfig() {
  console.log('=== 开始初始化铝合金标准配置 ===\n');

  // 检查是否已存在铝合金配置
  const existingConfigs = await db.select({ name: fieldConfigs.name }).from(fieldConfigs);
  const existingNames = existingConfigs.map(c => c.name);

  // 1. 创建铝合金-化学成分配置
  if (!existingNames.includes('铝合金-化学成分')) {
    await db.insert(fieldConfigs).values({
      id: uuidv4(),
      name: '铝合金-化学成分',
      fields: JSON.stringify(aluminumChemFields),
      fieldsJson: JSON.stringify(aluminumChemFields),
      categories: JSON.stringify(aluminumChemCategories),
      categoriesJson: JSON.stringify(aluminumChemCategories),
      isDefault: 0,
      currentVersion: '1.0.0',
    });
    console.log('✅ 创建铝合金-化学成分字段配置');
    console.log(`   字段数量: ${aluminumChemFields.length}`);
    console.log(`   分组: ${Object.keys(aluminumChemCategories).join(', ')}`);
  } else {
    console.log('ℹ️  铝合金-化学成分配置已存在，跳过');
  }

  // 2. 创建铝合金-性能指标配置
  if (!existingNames.includes('铝合金-性能指标')) {
    await db.insert(fieldConfigs).values({
      id: uuidv4(),
      name: '铝合金-性能指标',
      fields: JSON.stringify(aluminumPerfFields),
      fieldsJson: JSON.stringify(aluminumPerfFields),
      categories: JSON.stringify(aluminumPerfCategories),
      categoriesJson: JSON.stringify(aluminumPerfCategories),
      isDefault: 0,
      currentVersion: '1.0.0',
    });
    console.log('\n✅ 创建铝合金-性能指标字段配置');
    console.log(`   字段数量: ${aluminumPerfFields.length}`);
    console.log(`   分组: ${Object.keys(aluminumPerfCategories).join(', ')}`);
  } else {
    console.log('\nℹ️  铝合金-性能指标配置已存在，跳过');
  }

  // 3. 创建铝合金-化学成分提示词模板
  const existingPrompts = await db.select({ name: promptTemplates.name }).from(promptTemplates);
  const existingPromptNames = existingPrompts.map(p => p.name);

  if (!existingPromptNames.includes('铝合金-化学成分')) {
    await db.insert(promptTemplates).values({
      id: uuidv4(),
      name: '铝合金-化学成分',
      systemPrompt: aluminumChemSystemPrompt,
      userPromptTemplate: aluminumChemUserPromptTemplate,
      isDefault: 0,
      currentVersion: '1.0.0',
    });
    console.log('\n✅ 创建铝合金-化学成分提示词模板');
  } else {
    console.log('\nℹ️  铝合金-化学成分提示词模板已存在，跳过');
  }

  // 4. 创建铝合金-性能指标提示词模板
  if (!existingPromptNames.includes('铝合金-性能指标')) {
    await db.insert(promptTemplates).values({
      id: uuidv4(),
      name: '铝合金-性能指标',
      systemPrompt: aluminumPerfSystemPrompt,
      userPromptTemplate: aluminumPerfUserPromptTemplate,
      isDefault: 0,
      currentVersion: '1.0.0',
    });
    console.log('\n✅ 创建铝合金-性能指标提示词模板');
  } else {
    console.log('\nℹ️  铝合金-性能指标提示词模板已存在，跳过');
  }

  console.log('\n=== 铝合金配置初始化完成 ===');
  console.log('\n使用说明：');
  console.log('1. 铝合金-化学成分：用于提取成分标准（如 GB/T 3190）中的牌号化学成分');
  console.log('2. 铝合金-性能指标：用于提取性能标准（如 GB/T 3880）中的力学/物理性能');
  console.log('3. 两套配置通过 grade_name（牌号）进行关联，实现成分与性能的数据对齐');
}

// 运行
seedAluminumConfig()
  .then(() => {
    console.log('\n✅ 执行成功');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ 执行失败:', error);
    process.exit(1);
  });
