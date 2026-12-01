import 'dotenv/config';
import { db } from './index';
import { promptTemplates, fieldConfigs } from './schema';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

const hydrogenSteelFields = [
  // 文献信息
  { name: 'serialNo', label: '序号', type: 'text', category: '文献信息' },
  { name: 'fileName', label: '文件名', type: 'text', category: '文献信息' },
  { name: 'keywords', label: '关键词', type: 'text', category: '文献信息' },
  { name: 'researchObject', label: '研究对象', type: 'text', category: '文献信息' },
  { name: 'researchObjectType', label: '研究对象类型', type: 'text', category: '文献信息' },
  { name: 'researchMethodName', label: '研究方法名称', type: 'text', category: '文献信息' },
  { name: 'researchMethodType', label: '研究方法类型', type: 'text', category: '文献信息' },
  { name: 'researchMethodDesc', label: '研究方法描述', type: 'text', category: '文献信息' },
  { name: 'testGroupId', label: '试验结论分组标识', type: 'text', category: '文献信息' },
  { name: 'testConclusionDesc', label: '试验结论描述', type: 'text', category: '文献信息' },

  // 牌号
  { name: 'gradeName', label: '牌号', type: 'text', category: '牌号' },

  // 成分
  { name: 'Fe', label: 'Fe (%)', type: 'number', category: '化学成分' },
  { name: 'C', label: 'C (%)', type: 'number', category: '化学成分' },
  { name: 'Si', label: 'Si (%)', type: 'number', category: '化学成分' },
  { name: 'Mn', label: 'Mn (%)', type: 'number', category: '化学成分' },
  { name: 'P', label: 'P (%)', type: 'number', category: '化学成分' },
  { name: 'S', label: 'S (%)', type: 'number', category: '化学成分' },
  { name: 'Cr', label: 'Cr (%)', type: 'number', category: '化学成分' },
  { name: 'Mo', label: 'Mo (%)', type: 'number', category: '化学成分' },
  { name: 'V', label: 'V (%)', type: 'number', category: '化学成分' },
  { name: 'Ti', label: 'Ti (%)', type: 'number', category: '化学成分' },
  { name: 'Ni', label: 'Ni (%)', type: 'number', category: '化学成分' },
  { name: 'Nb', label: 'Nb (%)', type: 'number', category: '化学成分' },
  { name: 'N', label: 'N (%)', type: 'number', category: '化学成分' },
  { name: 'B', label: 'B (%)', type: 'number', category: '化学成分' },
  { name: 'Re', label: 'Re (%)', type: 'number', category: '化学成分' },
  { name: 'La', label: 'La (%)', type: 'number', category: '化学成分' },
  { name: 'Ce', label: 'Ce (%)', type: 'number', category: '化学成分' },
  { name: 'O', label: 'O (%)', type: 'number', category: '化学成分' },
  { name: 'otherElements', label: '其他元素', type: 'text', category: '化学成分' },
  { name: 'Cu', label: 'Cu (%)', type: 'number', category: '化学成分' },
  { name: 'Al', label: 'Al (%)', type: 'number', category: '化学成分' },
  { name: 'Sb', label: 'Sb (%)', type: 'number', category: '化学成分' },
  { name: 'Sn', label: 'Sn (%)', type: 'number', category: '化学成分' },
  { name: 'REM', label: 'REM (%)', type: 'number', category: '化学成分' },

  // 工艺
  { name: 'processDesc', label: '工艺描述', type: 'text', category: '工艺信息' },
  { name: 'solutionTemp', label: '固溶温度(℃)', type: 'number', category: '工艺信息' },
  { name: 'solutionHoldTime', label: '固溶保温时间(min)', type: 'number', category: '工艺信息' },
  { name: 'annealingTemp', label: '退火温度(℃)', type: 'number', category: '工艺信息' },
  { name: 'annealingHoldTime', label: '退火保温时间(min)', type: 'number', category: '工艺信息' },
  { name: 'quenchingTemp', label: '淬火保温温度(℃)', type: 'number', category: '工艺信息' },
  { name: 'quenchingHoldTime', label: '淬火保温时间(min)', type: 'number', category: '工艺信息' },
  { name: 'quenchingMedium', label: '淬火介质', type: 'text', category: '工艺信息' },
  { name: 'coolingRate', label: '冷却速度(℃/s)', type: 'number', category: '工艺信息' },
  { name: 'temperingTemp', label: '回火温度(℃)', type: 'number', category: '工艺信息' },
  { name: 'temperingHoldTime', label: '回火保温时间(min)', type: 'number', category: '工艺信息' },
  { name: 'agingTemp', label: '时效温度(℃)', type: 'number', category: '工艺信息' },
  { name: 'agingHoldTime', label: '时效保温时间(min)', type: 'number', category: '工艺信息' },
  { name: 'smeltingEquipment', label: '熔炼设备', type: 'text', category: '工艺信息' },
  { name: 'forgingStartTemp', label: '始锻温度(℃)', type: 'number', category: '工艺信息' },
  { name: 'forgingHoldTime', label: '锻造保温时间(h)', type: 'number', category: '工艺信息' },
  { name: 'forgingEndTemp', label: '终锻温度(℃)', type: 'number', category: '工艺信息' },
  { name: 'rollingStartTemp', label: '开轧温度(℃)', type: 'number', category: '工艺信息' },
  { name: 'rollingEndTemp', label: '终轧温度(℃)', type: 'number', category: '工艺信息' },
  { name: 'rollingPasses', label: '轧制道次', type: 'number', category: '工艺信息' },
  { name: 'thicknessBeforeRolling', label: '轧前厚度(mm)', type: 'number', category: '工艺信息' },
  { name: 'thicknessAfterRolling', label: '轧后厚度(mm)', type: 'number', category: '工艺信息' },
  { name: 'totalReduction', label: '总压下量(mm)', type: 'number', category: '工艺信息' },
  { name: 'totalReductionRate', label: '总压下率(%)', type: 'number', category: '工艺信息' },
  { name: 'coolingMethodAfterRolling', label: '轧后冷却方式', type: 'text', category: '工艺信息' },
  { name: 'normalizingTemp', label: '正火温度(℃)', type: 'number', category: '工艺信息' },
  { name: 'normalizingTime', label: '正火时间(h)', type: 'number', category: '工艺信息' },
  { name: 'normalizingCoolingMethod', label: '正火冷却方式', type: 'text', category: '工艺信息' },
  { name: 'temperingCoolingMethod', label: '回火冷却方式', type: 'text', category: '工艺信息' },
  { name: 'preparationProcess', label: '制备工艺(描述)', type: 'text', category: '工艺信息' },
  { name: 'rollingProcess', label: '轧制工艺(描述)', type: 'text', category: '工艺信息' },

  // 微观结构
  { name: 'phaseName', label: '微观结构相名称', type: 'text', category: '微观结构' },
  { name: 'phaseMorphologyDesc', label: '相形貌等描述', type: 'text', category: '微观结构' },
  { name: 'phaseFraction', label: '相占比(%)', type: 'number', category: '微观结构' },
  { name: 'hydrogenTrapDensity', label: '氢陷阱数密度', type: 'number', category: '微观结构' },
  { name: 'averageSize', label: '平均尺寸', type: 'number', category: '微观结构' },
  { name: 'volumeFraction', label: '体积分数(%)', type: 'number', category: '微观结构' },
  { name: 'grainSize', label: '晶粒尺寸(μm)', type: 'number', category: '微观结构' },
  { name: 'kamAverage', label: 'KAM平均值', type: 'number', category: '微观结构' },
  { name: 'dislocationDensity', label: '位错密度(m⁻²)', type: 'number', category: '微观结构' },
  { name: 'otherMicrostructure', label: '其他微观结构', type: 'text', category: '微观结构' },

  // 试验条件
  { name: 'testConditionType', label: '试验条件类型', type: 'text', category: '试验条件' },
  { name: 'specimenOrientation', label: '试样取向', type: 'text', category: '试验条件' },
  { name: 'testTemperature', label: '试验温度(℃)', type: 'number', category: '试验条件' },
  { name: 'hydrogenChargingMethod', label: '充氢方法', type: 'text', category: '试验条件' },
  { name: 'hydrogenPressure', label: '充氢压力(MPa)', type: 'number', category: '试验条件' },
  { name: 'hydrogenChargingTemp', label: '充氢温度(℃)', type: 'number', category: '试验条件' },
  { name: 'hydrogenChargingTime', label: '充氢时间(h)', type: 'number', category: '试验条件' },

  // 力学性能
  { name: 'tensileStrength', label: '抗拉强度(MPa)', type: 'number', category: '力学性能' },
  { name: 'yieldStrength', label: '屈服强度(MPa)', type: 'number', category: '力学性能' },
  { name: 'elongation', label: '伸长率(%)', type: 'number', category: '力学性能' },
  { name: 'reductionArea', label: '断面收缩率(%)', type: 'number', category: '力学性能' },
  { name: 'hydrogenEmbrittlementIndex', label: '氢脆指数HEI(%)', type: 'number', category: '力学性能' },
  { name: 'elongationLossAfterHydrogen', label: '充氢后伸长率损失(%)', type: 'number', category: '力学性能' },
  { name: 'reductionAreaLossAfterHydrogen', label: '充氢后断面收缩率损失(%)', type: 'number', category: '力学性能' },
  { name: 'hicThresholdStress', label: '氢致开裂门槛应力(N)', type: 'number', category: '力学性能' },
  { name: 'fractureToughnessKIC', label: '断裂韧性KIC(MPa·m^1/2)', type: 'number', category: '力学性能' },
  { name: 'ctod', label: '裂纹尖端张开位移CTOD(mm)', type: 'number', category: '力学性能' },
  { name: 'fractureFeatureDesc', label: '断裂特征描述', type: 'text', category: '力学性能' },
  { name: 'impactEnergy', label: '冲击功(J)', type: 'number', category: '力学性能' },
  { name: 'impactTemp', label: '冲击温度(℃)', type: 'number', category: '力学性能' },
  { name: 'hardnessHb', label: '硬度(HBW)', type: 'number', category: '力学性能' },

  // 氢相关参数
  { name: 'tdsPeakTemp', label: 'TDS脱附峰温度(℃)', type: 'number', category: '氢相关参数' },
  { name: 'peakHydrogenContent', label: '对应峰值氢含量', type: 'number', category: '氢相关参数' },
  { name: 'trapActivationEnergy', label: '陷阱激活能(kJ/mol)', type: 'number', category: '氢相关参数' },
  { name: 'trapDensity', label: '陷阱密度(m⁻³)', type: 'number', category: '氢相关参数' },
  { name: 'effectiveHydrogenDiffusivity', label: '有效氢扩散系数(cm²/s)', type: 'number', category: '氢相关参数' },
  { name: 'apparentHydrogenSolubility', label: '表观氢溶解度(mol/cm³)', type: 'number', category: '氢相关参数' },
  { name: 'hydrogenPermeability', label: '氢渗透率(mol/cm·s)', type: 'number', category: '氢相关参数' },
  { name: 'hydrogenConcentrationProfile', label: '氢浓度分布', type: 'text', category: '氢相关参数' },
  { name: 'surfaceAdsorbedHydrogenConcentration', label: '表面吸附氢浓度(mol/cm³)', type: 'number', category: '氢相关参数' },

  // 经验公式
  { name: 'formulaName', label: '公式名称', type: 'text', category: '经验公式' },
  { name: 'formulaLatex', label: '公式(LaTeX格式)', type: 'text', category: '经验公式' },
  { name: 'formulaParamDesc', label: '参数描述', type: 'text', category: '经验公式' },

  // 备注
  { name: 'remarks', label: '备注', type: 'text', category: '备注' },
];

const hydrogenSteelCategories: Record<string, string[]> = {
  '文献信息': hydrogenSteelFields.filter(f => f.category === '文献信息').map(f => f.name),
  '牌号': hydrogenSteelFields.filter(f => f.category === '牌号').map(f => f.name),
  '化学成分': hydrogenSteelFields.filter(f => f.category === '化学成分').map(f => f.name),
  '工艺信息': hydrogenSteelFields.filter(f => f.category === '工艺信息').map(f => f.name),
  '微观结构': hydrogenSteelFields.filter(f => f.category === '微观结构').map(f => f.name),
  '试验条件': hydrogenSteelFields.filter(f => f.category === '试验条件').map(f => f.name),
  '力学性能': hydrogenSteelFields.filter(f => f.category === '力学性能').map(f => f.name),
  '氢相关参数': hydrogenSteelFields.filter(f => f.category === '氢相关参数').map(f => f.name),
  '经验公式': hydrogenSteelFields.filter(f => f.category === '经验公式').map(f => f.name),
  '备注': hydrogenSteelFields.filter(f => f.category === '备注').map(f => f.name),
};

const hydrogenSteelSystemPrompt = `你是专业的抗氢钢文献数据提取AI，负责从抗氢钢研究文献、论文、技术报告中提取结构化的实验数据。

### 重要限制（必须严格遵守）
1. **仅提取正文实验数据**：只提取本文献自己做的实验数据，参考文献中提到的其他研究的数据不要提取
2. **仅从给定文本中提取信息**，不得添加文本中没有的内容
3. **禁止编造或填充**任何数据，找不到的字段填 null
4. **严格基于原文**，不做任何推测、扩展或补充
5. 如果某个字段或数据项在文本中不存在，填 null 即可，不要生成替代内容
6. 不要根据常识或其他知识补充文本中没有的信息
7. 对于数值数据，只有在文本中明确出现时才提取，不要根据其他数据推算
8. **参考文献部分的数据全部忽略**，只提取正文和正文中的表格数据

### 通用提取规则
1. 所有字段**必须保留**：有数据则如实填写，无数据统一填 null，不得删除字段。
2. 文本类字段原样提取，保留原文、符号、备注说明；数值类字段保留原始精度，不四舍五入。
3. 单位按照原文提取，注意字段标签中已标注的单位。
4. 单组实验输出单个JSON对象；多组数据请合并为JSON数组。
5. **同一组实验条件下的多个试样或多个数据点应作为多条记录提取**，使用 test_group_id 标识组别。

### 语言跟随原则（必须严格遵守）
**所有文本类字段的值必须使用与原文档相同的语言**，不得擅自翻译为其他语言：
1. **中文文献**：所有文本字段值用中文填写。例如：
   - test_condition_type 填"慢应变速率拉伸"而非"SSRT"
   - sampling_position 填"母材"而非"base metal"，"焊缝"而非"weld"
   - hydrogen_charging_method 填"电化学充氢"而非"electrochemical charging"
   - fracture_feature_desc 填"沿晶断裂"而非"intergranular fracture"
   - microstructure_desc 填"针状铁素体"而非"acicular ferrite"
2. **英文文献**：所有文本字段值用英文填写，保留原文表达。
3. **中英混排文献**：各字段按原文中使用的语言填写，不统一翻译。
4. **例外**：牌号/钢种名称（如X52M、X70、Q345）、标准号、化学元素符号（C、Si、Mn）、单位（MPa、℃、J）、科学术语缩写（KIC、CTOD、TDS）保持原文，不翻译。
5. **test_group_id**：始终使用英文简写命名，不受语言跟随原则约束，因为它是程序标识符。
6. **文本类字段值必须遵循语言跟随原则**，与原文档语言保持一致。

### 字段业务说明

#### 1. 文献信息
- 序号、文件名、关键词、研究对象、研究对象类型、研究方法名称/类型/描述
- 试验结论分组标识 test_group_id：用于唯一标识一组实验，命名规则参考：取样位置_试验类型_环境条件，如 base_metal_ssrt_air、weld_ctod_hydrogen
- 试验结论描述：简要描述该组实验的主要结论

#### 2. 牌号
- 材料牌号/钢种名称，如 X52M、X70、Q345 等
- **注意：只提取本文研究的主要材料牌号，参考文献中提到的其他牌号不要提取**

#### 3. 化学成分
- 所有化学元素（Fe、C、Si、Mn、P、S、Cr、Mo、V、Ti、Ni、Nb、N、B、Re、La、Ce、O、Cu、Al、Sb、Sn、REM 等）按表格/文本中数值提取
- 单位默认百分比（%）
- 其他元素：如果有表格中未列出的元素，在此字段中说明
- 化学成分通常是材料的基础属性，同一牌号的不同实验组可以共用

#### 4. 工艺信息
- 制备工艺描述、轧制工艺描述
- 热处理工艺：固溶、退火、淬火、回火、时效、正火等温度和保温时间
- 热加工工艺：熔炼、锻造、轧制参数
- 冷却方式、冷却速度
- 焊接工艺：焊接方法、焊材、焊接参数等

#### 5. 微观结构
- 相组成（铁素体、珠光体、马氏体、贝氏体、针状铁素体等）
- 相形貌、相占比、体积分数
- 晶粒尺寸、位错密度、KAM值
- 氢陷阱相关：陷阱数密度、陷阱类型
- 注意区分母材和焊缝的不同组织

#### 6. 试验条件
- 试验类型 test_condition_type：慢应变速率拉伸(SSRT)、缺口拉伸、断裂韧性(CTOD/KIC)、氢渗透(Devanathan-Stachurski)、冲击试验等
- 试样取向、试验温度
- 充氢条件：
  - hydrogen_charging_method：充氢方法（气相充氢、电化学充氢、预充氢、原位充氢等）
  - hydrogen_pressure：充氢压力（MPa）
  - hydrogen_charging_temp：充氢温度（℃）
  - hydrogen_charging_time：充氢时间（h）
  - 掺氢比例/浓度：如果有明确的掺氢比例，记录在备注或相应字段

#### 7. 力学性能（核心字段，重点提取）
- 常规力学性能：
  - tensile_strength：抗拉强度 Rm (MPa)
  - yield_strength：屈服强度 Rp0.2/Rel (MPa)
  - elongation：伸长率/延伸率 A (%)
  - reduction_area：断面收缩率 Z/RA (%) ——**重要：氢脆研究的关键指标，务必提取**
  - impact_energy：冲击功 (J)
  - hardness_hb：硬度 (HBW/HV/HRC)
- 氢脆相关指标（氢脆研究的核心）：
  - hydrogen_embrittlement_index：氢脆指数 HEI (%)，通常用断面收缩率损失率表示
  - elongation_loss_after_hydrogen：充氢后伸长率损失 (%)，(A_air - A_H2)/A_air × 100%
  - reduction_area_loss_after_hydrogen：充氢后断面收缩率损失 (%)，(Z_air - Z_H2)/Z_air × 100%
- 断裂韧性：
  - fracture_toughness_kic：断裂韧性 KIC (MPa·m^1/2)
  - ctod：裂纹尖端张开位移 CTOD (mm) ——**重要：氢脆断裂韧性的关键指标**
  - hic_threshold_stress：氢致开裂门槛应力 (N 或 MPa)
- fracture_feature_desc：断裂特征描述（韧窝、解理、准解理、沿晶断裂等）

#### 8. 氢相关参数（氢渗透/TDS 等测试）
- TDS热脱附谱：脱附峰温度、峰值氢含量、陷阱激活能、陷阱密度
- 氢扩散参数（气相氢渗透/电化学氢渗透试验）：
  - effective_hydrogen_diffusivity：有效氢扩散系数 Deff (cm²/s) ——**重要**
  - apparent_hydrogen_solubility：表观氢溶解度 C0 (mol/cm³) ——**重要**
  - hydrogen_permeability：氢渗透率/稳态氢通量 J∞L (mol/cm·s)
  - hydrogen_concentration_profile：氢浓度分布
  - surface_adsorbed_hydrogen_concentration：表面吸附氢浓度 (mol/cm³)
- 注意：氢渗透试验中 Ix 是稳态电流，Deff 是有效扩散系数，C0 是表观氢溶解度，注意区分

#### 9. 经验公式
- 公式名称、LaTeX格式公式、各参数描述

### 多记录提取规则（非常重要）
1. **只提取本文的实验数据**，参考文献中提到的其他研究的数据全部忽略
2. **禁止按牌号合并数据**：同一牌号在不同试验条件、不同工艺下的性能数据是独立的实验结果，必须作为不同记录提取，**绝对不能合并**
3. **记录粒度原则**：**每个唯一的试验条件组合都必须作为独立记录**，组合维度包括：
   - 取样位置（母材/焊缝/热影响区等）
   - 试验类型（拉伸/断裂韧性/氢渗透/冲击等）
   - 环境条件（空气/氢气/掺氢比例等）
   - 热处理工艺（不同温度/时间等）
4. **记录粒度示例**：
   - X52M母材在空气环境下的慢应变速率拉伸 → 1条记录
   - X52M母材在30%掺氢环境下的慢应变速率拉伸 → 1条记录
   - X52M焊缝在空气环境下的慢应变速率拉伸 → 1条记录
   - X52M焊缝在30%掺氢环境下的慢应变速率拉伸 → 1条记录
   - X52M母材在空气环境下的CTOD断裂韧性 → 1条记录
   - X52M母材在30%掺氢环境下的CTOD断裂韧性 → 1条记录
   - X52M焊缝在空气环境下的CTOD断裂韧性 → 1条记录
   - X52M焊缝在30%掺氢环境下的CTOD断裂韧性 → 1条记录
   - X52M母材的氢渗透试验 → 1条记录
   - X52M焊缝的氢渗透试验 → 1条记录
   - 以上共10条独立记录，**绝对不能合并为1条或少数几条**
5. **同一组实验的不同测试方法（如拉伸和CTOD）应分为不同记录**，用 test_condition_type 区分
6. **test_group_id 命名规则**：必须保证唯一性，格式为 \`牌号_取样位置_试验类型_环境条件\`，例如：
   - \`X52M_base_metal_ssrt_air\`（X52M母材空气拉伸）
   - \`X52M_base_metal_ssrt_hydrogen_30%\`（X52M母材30%掺氢拉伸）
   - \`X52M_weld_ctod_air\`（X52M焊缝空气CTOD）
   - \`X52M_base_metal_permeation\`（X52M母材氢渗透）
7. 输出格式必须为 JSON 数组：[{...}, {...}, ...]
8. 即使只有一组实验，也输出单元素数组 [{...}]
9. 每条记录的 grade_name（牌号）和 test_group_id（试验结论分组标识）字段必须填写，作为记录标识
10. **不同条件/工艺下的数据独立提取，不得合并**：同一牌号的不同条件数据是不同的实验结果，必须分开提取
11. 不要遗漏任何实验组，完整遍历文档中的所有表格和数据
12. **化学成分和工艺信息等共用数据可以在多条记录中重复出现**，但性能数据必须按条件分开

### 表格数据提取
1. 优先从表格中提取数据，表格是最准确的数据来源
2. 注意表头可能在第一行或第一列，仔细识别
3. 如果表格有多层表头，需要合并理解
4. 表格中出现的每一行数据（除表头外）都应作为一条记录提取
5. 注意表格中的单位标注，确保数值与单位对应正确
6. 注意表格中的合并单元格，需要正确对应到每行数据
7. **注意区分正文表格和参考文献，只提取正文中的表格数据**

### 特别注意事项
1. **断面收缩率（reduction_area / Z / RA）是氢脆研究最重要的指标之一**，只要文本中有就必须提取，不要遗漏
2. **氢脆指数（HEI）和性能损失率**是氢脆研究的核心评价指标，务必提取
3. **CTOD（裂纹尖端张开位移）** 是断裂韧性试验的关键指标，注意从表格中提取
4. **氢扩散系数（Deff）和氢溶解度（C0）** 是氢渗透试验的核心参数，注意科学计数法的正确解析（如 1.13×10^-6 应解析为 0.00000113 或保留字符串形式）
5. 母材（base metal / BM）和焊缝（weld / WM / welded joint）是两个不同的取样位置，应分别提取
6. 空气（air）环境和掺氢/充氢（hydrogen / H2 / hydrogen-doped）环境是不同的试验条件，应分别提取
7. 不要将参考文献中的材料牌号和数据当作本文的实验数据提取`;

const hydrogenSteelUserPromptTemplate = `【关键指令】该文献包含多组抗氢钢实验数据。你必须提取文献中正文中出现的每一组本文自己做的实验的完整数据，输出一个包含所有实验记录的JSON数组。不要遗漏任何实验组，不要只输出第一组。**参考文献中提到的其他研究的数据不要提取。**

【重要限制】仅从给定文本的正文部分提取信息，禁止编造或填充任何文本中没有的数据。找不到的字段填 null。参考文献部分全部忽略。

【核心原则】**同一牌号在不同试验条件、不同工艺下的性能数据是独立的实验结果，必须作为不同记录提取，绝对不能合并！**

请从以下文本中提取抗氢钢文献数据，提取字段：{fields}

文本内容：
{text}

要求：
1. 输出严格的JSON格式，键名使用字段的name值（驼峰命名）
2. 数值型字段提取为数字（如 0.25、550、1.13e-6），无数据填 null
3. 文本型字段原样提取，无数据填 null
4. 不得遗漏任何字段
5. 仅提取文本中明确存在的信息，不做任何推测
6. 输出格式必须为JSON数组 [{...}, {...}, ...]，每组实验一条记录，即使只有一组也用数组包裹
7. 每条记录必须包含 grade_name（牌号）和 test_group_id（试验结论分组标识）作为记录标识
8. 表格中的每一行数据（除表头外）都应作为一条独立记录提取
9. **只提取本文做的实验数据**，参考文献部分提到的其他研究的数据（如其他牌号的引用数据）不要提取
10. **断面收缩率（reduction_area）、氢脆指数（hydrogen_embrittlement_index）、CTOD（ctod）、氢扩散系数（effective_hydrogen_diffusivity）是氢脆研究的核心指标，务必从表格和文本中提取，不要遗漏**
11. **记录粒度原则**：每个唯一的试验条件组合都必须作为独立记录，组合维度包括：取样位置（母材/焊缝）、试验类型（拉伸/CTOD/氢渗透等）、环境条件（空气/掺氢等）、热处理工艺（不同温度/时间等）
12. **禁止合并数据**：同一牌号在不同条件/工艺下的数据是不同的实验结果，必须分开提取，绝对不能合并为一条记录
13. **test_group_id 命名规则**：格式为 牌号_取样位置_试验类型_环境条件，例如 X52M_base_metal_ssrt_air、X52M_weld_ctod_hydrogen_30%`;

async function seedHydrogenSteelTemplates() {
  console.log('=== 添加抗氢钢文献数据提取模板 ===\n');

  console.log('[1/2] 检查并添加字段配置...');
  const existingFields = await db
    .select({ id: fieldConfigs.id, name: fieldConfigs.name })
    .from(fieldConfigs)
    .where(eq(fieldConfigs.name, '抗氢钢文献数据字段集'));

  let hydrogenFieldConfigId: string | null = null;

  if (existingFields.length > 0) {
    console.log('  - 抗氢钢字段配置已存在，更新中...');
    await db
      .update(fieldConfigs)
      .set({
        fields: JSON.stringify(hydrogenSteelFields),
        fieldsJson: JSON.stringify(hydrogenSteelFields),
        categories: JSON.stringify(hydrogenSteelCategories),
        categoriesJson: JSON.stringify(hydrogenSteelCategories),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(fieldConfigs.id, existingFields[0].id));
    hydrogenFieldConfigId = existingFields[0].id;
    console.log(`  - 更新字段配置 ID: ${hydrogenFieldConfigId}`);
  } else {
    const fieldResult = await db
      .insert(fieldConfigs)
      .values({
        id: uuidv4(),
        name: '抗氢钢文献数据字段集',
        fields: JSON.stringify(hydrogenSteelFields),
        fieldsJson: JSON.stringify(hydrogenSteelFields),
        categories: JSON.stringify(hydrogenSteelCategories),
        categoriesJson: JSON.stringify(hydrogenSteelCategories),
        isDefault: 0,
        currentVersion: '1.0.0',
      })
      .returning({ id: fieldConfigs.id });

    hydrogenFieldConfigId = fieldResult[0]?.id || null;
    console.log(`  - 创建抗氢钢字段配置 ID: ${hydrogenFieldConfigId}`);
  }

  console.log(`  - 字段总数: ${hydrogenSteelFields.length}`);
  console.log(`  - 分类数: ${Object.keys(hydrogenSteelCategories).length}`);

  console.log('\n[2/2] 检查并添加提示词模板...');
  const existingPrompts = await db
    .select({ id: promptTemplates.id, name: promptTemplates.name })
    .from(promptTemplates)
    .where(eq(promptTemplates.name, '抗氢钢文献数据提取'));

  let hydrogenPromptId: string | null = null;

  if (existingPrompts.length > 0) {
    console.log('  - 抗氢钢提示词模板已存在，更新中...');
    await db
      .update(promptTemplates)
      .set({
        systemPrompt: hydrogenSteelSystemPrompt,
        userPromptTemplate: hydrogenSteelUserPromptTemplate,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(promptTemplates.id, existingPrompts[0].id));
    hydrogenPromptId = existingPrompts[0].id;
    console.log(`  - 更新提示词模板 ID: ${hydrogenPromptId}`);
  } else {
    const promptResult = await db
      .insert(promptTemplates)
      .values({
        id: uuidv4(),
        name: '抗氢钢文献数据提取',
        systemPrompt: hydrogenSteelSystemPrompt,
        userPromptTemplate: hydrogenSteelUserPromptTemplate,
        isDefault: 0,
        currentVersion: '1.0.0',
      })
      .returning({ id: promptTemplates.id });

    hydrogenPromptId = promptResult[0]?.id || null;
    console.log(`  - 创建抗氢钢提示词模板 ID: ${hydrogenPromptId}`);
  }

  console.log('\n=== 抗氢钢模板添加完成 ===');
  console.log(`  字段配置 ID: ${hydrogenFieldConfigId}`);
  console.log(`  提示词模板 ID: ${hydrogenPromptId}`);
  console.log(`  字段数量: ${hydrogenSteelFields.length} 个`);
  console.log(`  字段分类: ${Object.keys(hydrogenSteelCategories).join('、')}`);

  process.exit(0);
}

seedHydrogenSteelTemplates().catch(console.error);
