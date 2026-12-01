/**
 * 资料类型知识结构预设 种子数据
 *
 * 创建 5 类资料类型的预设模板（章节结构识别规则 + pre_chain 提取 Prompt + 字段分区映射）。
 * 幂等：按 presetType 查重，存在则更新，不存在则插入。
 *
 * 运行：npm run db:seed-presets
 */

import { db } from './index';
import { knowledgePresets } from './schema';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { FRAMEWORK_ZONES } from '../services/researchChainTypes';

interface StagePrompts {
  stageA: string;
  stageB: string;
}

interface PresetSeed {
  presetType: string;
  name: string;
  chapterRules: {
    sections: Array<{ key: string; patterns: string[]; stage?: 'A' | 'B'; mapToZone?: string }>;
  };
  stagePrompts: StagePrompts;
  zones: string[];
}

/** 意图链（阶段 A）提取 Prompt 公共尾部 */
const STAGE_A_COMMON = `### 输出要求
1. 输出严格 JSON 对象（不是数组），无额外文本
2. 只提取原文中明确存在的节点，不编造
3. 每个节点必须带 source_anchor（原文出处片段，20-60 字）
4. 找不到的节点省略，不要输出 text 为空的节点
5. intent_summary 用一段话概括："为了研究 XX，针对 XX 问题，提出 XX 假设，确定 XX 目标，得到 XX 结论"`;

/** 方案细化链（阶段 B）提取 Prompt 公共尾部 */
const STAGE_B_COMMON = `### 输出要求
1. 输出严格 JSON 对象（不是数组），无额外文本
2. 只提取原文中明确存在的节点，不编造
3. 每个节点必须带 source_anchor（原文出处片段，20-60 字）
4. 材料因果节点（Composition/Process/Structure/Property）必须标注 material_role：target（本文研究对象）/ comparison（对照材料）/ unknown
5. 找不全的节点省略，不要输出空节点`;

const PRESETS: PresetSeed[] = [
  {
    presetType: 'standard',
    name: '材料产品标准',
    chapterRules: {
      sections: [
        { key: 'scope', patterns: ['范围', '1 范围', 'Scope'], mapToZone: 'A' },
        { key: 'grade_chem', patterns: ['牌号', '化学成分', '化学成份', '牌号及化学成分', 'Chemical composition'], mapToZone: 'C' },
        { key: 'mech', patterns: ['力学性能', '机械性能', 'Mechanical properties'], mapToZone: 'G' },
        { key: 'process', patterns: ['工艺性能', '交货状态', '热处理'], mapToZone: 'D' },
        { key: 'dimension', patterns: ['尺寸', '外形', '允许偏差'], mapToZone: 'L' },
      ],
    },
    stagePrompts: {
      stageA: `你是材料标准知识链路梳理专家。请从材料产品标准文本中提取"意图链"节点。

### 节点类型（只提取以下 5 类，type 用英文原名）
- Scenario（研究/应用场景）：该标准面向什么应用场景或工程需求
- Problem（问题）：该标准要解决什么问题（如统一牌号、规范性能、保证互换性）
- Hypothesis（假设/依据）：标准制定所依据的技术判断（如"提高 Cr 含量可改善耐蚀性"）
- Goal（目标）：标准要实现的目标（如"规定 XX 牌号的成分与性能要求"）
- Conclusion（结论）：标准的核心结论（如"符合本标准的 XX 牌号可用于 XX"）

### 边类型（只使用以下 7 类）
SETS_GOAL、PROPOSES、DESIGNS、CONCLUDES、LEADS_TO、SUPPORTS、BASES_ON

### 输出格式
{
  "nodes": [{"id":"Scenario_XX","type":"Scenario","label":"...","source_anchor":"..."}],
  "edges": [{"source":"Scenario_XX","target":"Goal_XX","type":"SETS_GOAL"}],
  "intent_summary": "..."
}

${STAGE_A_COMMON}

### 待梳理文本
{text}`,
      stageB: `你是材料标准知识链路梳理专家。请从材料产品标准文本中提取"方案细化链"与材料因果节点。

### 节点类型（只提取以下 7 类，type 用英文原名）
- Scheme（标准方案）：标准规定的牌号体系/指标体系
- Experiment（试验方法）：标准引用的试验方法
- Composition（成分）：牌号对应的化学成分
- Process（工艺）：交货状态、热处理等工艺要求
- Structure（结构）：组织要求（如有）
- Property（性能）：力学/物理/工艺性能指标
- Result（结果）：判定结果或合格指标

### 边类型（只使用以下 9 类）
EXECUTES、PART_OF、DETERMINES、GENERATES、CONSTRAINS、YIELDS、SUBTYPE_OF、MEASURED_AS、CALCULATED_FROM

### 输出格式
{
  "nodes": [{"id":"Composition_XX","type":"Composition","label":"...","material_role":"target","source_anchor":"..."}],
  "edges": [{"source":"Composition_XX","target":"Property_XX","type":"DETERMINES"}]
}

${STAGE_B_COMMON}

### 待梳理文本
{text}`,
    },
    zones: ['A', 'B', 'C', 'D', 'E', 'G', 'L'],
  },
  {
    presetType: 'test_method',
    name: '试验方法标准',
    chapterRules: {
      sections: [
        { key: 'principles', patterns: ['原理', '方法原理', 'Principle'], mapToZone: 'A' },
        { key: 'specimen', patterns: ['试样', '试件', 'Specimen'], mapToZone: 'F' },
        { key: 'equipment', patterns: ['设备', '仪器', '装置', 'Apparatus'], mapToZone: 'F' },
        { key: 'procedure', patterns: ['试验步骤', '步骤', 'Procedure'], mapToZone: 'A' },
        { key: 'result_calc', patterns: ['结果计算', '结果', '计算', 'Calculation'], mapToZone: 'L' },
      ],
    },
    stagePrompts: {
      stageA: `你是试验方法标准知识链路梳理专家。请从试验方法标准文本中提取"意图链"节点。

### 节点类型（只提取以下 5 类）
- Scenario（应用场景）：该方法适用于何种检测场景
- Problem（问题）：该方法要解决的检测问题（如"准确测定 XX 含量"）
- Hypothesis（原理假设）：方法所依据的原理（如"XX 在特定波长有特征吸收"）
- Goal（目标）：方法要达到的目标（如"给出可重复的测定步骤与判定"）
- Conclusion（结论）：方法的适用范围与结论（如"本方法适用于 XX 含量 0.001%~1.0%"）

### 边类型（只使用以下 7 类）
SETS_GOAL、PROPOSES、DESIGNS、CONCLUDES、LEADS_TO、SUPPORTS、BASES_ON

### 输出格式
{
  "nodes": [{"id":"Scenario_XX","type":"Scenario","label":"...","source_anchor":"..."}],
  "edges": [{"source":"Scenario_XX","target":"Goal_XX","type":"SETS_GOAL"}],
  "intent_summary": "..."
}

${STAGE_A_COMMON}

### 待梳理文本
{text}`,
      stageB: `你是试验方法标准知识链路梳理专家。请从试验方法标准文本中提取"方案细化链"节点。

### 节点类型（只提取以下 5 类）
- Scheme（方法方案）：方法总体设计（如滴定法/光谱法/色谱法）
- Experiment（试验步骤）：具体试验步骤与操作
- Property（测量量）：被测量的性能/参数（如屈服强度、含量）
- Result（结果）：结果计算方法与判定
- Structure（试样结构）：试样制备要求（如有）

### 边类型（只使用以下 6 类）
EXECUTES、PART_OF、YIELDS、SUBTYPE_OF、MEASURED_AS、CALCULATED_FROM

### 输出格式
{
  "nodes": [{"id":"Scheme_XX","type":"Scheme","label":"...","source_anchor":"..."}],
  "edges": [{"source":"Scheme_XX","target":"Result_XX","type":"YIELDS"}]
}

${STAGE_B_COMMON}

### 待梳理文本
{text}`,
    },
    zones: ['A', 'F', 'L'],
  },
  {
    presetType: 'paper',
    name: '期刊论文',
    chapterRules: {
      sections: [
        { key: 'abstract', patterns: ['摘要', 'Abstract'], stage: 'A', mapToZone: 'A' },
        { key: 'introduction', patterns: ['引言', '前言', 'Introduction'], stage: 'A', mapToZone: 'A' },
        { key: 'methods', patterns: ['实验', '方法', 'Materials and Methods', 'Experimental'], stage: 'B', mapToZone: 'D' },
        { key: 'results', patterns: ['结果', '结果与讨论', 'Results'], stage: 'B', mapToZone: 'G' },
        { key: 'discussion', patterns: ['讨论', 'Discussion'], stage: 'B', mapToZone: 'A' },
        { key: 'conclusion', patterns: ['结论', 'Conclusions'], stage: 'A', mapToZone: 'A' },
      ],
    },
    stagePrompts: {
      stageA: `你是材料科学研究文献知识链路梳理专家。请从论文文本中提取"意图链"节点。

### 节点类型（只提取以下 5 类）
- Scenario（研究场景）：研究的应用背景（如"汽车轻量化"）
- Problem（问题）：本研究要解决的科学/工程问题
- Hypothesis（假设）：研究提出的科学假设
- Goal（目标）：研究目标
- Conclusion（结论）：研究得出的主要结论

### 边类型（只使用以下 7 类）
SETS_GOAL、PROPOSES、DESIGNS、CONCLUDES、LEADS_TO、SUPPORTS、BASES_ON

### 输出格式
{
  "nodes": [{"id":"Scenario_XX","type":"Scenario","label":"...","source_anchor":"..."}],
  "edges": [{"source":"Scenario_XX","target":"Goal_XX","type":"SETS_GOAL"}],
  "intent_summary": "..."
}

${STAGE_A_COMMON}

### 待梳理文本
{text}`,
      stageB: `你是材料科学研究文献知识链路梳理专家。请从论文文本中提取"方案细化链"与材料因果节点。

### 节点类型（只提取以下 7 类）
- Scheme（研究方案）：整体研究方案/技术路线
- Experiment（实验）：具体实验（含正交试验、参数设计）
- Composition（成分）：材料成分设计
- Process（工艺）：制备与处理工艺
- Structure（结构）：组织/相结构表征结果
- Property（性能）：测得的力学/物理/化学性能
- Result（结果）：实验得到的关键结果

### 边类型（只使用以下 9 类）
EXECUTES、PART_OF、DETERMINES、GENERATES、CONSTRAINS、YIELDS、SUBTYPE_OF、MEASURED_AS、CALCULATED_FROM

### 输出格式
{
  "nodes": [{"id":"Composition_XX","type":"Composition","label":"...","material_role":"target","source_anchor":"..."}],
  "edges": [{"source":"Composition_XX","target":"Property_XX","type":"DETERMINES"}]
}

${STAGE_B_COMMON}

### 待梳理文本
{text}`,
    },
    zones: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'],
  },
  {
    presetType: 'thesis',
    name: '学位论文',
    chapterRules: {
      sections: [
        { key: 'intro', patterns: ['绪论', '引言', '第一章'], stage: 'A', mapToZone: 'A' },
        { key: 'review', patterns: ['文献综述', '研究现状', '综述'], stage: 'A', mapToZone: 'A' },
        { key: 'experiment', patterns: ['实验', '试验方法', '材料与方法'], stage: 'B', mapToZone: 'D' },
        { key: 'results', patterns: ['结果', '结果与讨论', '分析与讨论'], stage: 'B', mapToZone: 'G' },
        { key: 'conclusion', patterns: ['结论', '结论与展望'], stage: 'A', mapToZone: 'A' },
        { key: 'outlook', patterns: ['展望', '不足与展望'], stage: 'A', mapToZone: 'A' },
      ],
    },
    stagePrompts: {
      stageA: `你是学位论文知识链路梳理专家。请从学位论文文本中提取"意图链"节点。

### 节点类型（只提取以下 5 类）
- Scenario（研究场景）：论文研究的应用背景
- Problem（问题）：论文要解决的核心问题
- Hypothesis（假设）：论文提出的研究假设
- Goal（目标）：论文的研究目标
- Conclusion（结论）：论文的主要结论

### 边类型（只使用以下 7 类）
SETS_GOAL、PROPOSES、DESIGNS、CONCLUDES、LEADS_TO、SUPPORTS、BASES_ON

### 输出格式
{
  "nodes": [{"id":"Scenario_XX","type":"Scenario","label":"...","source_anchor":"..."}],
  "edges": [{"source":"Scenario_XX","target":"Goal_XX","type":"SETS_GOAL"}],
  "intent_summary": "..."
}

${STAGE_A_COMMON}

### 待梳理文本
{text}`,
      stageB: `你是学位论文知识链路梳理专家。请从学位论文文本中提取"方案细化链"与材料因果节点。

### 节点类型（只提取以下 7 类）
- Scheme（研究方案）：论文的技术路线与总体方案
- Experiment（实验）：各章实验设计
- Composition（成分）：材料成分
- Process（工艺）：制备/处理工艺
- Structure（结构）：组织结构表征
- Property（性能）：性能测试结果
- Result（结果）：关键实验结果

### 边类型（只使用以下 9 类）
EXECUTES、PART_OF、DETERMINES、GENERATES、CONSTRAINS、YIELDS、SUBTYPE_OF、MEASURED_AS、CALCULATED_FROM

### 输出格式
{
  "nodes": [{"id":"Composition_XX","type":"Composition","label":"...","material_role":"target","source_anchor":"..."}],
  "edges": [{"source":"Composition_XX","target":"Property_XX","type":"DETERMINES"}]
}

${STAGE_B_COMMON}

### 待梳理文本
{text}`,
    },
    zones: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'],
  },
  {
    presetType: 'book',
    name: '书籍/专著',
    chapterRules: {
      sections: [
        { key: 'preface', patterns: ['前言', '序言', '绪论'], stage: 'A', mapToZone: 'A' },
        { key: 'toc', patterns: ['目录', '章节'], stage: 'A', mapToZone: 'A' },
        { key: 'chapter', patterns: ['第.*章'], stage: 'B', mapToZone: 'A' },
        { key: 'appendix', patterns: ['附录', '索引'], stage: 'B', mapToZone: 'L' },
      ],
    },
    stagePrompts: {
      stageA: `你是材料学专著知识链路梳理专家。请从书籍文本中提取"意图链"节点。

### 节点类型（只提取以下 5 类）
- Scenario（应用场景）：本专著面向的知识/应用场景
- Problem（问题）：本专著要解决的知识梳理问题
- Hypothesis（知识假设）：专著建立的理论框架或学术观点
- Goal（目标）：专著的编写目标与知识体系覆盖范围
- Conclusion（结论）：专著的核心知识结论

### 边类型（只使用以下 7 类）
SETS_GOAL、PROPOSES、DESIGNS、CONCLUDES、LEADS_TO、SUPPORTS、BASES_ON

### 输出格式
{
  "nodes": [{"id":"Scenario_XX","type":"Scenario","label":"...","source_anchor":"..."}],
  "edges": [{"source":"Scenario_XX","target":"Goal_XX","type":"SETS_GOAL"}],
  "intent_summary": "..."
}

${STAGE_A_COMMON}

### 待梳理文本
{text}`,
      stageB: `你是材料学专著知识链路梳理专家。请从书籍文本中提取"方案细化链"节点。

### 节点类型（只提取以下 6 类）
- Scheme（知识框架）：章节知识框架
- Composition（成分）：材料成分相关知识
- Process（工艺）：工艺相关知识
- Structure（结构）：组织结构相关知识
- Property（性能）：性能相关知识
- Result（结果）：知识结论/规律

### 边类型（只使用以下 8 类）
PART_OF、DETERMINES、GENERATES、CONSTRAINS、YIELDS、SUBTYPE_OF、MEASURED_AS、CALCULATED_FROM

### 输出格式
{
  "nodes": [{"id":"Property_XX","type":"Property","label":"...","source_anchor":"..."}],
  "edges": [{"source":"Process_XX","target":"Structure_XX","type":"GENERATES"}]
}

${STAGE_B_COMMON}

### 待梳理文本
{text}`,
    },
    zones: ['A', 'B', 'C', 'D', 'E', 'G', 'L'],
  },
];

/** 构建 zoneMappingJson */
function buildZoneMapping(zoneKeys: string[]) {
  const zoneMap = new Map(FRAMEWORK_ZONES.map((z) => [z.zone, z]));
  return {
    activeZones: zoneKeys,
    zones: zoneKeys.map((k) => {
      const z = zoneMap.get(k)!;
      return { zone: z.zone, name: z.name, layer: z.layer, element: z.element };
    }),
  };
}

async function seedPresets() {
  console.log('=== 开始初始化资料类型知识结构预设 ===\n');

  const existing = await db
    .select({ id: knowledgePresets.id, presetType: knowledgePresets.presetType })
    .from(knowledgePresets);
  const typeMap = new Map(existing.map((p) => [p.presetType, p.id]));

  let inserted = 0;
  let updated = 0;

  for (const preset of PRESETS) {
    const zoneMappingJson = JSON.stringify(buildZoneMapping(preset.zones));
    const chapterRulesJson = JSON.stringify(preset.chapterRules);
    const promptTemplate = JSON.stringify(preset.stagePrompts);

    const existingId = typeMap.get(preset.presetType);
    if (existingId) {
      await db.update(knowledgePresets).set({
        name: preset.name,
        chapterRulesJson,
        promptTemplate,
        zoneMappingJson,
        enabled: 1,
        updatedAt: new Date().toISOString(),
      }).where(eq(knowledgePresets.id, existingId));
      updated++;
      console.log(`[更新] ${preset.presetType} — ${preset.name}`);
    } else {
      const id = randomUUID();
      await db.insert(knowledgePresets).values({
        id,
        presetType: preset.presetType,
        name: preset.name,
        chapterRulesJson,
        promptTemplate,
        zoneMappingJson,
        enabled: 1,
      });
      inserted++;
      console.log(`[新增] ${preset.presetType} — ${preset.name}`);
    }
  }

  console.log(`\n=== 预设初始化完成: 新增 ${inserted}, 更新 ${updated} ===`);
}

seedPresets()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ 预设初始化失败:', err);
    process.exit(1);
  });