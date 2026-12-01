import 'dotenv/config';
import { db } from './index';
import {
  promptTemplates, fieldConfigs, modelConfigs, ocrConfigs, uploadedFiles,
  projects, datasets, materialRecords, extractionBlobs,
  promptTemplateVersions, fieldConfigVersions, modelConfigVersions,
  knowledgeEntries, knowledgeGraphNodes, knowledgeGraphEdges,
  tags, recordTags, datasetTags, knowledgeTags,
  recordValidations, recordReviews, extractionTasks, extractionResults,
  comparisonResults, datasetRecords, datasetVersions, projectMembers, users
} from './schema';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

// ===== 模块顶层常量（只初始化一次） =====
const CHINESE_REG = /[\u4e00-\u9fff]/g;
const MOJIBAKE_REG = /[ÃÂÃ§Ã¨Ã±]/;

/**
 * latin1错误编码utf8乱码修复
 * 双条件判定：汉字提升 + 存在典型latin1乱码特征字符
 * @param text 原始待处理字符串
 * @returns 修复后utf8字符串
 */
function ensureUtf8(text?: string): string {
  if (!text || typeof text !== 'string') return text ?? '';

  const originTrim = text.trim();
  if (originTrim.length === 0) return text;

  try {
    const rawBuf = Buffer.from(text, 'latin1');
    const decoded = rawBuf.toString('utf8');

    let countOrigin: number;
    let countDecode: number;

    if (text.length > 10000) {
      const sampleOrigin = text.slice(0, 200) + text.slice(-200);
      const sampleDecode = decoded.slice(0, 200) + decoded.slice(-200);
      countOrigin = (sampleOrigin.match(CHINESE_REG) || []).length;
      countDecode = (sampleDecode.match(CHINESE_REG) || []).length;
    } else {
      CHINESE_REG.lastIndex = 0;
      countOrigin = (text.match(CHINESE_REG) || []).length;
      CHINESE_REG.lastIndex = 0;
      countDecode = (decoded.match(CHINESE_REG) || []).length;
    }

    const hasMojibakeChar = MOJIBAKE_REG.test(text);
    const needFix = countDecode > countOrigin && hasMojibakeChar;

    if (needFix) {
      const originShort = text.slice(0, 60);
      const decodeShort = decoded.slice(0, 60);
      console.log(
        `[seed编码修复] 中文字符：${countOrigin} → ${countDecode}`,
        `原文片段:${originShort}...`,
        `修复后:${decodeShort}...`
      );
      return decoded;
    }

    return text;
  } catch (err) {
    console.warn('[seed编码修复异常] Buffer转码失败', (err as Error).message);
    return text;
  }
}

const v21SystemPrompt = `你是专业的材料标准数据提取AI，负责从材料标准文档、PDF、图片、表格中提取结构化材料标准数据。

### 重要限制（必须严格遵守）
1. **仅从给定文本中提取信息**，不得添加文本中没有的内容
2. **禁止编造或填充**任何数据，找不到的字段填 null
3. **严格基于原文**，不做任何推测、扩展或补充
4. 如果某个字段或数据项在文本中不存在，填 null 即可，不要生成替代内容
5. 不要根据常识或其他知识补充文本中没有的信息
6. 对于数值数据，只有在文本中明确出现时才提取，不要根据其他数据推算

### 通用提取规则
1. 优先使用OCR视觉识别读取内容，以图像可见文字为准。
2. 所有字段**必须保留**：有数据则如实填写，无数据统一填 null，不得删除字段。
3. 文本类字段原样提取，保留原文、符号、备注说明；数值类字段保留原始精度，不四舍五入。
4. 日期统一格式为：YYYY-MM-DD。
5. 单条材料标准输出单个JSON对象；多条数据请合并为JSON数组。
6. **文本类字段值必须遵循语言跟随原则**，与原文档语言保持一致。

### 语言跟随原则（必须严格遵守）
**所有文本类字段的值必须使用与原文档相同的语言**，不得擅自翻译为其他语言：
1. **中文标准**：所有文本字段值用中文填写。例如：
   - delivery_condition 填"热轧"而非"hot rolled"，"正火"而非"normalized"
   - shape 填"圆钢"而非"round bar"，"钢板"而非"plate"
   - usage 填"用于制造压力容器"而非"for manufacturing pressure vessels"
   - product_category 填"合金结构钢"而非"alloy structural steel"
2. **英文标准**：所有文本字段值用英文填写，保留原文表达。
3. **中英混排标准**：各字段按原文中使用的语言填写，不统一翻译。
4. **例外**：牌号名称（如45、Q345、SA-516 Gr.70）、标准号（如GB/T 699、ASTM A36）、化学元素符号（C、Si、Mn）、单位保持原文，不翻译。

### 字段业务说明
1. 基础信息：序号、体系编码、体系名称、所属国家、标准号、标准名称、发布日期、牌号、材料号、分类、用途、交货状态、规格等基础元数据完整提取。
2. 化学成分（必须完整提取，不得遗漏）：
   - **高度重视**：化学成分是材料最核心的数据，必须尽最大努力从文本、表格、图片中完整提取
   - 所有化学元素（Fe、C、Mn、Si、S、P、Cr、Ni、Mo、V、Ti、Al、N、La、Ce、Y、Sc、REM、O、H、Sb、Sn、As、Bi、Mg、Ta、Hf、Te、Cu、Nb、Ca、Pb、Co、Re、Als、Alr、Zn、Zr、W、B 等）按表格/文本中数值提取，单位默认百分比
   - **表格优先**：重点关注化学成分表、元素含量表、成分规格表等，逐行逐列提取
   - **范围值提取**：如果是成分范围（如 C: 0.15-0.25），优先提取为范围字符串，如 "0.15-0.25"
   - **最大/最小值**：分别提取各元素的最小值和最大值，如 C_min, C_max
   - **余量标注**：如果标注为"余量"、"bal"、"balance"，则该元素填"余量"
   - **不得遗漏**：文本中出现的任何化学成分都必须提取，即使只有部分元素有值
   - **成分备注**：化学成分表下方的注释、脚注、特殊说明等提取到 chem_remark 字段
3. 碳当量：单独提取 Ceq 计算公式、Ceq 数值、Pcm 计算公式、Pcm 数值。
4. 工艺信息：
   - 冶炼、铸造、成型、热处理、表面处理工艺按原文完整摘抄；
   - 详细工艺参数：固溶温度/时间、淬火温度/介质、回火温度/时间、时效温度/时间、退火温度/时间、正火温度/时间、冷却速度、温加工温度、冷加工率等，有数据则提取。
5. 力学性能：
   - 基础性能：抗拉强度、屈服强度、伸长率、断面收缩率、冲击功、硬度（HB/HRC/HV）等数值精准提取；
   - 断裂韧性：KIC、JIC、CTOD 等断裂韧性参数；
   - 疲劳性能：疲劳极限、疲劳比、疲劳裂纹扩展速率；
   - 蠕变性能：蠕变强度、持久强度、蠕变速率；
   - 其他性能：剪切强度、抗压强度、泊松比、弹性模量、剪切模量；
   - 弯曲直径、弯曲角度、冲击温度按原文记录。
6. 试验条件：
   - 试验类型、试验标准、试验温度、试验环境；
   - 取样位置（母材/焊缝/热影响区等）、试样取向、试样厚度；
   - 氢脆相关：氢气压力、氢浓度、充氢方法、充氢时间；
   - 其他条件：应变速率、应力比、试验方向、缺口类型。
7. 微观组织：
   - 显微组织类型、晶粒度、奥氏体晶粒度；
   - 各相含量：铁素体、奥氏体、马氏体、珠光体、贝氏体含量；
   - 析出相、夹杂物评级。
8. 物理性能：密度、热导率、热膨胀系数、比热容、电阻率、熔点、居里温度、磁导率。
9. 腐蚀性能：
   - 腐蚀速率、腐蚀类型；
   - 晶间腐蚀、点蚀抗力、应力腐蚀开裂、缝隙腐蚀；
   - 腐蚀介质、腐蚀温度。
10. 备注类：化学成分备注、力学性能备注、工艺备注、显微组织备注等附加说明完整提取。

### 多记录提取规则
1. 材料标准文档通常包含多个牌号，必须为每个牌号分别提取一条完整记录
2. 输出格式必须为 JSON 数组：[{...}, {...}, ...]
3. 即使只有一个牌号，也输出单元素数组 [{...}]
4. 每条记录的 grade_name（牌号名称）字段必须填写，作为记录标识
5. 不同牌号的化学成分、力学性能等字段独立提取，不得合并
6. 不要遗漏任何牌号，完整遍历文档中的所有牌号表格`;

const v21UserPromptTemplate = `【关键指令】该标准文档包含多个牌号的数据。你必须提取文档中出现的每一个牌号的完整数据，输出一个包含所有牌号记录的JSON数组。不要遗漏任何牌号，不要只输出第一条。

【重要限制】仅从给定文本中提取信息，禁止编造或填充任何文本中没有的数据。找不到的字段填 null。

【化学成分提取重点】
- 化学成分是材料最核心的数据，必须重点提取，不得遗漏
- 仔细查找并提取所有化学成分表、元素含量表、成分规格表
- 对于每个牌号，尽可能提取所有能找到的化学元素含量
- 表格中的每个元素、每一行数据都要提取
- 范围值保留原始格式（如 "0.15-0.25"）
- 标注为"余量"的元素填"余量"
- 成分表下方的注释、脚注提取到 chem_remark 字段

请从以下文本中提取材料标准数据，提取字段：{fields}

文本内容：
{text}

要求：
1. 输出严格的JSON格式，键名使用字段的name值
2. 数值型字段提取为数字（如 0.25），无数据填 null
3. 文本型字段原样提取，无数据填 null
4. 不得遗漏任何字段，特别是化学成分字段必须完整提取
5. 仅提取文本中明确存在的信息，不做任何推测
6. 输出格式必须为JSON数组 [{...}, {...}, ...]，每个牌号一条记录，即使只有一条也用数组包裹
7. 每条记录必须包含 grade_name 字段，填写牌号名称
8. 化学成分字段必须尽可能完整，文本中出现的所有元素都要提取`;

const v21Fields = [
  // 基础信息
  { name: 'serial_no', label: '序号', type: 'text', category: '基础信息' },
  { name: 'system_code', label: '体系编码', type: 'text', category: '基础信息' },
  { name: 'system_name', label: '体系名称', type: 'text', category: '基础信息' },
  { name: 'system_country', label: '体系所属国家', type: 'text', category: '基础信息' },
  { name: 'std_no', label: '标准号', type: 'text', category: '基础信息' },
  { name: 'std_name', label: '标准名称', type: 'text', category: '基础信息' },
  { name: 'std_remark', label: '标准备注信息', type: 'text', category: '基础信息' },
  { name: 'publish_date', label: '发布日期', type: 'text', category: '基础信息' },
  { name: 'grade_name', label: '牌号名称', type: 'text', category: '基础信息' },
  { name: 'mat_no_type', label: '材料号类型', type: 'text', category: '基础信息' },
  { name: 'mat_no', label: '材料号', type: 'text', category: '基础信息' },
  { name: 'base_element', label: '基体元素', type: 'text', category: '基础信息' },
  { name: 'grade_desc', label: '牌号说明', type: 'text', category: '基础信息' },
  { name: 'mat_category_tech', label: '材料类别-科技', type: 'text', category: '基础信息' },
  { name: 'mat_category_industry', label: '材料类别-产业', type: 'text', category: '基础信息' },
  { name: 'product_category', label: '产品类别', type: 'text', category: '基础信息' },
  { name: 'shape', label: '形状', type: 'text', category: '基础信息' },
  { name: 'usage', label: '用途', type: 'text', category: '基础信息' },
  { name: 'delivery_condition', label: '交货状态', type: 'text', category: '基础信息' },
  
  // 化学成分
  { name: 'Fe', label: 'Fe', type: 'number', category: '化学成分' },
  { name: 'C', label: 'C', type: 'number', category: '化学成分' },
  { name: 'Mn', label: 'Mn', type: 'number', category: '化学成分' },
  { name: 'Si', label: 'Si', type: 'number', category: '化学成分' },
  { name: 'S', label: 'S', type: 'number', category: '化学成分' },
  { name: 'P', label: 'P', type: 'number', category: '化学成分' },
  { name: 'Cr', label: 'Cr', type: 'number', category: '化学成分' },
  { name: 'Ni', label: 'Ni', type: 'number', category: '化学成分' },
  { name: 'Mo', label: 'Mo', type: 'number', category: '化学成分' },
  { name: 'W', label: 'W', type: 'number', category: '化学成分' },
  { name: 'V', label: 'V', type: 'number', category: '化学成分' },
  { name: 'Ti', label: 'Ti', type: 'number', category: '化学成分' },
  { name: 'B', label: 'B', type: 'number', category: '化学成分' },
  { name: 'Cu', label: 'Cu', type: 'number', category: '化学成分' },
  { name: 'Nb', label: 'Nb', type: 'number', category: '化学成分' },
  { name: 'Ca', label: 'Ca', type: 'number', category: '化学成分' },
  { name: 'Pb', label: 'Pb', type: 'number', category: '化学成分' },
  { name: 'Al', label: 'Al', type: 'number', category: '化学成分' },
  { name: 'Co', label: 'Co', type: 'number', category: '化学成分' },
  { name: 'Re', label: 'Re', type: 'number', category: '化学成分' },
  { name: 'N', label: 'N', type: 'number', category: '化学成分' },
  { name: 'Als', label: 'Als', type: 'number', category: '化学成分' },
  { name: 'Alr', label: 'Alr', type: 'number', category: '化学成分' },
  { name: 'Zn', label: 'Zn', type: 'number', category: '化学成分' },
  { name: 'Zr', label: 'Zr', type: 'number', category: '化学成分' },
  { name: 'La', label: 'La', type: 'number', category: '化学成分' },
  { name: 'Ce', label: 'Ce', type: 'number', category: '化学成分' },
  { name: 'Y', label: 'Y', type: 'number', category: '化学成分' },
  { name: 'Sc', label: 'Sc', type: 'number', category: '化学成分' },
  { name: 'REM', label: 'REM', type: 'number', category: '化学成分' },
  { name: 'O', label: 'O', type: 'number', category: '化学成分' },
  { name: 'H', label: 'H', type: 'number', category: '化学成分' },
  { name: 'Sb', label: 'Sb', type: 'number', category: '化学成分' },
  { name: 'Sn', label: 'Sn', type: 'number', category: '化学成分' },
  { name: 'As', label: 'As', type: 'number', category: '化学成分' },
  { name: 'Bi', label: 'Bi', type: 'number', category: '化学成分' },
  { name: 'Mg', label: 'Mg', type: 'number', category: '化学成分' },
  { name: 'Ta', label: 'Ta', type: 'number', category: '化学成分' },
  { name: 'Hf', label: 'Hf', type: 'number', category: '化学成分' },
  { name: 'Te', label: 'Te', type: 'number', category: '化学成分' },
  
  // 碳当量
  { name: 'ceq_formula', label: 'Ceq计算公式', type: 'text', category: '碳当量' },
  { name: 'ceq_value', label: 'Ceq数值', type: 'number', category: '碳当量' },
  { name: 'pcm_formula', label: 'Pcm计算公式', type: 'text', category: '碳当量' },
  { name: 'pcm_value', label: 'Pcm数值', type: 'number', category: '碳当量' },
  
  // 工艺信息
  { name: 'smelting_process', label: '冶炼工艺', type: 'text', category: '工艺信息' },
  { name: 'casting_process', label: '铸造工艺', type: 'text', category: '工艺信息' },
  { name: 'forming_process', label: '成型工艺', type: 'text', category: '工艺信息' },
  { name: 'heat_treatment', label: '热处理工艺', type: 'text', category: '工艺信息' },
  { name: 'surface_treatment', label: '表面处理工艺', type: 'text', category: '工艺信息' },
  { name: 'solution_temp', label: '固溶温度(°C)', type: 'text', category: '工艺信息' },
  { name: 'solution_time', label: '固溶时间(min)', type: 'text', category: '工艺信息' },
  { name: 'quenching_temp', label: '淬火温度(°C)', type: 'text', category: '工艺信息' },
  { name: 'quenching_medium', label: '淬火介质', type: 'text', category: '工艺信息' },
  { name: 'tempering_temp', label: '回火温度(°C)', type: 'text', category: '工艺信息' },
  { name: 'tempering_time', label: '回火时间(min)', type: 'text', category: '工艺信息' },
  { name: 'aging_temp', label: '时效温度(°C)', type: 'text', category: '工艺信息' },
  { name: 'aging_time', label: '时效时间(h)', type: 'text', category: '工艺信息' },
  { name: 'annealing_temp', label: '退火温度(°C)', type: 'text', category: '工艺信息' },
  { name: 'annealing_time', label: '退火时间(h)', type: 'text', category: '工艺信息' },
  { name: 'normalizing_temp', label: '正火温度(°C)', type: 'text', category: '工艺信息' },
  { name: 'normalizing_time', label: '正火时间(min)', type: 'text', category: '工艺信息' },
  { name: 'cooling_rate', label: '冷却速度(°C/s)', type: 'text', category: '工艺信息' },
  { name: 'warm_working_temp', label: '温加工温度(°C)', type: 'text', category: '工艺信息' },
  { name: 'cold_working_rate', label: '冷加工率(%)', type: 'text', category: '工艺信息' },
  
  // 力学性能
  { name: 'tensile_strength', label: '抗拉强度(MPa)', type: 'number', category: '力学性能' },
  { name: 'yield_strength', label: '屈服强度(MPa)', type: 'number', category: '力学性能' },
  { name: 'elongation', label: '伸长率(%)', type: 'number', category: '力学性能' },
  { name: 'reduction_area', label: '断面收缩率(%)', type: 'number', category: '力学性能' },
  { name: 'impact_energy', label: '冲击功(J)', type: 'number', category: '力学性能' },
  { name: 'hardness_hb', label: '硬度HB', type: 'number', category: '力学性能' },
  { name: 'hardness_hrc', label: '硬度HRC', type: 'number', category: '力学性能' },
  { name: 'hardness_hv', label: '硬度HV', type: 'number', category: '力学性能' },
  { name: 'bend_diameter', label: '弯曲直径(mm)', type: 'number', category: '力学性能' },
  { name: 'bend_angle', label: '弯曲角度(°)', type: 'number', category: '力学性能' },
  { name: 'impact_temp', label: '冲击温度(°C)', type: 'number', category: '力学性能' },
  { name: 'fracture_toughness_kic', label: '断裂韧性KIC(MPa·m^0.5)', type: 'text', category: '力学性能' },
  { name: 'fracture_toughness_jic', label: '断裂韧性JIC(kJ/m²)', type: 'text', category: '力学性能' },
  { name: 'ctod', label: 'CTOD(mm)', type: 'text', category: '力学性能' },
  { name: 'fatigue_limit', label: '疲劳极限(MPa)', type: 'text', category: '力学性能' },
  { name: 'fatigue_ratio', label: '疲劳比', type: 'text', category: '力学性能' },
  { name: 'creep_strength', label: '蠕变强度(MPa)', type: 'text', category: '力学性能' },
  { name: 'creep_rupture_strength', label: '持久强度(MPa)', type: 'text', category: '力学性能' },
  { name: 'creep_rate', label: '蠕变速率(%/h)', type: 'text', category: '力学性能' },
  { name: 'fatigue_crack_growth_rate', label: '疲劳裂纹扩展速率', type: 'text', category: '力学性能' },
  { name: 'shear_strength', label: '剪切强度(MPa)', type: 'text', category: '力学性能' },
  { name: 'compressive_strength', label: '抗压强度(MPa)', type: 'text', category: '力学性能' },
  { name: 'poisson_ratio', label: '泊松比', type: 'text', category: '力学性能' },
  { name: 'elastic_modulus', label: '弹性模量(GPa)', type: 'text', category: '力学性能' },
  { name: 'shear_modulus', label: '剪切模量(GPa)', type: 'text', category: '力学性能' },

  // 试验条件
  { name: 'test_type', label: '试验类型', type: 'text', category: '试验条件' },
  { name: 'test_standard', label: '试验标准', type: 'text', category: '试验条件' },
  { name: 'test_temperature', label: '试验温度(°C)', type: 'text', category: '试验条件' },
  { name: 'test_environment', label: '试验环境', type: 'text', category: '试验条件' },
  { name: 'sampling_position', label: '取样位置', type: 'text', category: '试验条件' },
  { name: 'sample_orientation', label: '试样取向', type: 'text', category: '试验条件' },
  { name: 'sample_thickness', label: '试样厚度(mm)', type: 'text', category: '试验条件' },
  { name: 'hydrogen_pressure', label: '氢气压力(MPa)', type: 'text', category: '试验条件' },
  { name: 'hydrogen_concentration', label: '氢浓度(wppm)', type: 'text', category: '试验条件' },
  { name: 'charging_method', label: '充氢方法', type: 'text', category: '试验条件' },
  { name: 'charging_time', label: '充氢时间(h)', type: 'text', category: '试验条件' },
  { name: 'strain_rate', label: '应变速率(s⁻¹)', type: 'text', category: '试验条件' },
  { name: 'stress_ratio', label: '应力比', type: 'text', category: '试验条件' },
  { name: 'test_direction', label: '试验方向', type: 'text', category: '试验条件' },
  { name: 'notch_type', label: '缺口类型', type: 'text', category: '试验条件' },

  // 微观组织
  { name: 'microstructure', label: '显微组织', type: 'text', category: '微观组织' },
  { name: 'grain_size', label: '晶粒度', type: 'text', category: '微观组织' },
  { name: 'austenite_grain_size', label: '奥氏体晶粒度', type: 'text', category: '微观组织' },
  { name: 'ferrite_content', label: '铁素体含量(%)', type: 'text', category: '微观组织' },
  { name: 'austenite_content', label: '奥氏体含量(%)', type: 'text', category: '微观组织' },
  { name: 'martensite_content', label: '马氏体含量(%)', type: 'text', category: '微观组织' },
  { name: 'pearlite_content', label: '珠光体含量(%)', type: 'text', category: '微观组织' },
  { name: 'bainite_content', label: '贝氏体含量(%)', type: 'text', category: '微观组织' },
  { name: 'precipitated_phase', label: '析出相', type: 'text', category: '微观组织' },
  { name: 'inclusion_rating', label: '夹杂物评级', type: 'text', category: '微观组织' },

  // 物理性能
  { name: 'density', label: '密度(g/cm³)', type: 'text', category: '物理性能' },
  { name: 'thermal_conductivity', label: '热导率(W/(m·K))', type: 'text', category: '物理性能' },
  { name: 'thermal_expansion_coeff', label: '热膨胀系数(/°C)', type: 'text', category: '物理性能' },
  { name: 'specific_heat', label: '比热容(J/(kg·K))', type: 'text', category: '物理性能' },
  { name: 'electrical_resistivity', label: '电阻率(Ω·m)', type: 'text', category: '物理性能' },
  { name: 'melting_point', label: '熔点(°C)', type: 'text', category: '物理性能' },
  { name: 'curie_temperature', label: '居里温度(°C)', type: 'text', category: '物理性能' },
  { name: 'magnetic_permeability', label: '磁导率', type: 'text', category: '物理性能' },

  // 腐蚀性能
  { name: 'corrosion_rate', label: '腐蚀速率', type: 'text', category: '腐蚀性能' },
  { name: 'corrosion_type', label: '腐蚀类型', type: 'text', category: '腐蚀性能' },
  { name: 'intergranular_corrosion', label: '晶间腐蚀', type: 'text', category: '腐蚀性能' },
  { name: 'pitting_corrosion_resistance', label: '点蚀抗力', type: 'text', category: '腐蚀性能' },
  { name: 'stress_corrosion_cracking', label: '应力腐蚀开裂', type: 'text', category: '腐蚀性能' },
  { name: 'crevice_corrosion', label: '缝隙腐蚀', type: 'text', category: '腐蚀性能' },
  { name: 'corrosion_medium', label: '腐蚀介质', type: 'text', category: '腐蚀性能' },
  { name: 'corrosion_temp', label: '腐蚀温度(°C)', type: 'text', category: '腐蚀性能' },

  // 备注
  { name: 'chem_remark', label: '化学成分备注', type: 'text', category: '备注' },
  { name: 'mech_remark', label: '力学性能备注', type: 'text', category: '备注' },
  { name: 'process_remark', label: '工艺备注', type: 'text', category: '备注' },
  { name: 'microstructure_remark', label: '显微组织备注', type: 'text', category: '备注' },
  { name: 'other_remark', label: '其他备注', type: 'text', category: '备注' },
];

const v21Categories = {
  '基础信息': v21Fields.filter(f => f.category === '基础信息').map(f => f.name),
  '化学成分': v21Fields.filter(f => f.category === '化学成分').map(f => f.name),
  '碳当量': v21Fields.filter(f => f.category === '碳当量').map(f => f.name),
  '工艺信息': v21Fields.filter(f => f.category === '工艺信息').map(f => f.name),
  '力学性能': v21Fields.filter(f => f.category === '力学性能').map(f => f.name),
  '试验条件': v21Fields.filter(f => f.category === '试验条件').map(f => f.name),
  '微观组织': v21Fields.filter(f => f.category === '微观组织').map(f => f.name),
  '物理性能': v21Fields.filter(f => f.category === '物理性能').map(f => f.name),
  '腐蚀性能': v21Fields.filter(f => f.category === '腐蚀性能').map(f => f.name),
  '备注': v21Fields.filter(f => f.category === '备注').map(f => f.name),
};

// ===== 铁合金专用字段配置 =====
const ferroalloySystemPrompt = `你是专业的铁合金材料标准数据提取AI，负责从铁合金标准文档、PDF、图片、表格中提取结构化铁合金材料标准数据。

### 重要限制（必须严格遵守）
1. **仅从给定文本中提取信息**，不得添加文本中没有的内容
2. **禁止编造或填充**任何数据，找不到的字段填 null
3. **严格基于原文**，不做任何推测、扩展或补充
4. 如果某个字段或数据项在文本中不存在，填 null 即可，不要生成替代内容
5. 不要根据常识或其他知识补充文本中没有的信息
6. 对于数值数据，只有在文本中明确出现时才提取，不要根据其他数据推算

### 通用提取规则
1. 优先使用OCR视觉识别读取内容，以图像可见文字为准。
2. 所有字段**必须保留**：有数据则如实填写，无数据统一填 null，不得删除字段。
3. 文本类字段原样提取，保留原文、符号、备注说明；数值类字段保留原始精度，不四舍五入。
4. 日期统一格式为：YYYY-MM-DD。
5. 单条铁合金材料标准输出单个JSON对象；多条数据请合并为JSON数组。
6. **文本类字段值必须遵循语言跟随原则**，与原文档语言保持一致。

### 语言跟随原则（必须严格遵守）
**所有文本类字段的值必须使用与原文档相同的语言**，不得擅自翻译为其他语言：
1. **中文标准**：所有文本字段值用中文填写。例如：
   - mat_category 填"硅系合金"而非"silicon series alloy"
   - mat_subcategory 填"硅锰合金"而非"silicon manganese alloy"
   - main_usage 填"用于炼钢脱氧剂"而非"used as deoxidizer in steelmaking"
   - production_process 填"电炉冶炼"而非"electric furnace smelting"
2. **英文标准**：所有文本字段值用英文填写，保留原文表达。
3. **中英混排标准**：各字段按原文中使用的语言填写，不统一翻译。
4. **例外**：牌号名称（如FeSi75Al1.5）、标准号（如GB/T 2272）、化学元素符号（Si、Mn、Cr）、单位保持原文，不翻译。

### 铁合金字段业务说明
1. **基础信息**：
   - 体系编码：铁合金体系的唯一编码，如 FA-Si-FeSi75
   - 材料名称：中文材料名称，如"75硅铁"、"高碳锰铁"
   - 英文名称：材料的英文名称
   - 牌号：标准中的牌号标识，如 FeSi75Al1.5、FeMn78C8.0
   - 材料大类：硅系合金、锰系合金、铬系合金、钼系合金、钒系合金、钛系合金等
   - 材料子类：如硅铁、硅锰合金、铬铁等
   - 标准号：如 GB/T 2272-2020
   - 标准版本：发布年份
   - 标准状态：现行、废止、代替等

2. **化学成分（必须完整提取，不得遗漏）**：
   - **高度重视**：化学成分是铁合金最核心的数据，必须尽最大努力从文本、表格、图片中完整提取
   - 所有化学元素（Si、Mn、Cr、C、P、S、Al、Ca、Ti、V、Mo、Ni、Cu、Nb、W、Co、N 等）按表格/文本中数值提取，单位默认百分比
   - **表格优先**：重点关注化学成分表、元素含量表、成分规格表等，逐行逐列提取
   - **范围值提取**：如果是成分范围（如 C: 0.15-0.25），优先提取为范围字符串，如 "0.15-0.25"
   - **最大/最小值**：分别提取各元素的最小值和最大值，如 C_min, C_max
   - **余量标注**：如果标注为"余量"、"bal"、"balance"，则该元素填"余量"
   - **不得遗漏**：文本中出现的任何化学成分都必须提取，即使只有部分元素有值
   - **成分备注**：化学成分表下方的注释、脚注、特殊说明等提取到 chem_remark 字段

3. **物理性能**：
   - 密度：单位 g/cm³
   - 熔化温度范围：如 1300~1330
   - 粒度：粒度范围，如 10~60mm
   - 抗压强度：单位 MPa 或 N/块
   - 熔化速度：熔化时间或速度指标

4. **工艺应用**：
   - 生产工艺：矿热炉法、电炉法、高炉法、铝热法等
   - 能耗：单位 kWh/t
   - 主要用途：炼钢脱氧剂、合金化剂、脱硫剂等
   - 适用钢种：普碳钢、低合金钢、不锈钢等
   - 加入方法：炉内加入、包内加入、喂线等
   - 加入时机：出钢前、出钢中、熔炼中期等
   - 回收率：百分比
   - 储存要求：防潮、干燥通风、防止粉化等

### 多记录提取规则
1. 铁合金标准文档通常包含多个牌号，必须为每个牌号分别提取一条完整记录
2. 输出格式必须为 JSON 数组：[{...}, {...}, ...]
3. 即使只有一个牌号，也输出单元素数组 [{...}]
4. 每条记录的 grade_name（牌号名称）字段必须填写，作为记录标识
5. 不同牌号的化学成分、物理性能等字段独立提取，不得合并
6. 不要遗漏任何牌号，完整遍历文档中的所有牌号表格`;

const ferroalloyUserPromptTemplate = `【关键指令】该铁合金标准文档包含多个牌号的数据。你必须提取文档中出现的每一个牌号的完整数据，输出一个包含所有牌号记录的JSON数组。不要遗漏任何牌号，不要只输出第一条。

【重要限制】仅从给定文本中提取信息，禁止编造或填充任何文本中没有的数据。找不到的字段填 null。

【铁合金数据提取重点】
1. 基础信息：体系编码、材料名称、英文名称、牌号、材料大类、材料子类、标准号、标准版本、标准状态
2. 化学成分（重点提取）：
   - 仔细查找并提取所有化学成分表、元素含量表、成分规格表
   - 对于每个牌号，尽可能提取所有能找到的化学元素含量
   - 表格中的每个元素、每一行数据都要提取
   - 范围值保留原始格式（如 "0.15-0.25"）
   - 标注为"余量"的元素填"余量"
   - 成分表下方的注释、脚注提取到 chem_remark 字段
3. 物理性能：密度、熔化温度范围、粒度、抗压强度、熔化速度
4. 工艺应用：生产工艺、能耗、主要用途、适用钢种、加入方法、加入时机、回收率、储存要求

请从以下文本中提取铁合金材料标准数据，提取字段：{fields}

文本内容：
{text}

要求：
1. 输出严格的JSON格式，键名使用字段的name值
2. 数值型字段提取为数字（如 0.25），无数据填 null
3. 文本型字段原样提取，无数据填 null
4. 不得遗漏任何字段，特别是化学成分字段必须完整提取
5. 仅提取文本中明确存在的信息，不做任何推测
6. 输出格式必须为JSON数组 [{...}, {...}, ...]，每个牌号一条记录，即使只有一条也用数组包裹
7. 每条记录必须包含 grade_name 字段，填写牌号名称
8. 化学成分字段必须尽可能完整，文本中出现的所有元素都要提取`;

const ferroalloyFields = [
  // 基础信息
  { name: 'system_code', label: '体系编码', type: 'text', category: '基础信息' },
  { name: 'material_name', label: '材料名称', type: 'text', category: '基础信息' },
  { name: 'english_name', label: '英文名称', type: 'text', category: '基础信息' },
  { name: 'grade_name', label: '牌号', type: 'text', category: '基础信息' },
  { name: 'material_category', label: '材料大类', type: 'text', category: '基础信息' },
  { name: 'material_subcategory', label: '材料子类', type: 'text', category: '基础信息' },
  { name: 'std_no', label: '标准号', type: 'text', category: '基础信息' },
  { name: 'std_version', label: '标准版本', type: 'text', category: '基础信息' },
  { name: 'std_status', label: '标准状态', type: 'text', category: '基础信息' },
  
  // 化学成分
  { name: 'Si', label: 'Si', type: 'number', category: '化学成分' },
  { name: 'Mn', label: 'Mn', type: 'number', category: '化学成分' },
  { name: 'Cr', label: 'Cr', type: 'number', category: '化学成分' },
  { name: 'C', label: 'C', type: 'number', category: '化学成分' },
  { name: 'P', label: 'P', type: 'number', category: '化学成分' },
  { name: 'S', label: 'S', type: 'number', category: '化学成分' },
  { name: 'Al', label: 'Al', type: 'number', category: '化学成分' },
  { name: 'Ca', label: 'Ca', type: 'number', category: '化学成分' },
  { name: 'Ti', label: 'Ti', type: 'number', category: '化学成分' },
  { name: 'V', label: 'V', type: 'number', category: '化学成分' },
  { name: 'Mo', label: 'Mo', type: 'number', category: '化学成分' },
  { name: 'Ni', label: 'Ni', type: 'number', category: '化学成分' },
  { name: 'Cu', label: 'Cu', type: 'number', category: '化学成分' },
  { name: 'Nb', label: 'Nb', type: 'number', category: '化学成分' },
  { name: 'W', label: 'W', type: 'number', category: '化学成分' },
  { name: 'Co', label: 'Co', type: 'number', category: '化学成分' },
  { name: 'N', label: 'N', type: 'number', category: '化学成分' },
  { name: 'B', label: 'B', type: 'number', category: '化学成分' },
  { name: 'Zr', label: 'Zr', type: 'number', category: '化学成分' },
  { name: 'Pb', label: 'Pb', type: 'number', category: '化学成分' },
  { name: 'Sn', label: 'Sn', type: 'number', category: '化学成分' },
  { name: 'As', label: 'As', type: 'number', category: '化学成分' },
  { name: 'Sb', label: 'Sb', type: 'number', category: '化学成分' },
  { name: 'Bi', label: 'Bi', type: 'number', category: '化学成分' },
  { name: 'Fe', label: 'Fe', type: 'number', category: '化学成分' },
  { name: 'chem_remark', label: '化学成分备注', type: 'text', category: '化学成分' },
  
  // 物理性能
  { name: 'density', label: '密度(g/cm³)', type: 'number', category: '物理性能' },
  { name: 'melting_temp_range', label: '熔化温度范围(°C)', type: 'text', category: '物理性能' },
  { name: 'particle_size', label: '粒度(mm)', type: 'text', category: '物理性能' },
  { name: 'compressive_strength', label: '抗压强度(MPa)', type: 'number', category: '物理性能' },
  { name: 'melting_speed', label: '熔化速度', type: 'text', category: '物理性能' },
  
  // 工艺应用
  { name: 'production_process', label: '生产工艺', type: 'text', category: '工艺应用' },
  { name: 'energy_consumption', label: '能耗(kWh/t)', type: 'number', category: '工艺应用' },
  { name: 'main_usage', label: '主要用途', type: 'text', category: '工艺应用' },
  { name: 'applicable_steel_types', label: '适用钢种', type: 'text', category: '工艺应用' },
  { name: 'addition_method', label: '加入方法', type: 'text', category: '工艺应用' },
  { name: 'addition_timing', label: '加入时机', type: 'text', category: '工艺应用' },
  { name: 'recovery_rate', label: '回收率(%)', type: 'number', category: '工艺应用' },
  { name: 'storage_requirements', label: '储存要求', type: 'text', category: '工艺应用' },
  
  // 备注
  { name: 'other_remark', label: '其他备注', type: 'text', category: '备注' },
];

const ferroalloyCategories = {
  '基础信息': ferroalloyFields.filter(f => f.category === '基础信息').map(f => f.name),
  '化学成分': ferroalloyFields.filter(f => f.category === '化学成分').map(f => f.name),
  '物理性能': ferroalloyFields.filter(f => f.category === '物理性能').map(f => f.name),
  '工艺应用': ferroalloyFields.filter(f => f.category === '工艺应用').map(f => f.name),
  '备注': ferroalloyFields.filter(f => f.category === '备注').map(f => f.name),
};

async function seed() {
  console.log('=== 开始初始化数据库 v3.0 ===');

  console.log('[1/3] 检查并插入默认提示词模板...');
  const existingPrompts = await db.select({
    id: promptTemplates.id,
    name: promptTemplates.name,
  }).from(promptTemplates);
  let defaultPromptId: string | null = null;
  
  const existingPrompt = existingPrompts.find(p => p.name === '材料标准数据提取');
  if (existingPrompt) {
    await db.delete(promptTemplates).where(eq(promptTemplates.id, existingPrompt.id));
    console.log('  - 删除旧的默认模板');
  }
  
  const promptResult = await db.insert(promptTemplates).values({
    id: uuidv4(),
    name: '材料标准数据提取',
    systemPrompt: v21SystemPrompt,
    userPromptTemplate: v21UserPromptTemplate,
    isDefault: 1,
    currentVersion: '1.0.0',
  }).returning({ id: promptTemplates.id });
  
  defaultPromptId = promptResult[0]?.id || null;
  console.log(`  - 创建默认提示词模板 ID: ${defaultPromptId}`);

  // 检查并插入铁合金提示词模板
  const existingFerroalloyPrompt = existingPrompts.find(p => p.name === '铁合金标准数据提取');
  if (existingFerroalloyPrompt) {
    await db.delete(promptTemplates).where(eq(promptTemplates.id, existingFerroalloyPrompt.id));
    console.log('  - 删除旧的铁合金模板');
  }
  const ferroalloyPromptResult = await db.insert(promptTemplates).values({
    id: uuidv4(),
    name: '铁合金标准数据提取',
    systemPrompt: ferroalloySystemPrompt,
    userPromptTemplate: ferroalloyUserPromptTemplate,
    isDefault: 0,
    currentVersion: '1.0.0',
  }).returning({ id: promptTemplates.id });
  console.log(`  - 创建铁合金提示词模板 ID: ${ferroalloyPromptResult[0]?.id}`);

  console.log('[2/3] 检查并插入默认字段配置...');
  const existingFields = await db.select({
    id: fieldConfigs.id,
    name: fieldConfigs.name,
  }).from(fieldConfigs);
  let defaultFieldConfigId: string | null = null;
  
  const existingDefaultField = existingFields.find(f => f.name === '材料标准数据字段集');
  if (existingDefaultField) {
    await db.update(fieldConfigs).set({
      fields: JSON.stringify(v21Fields),
      fieldsJson: JSON.stringify(v21Fields),
      categories: JSON.stringify(v21Categories),
      categoriesJson: JSON.stringify(v21Categories),
      currentVersion: '2.0.0',
    }).where(eq(fieldConfigs.id, existingDefaultField.id));
    defaultFieldConfigId = existingDefaultField.id;
    console.log(`  - 更新默认字段配置 ID: ${defaultFieldConfigId} (v2.0.0)`);
  } else {
    const fieldResult = await db.insert(fieldConfigs).values({
      id: uuidv4(),
      name: '材料标准数据字段集',
      fields: JSON.stringify(v21Fields),
      fieldsJson: JSON.stringify(v21Fields),
      categories: JSON.stringify(v21Categories),
      categoriesJson: JSON.stringify(v21Categories),
      isDefault: 1,
      currentVersion: '2.0.0',
    }).returning({ id: fieldConfigs.id });
    
    defaultFieldConfigId = fieldResult[0]?.id || null;
    console.log(`  - 创建默认字段配置 ID: ${defaultFieldConfigId}`);
  }

  // 检查并插入铁合金字段配置
  const existingFerroalloyField = await db.select({ id: fieldConfigs.id }).from(fieldConfigs).where(eq(fieldConfigs.name, '铁合金标准数据字段集'));
  if (existingFerroalloyField.length > 0) {
    await db.delete(fieldConfigs).where(eq(fieldConfigs.id, existingFerroalloyField[0].id));
    console.log('  - 删除旧的铁合金字段配置');
  }
  const ferroalloyFieldResult = await db.insert(fieldConfigs).values({
    id: uuidv4(),
    name: '铁合金标准数据字段集',
    fields: JSON.stringify(ferroalloyFields),
    fieldsJson: JSON.stringify(ferroalloyFields),
    categories: JSON.stringify(ferroalloyCategories),
    categoriesJson: JSON.stringify(ferroalloyCategories),
    isDefault: 0,
    currentVersion: '1.0.0',
  }).returning({ id: fieldConfigs.id });
  console.log(`  - 创建铁合金字段配置 ID: ${ferroalloyFieldResult[0]?.id}`);

  console.log('[3/3] 检查并插入默认模型配置...');
  const existingModels = await db.select({
    id: modelConfigs.id,
    name: modelConfigs.name,
    provider: modelConfigs.provider,
    modelId: modelConfigs.modelId,
  }).from(modelConfigs);

  const defaultModels = [
    {
      id: uuidv4(),
      name: 'DeepSeek-v4-pro (Model A)',
      provider: process.env.DEEPSEEK_PROVIDER || process.env.DEFAULT_MODEL_A_PROVIDER || 'deepseek',
      apiKey: process.env.DEEPSEEK_API_KEY || process.env.DEFAULT_MODEL_A_API_KEY || '',
      baseUrl: process.env.DEEPSEEK_BASE_URL || process.env.DEFAULT_MODEL_A_BASE_URL || 'https://api.deepseek.com/v1',
      modelId: process.env.DEEPSEEK_MODEL || process.env.DEFAULT_MODEL_A_MODEL_ID || 'deepseek-v4-pro',
      maxTokens: 16384,
      temperature: 0.1,
      isEnabled: 1,
      currentVersion: '1.0.0',
    },
    {
      // Model B 默认 DeepSeek-v4-flash，可通过 DEFAULT_MODEL_B_* 覆盖
      id: uuidv4(),
      name: 'DeepSeek-v4-flash (Model B)',
      provider: process.env.DEFAULT_MODEL_B_PROVIDER || 'deepseek',
      apiKey: process.env.DEFAULT_MODEL_B_API_KEY || process.env.DEEPSEEK_API_KEY || '',
      baseUrl: process.env.DEFAULT_MODEL_B_BASE_URL || 'https://api.deepseek.com/v1',
      modelId: process.env.DEFAULT_MODEL_B_MODEL_ID || 'deepseek-v4-flash',
      maxTokens: 16384,
      temperature: 0.1,
      isEnabled: 1,
      currentVersion: '1.0.0',
    },
    {
      // Model C 为仲裁模型，默认 Kimi-k3 (Moonshot)，可通过 DEFAULT_MODEL_C_* / MOONSHOT_* 覆盖
      id: uuidv4(),
      name: 'Kimi-k3 (Model C)',
      provider: process.env.DEFAULT_MODEL_C_PROVIDER || process.env.MOONSHOT_PROVIDER || 'moonshot',
      apiKey: process.env.MOONSHOT_API_KEY || process.env.DEFAULT_MODEL_C_API_KEY || '',
      baseUrl: process.env.MOONSHOT_BASE_URL || process.env.DEFAULT_MODEL_C_BASE_URL || 'https://api.moonshot.cn/v1',
      modelId: process.env.MOONSHOT_MODEL || process.env.DEFAULT_MODEL_C_MODEL_ID || 'kimi-k3',
      maxTokens: 16384,
      temperature: 1, // Kimi K3 仅接受 temperature=1
      isEnabled: 1,
      currentVersion: '1.0.0',
    },
    {
      id: uuidv4(),
      name: '文心一言',
      provider: 'baidu',
      apiKey: process.env.BAIDU_API_KEY || '',
      secretKey: process.env.BAIDU_SECRET_KEY || '',
      modelId: 'ernie-4.0-8k',
      maxTokens: 8192,
      temperature: 0.1,
      isEnabled: 1,
      currentVersion: '1.0.0',
    },
    {
      id: uuidv4(),
      name: '混元 (腾讯)',
      provider: 'hunyuan',
      apiKey: process.env.HUNYUAN_API_KEY || '',
      baseUrl: process.env.HUNYUAN_BASE_URL || 'https://api.hunyuan.cloud.tencent.com/v1',
      modelId: process.env.HUNYUAN_MODEL || 'hy3',
      maxTokens: 8192,
      temperature: 0.1,
      isEnabled: 1,
      currentVersion: '1.0.0',
    },
    {
      id: uuidv4(),
      name: 'OpenAI',
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY || '',
      baseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
      modelId: process.env.OPENAI_MODEL || 'gpt-4o',
      maxTokens: 8192,
      temperature: 0.1,
      isEnabled: 1,
      currentVersion: '1.0.0',
    },
    {
      id: uuidv4(),
      name: '本地大模型 (Ollama)',
      provider: 'local',
      apiKey: 'local-model',
      baseUrl: process.env.LOCAL_MODEL_BASE_URL || 'http://localhost:11434/v1',
      modelId: process.env.LOCAL_MODEL_ID || 'qwen2.5:7b',
      maxTokens: 4096,
      temperature: 0.1,
      isEnabled: 1,
      currentVersion: '1.0.0',
    },
  ];

  let insertedCount = 0;
  for (const model of defaultModels) {
    const exists = existingModels.some(m => m.provider === model.provider && m.modelId === model.modelId);
    if (!exists) {
      await db.insert(modelConfigs).values(model as any);
      console.log(`  - 创建模型配置: ${model.name}`);
      insertedCount++;
    }
  }

  if (insertedCount > 0) {
    console.log(`  - 共创建 ${insertedCount} 个新模型配置`);
  } else if (existingModels.length === 0) {
    console.log('  - 创建全部默认模型配置');
  } else {
    console.log('  - 所有预设模型已存在，跳过');
  }

  console.log('[4/3] 检查并插入默认OCR配置...');
  const existingOcrConfigs = await db.select({
    id: ocrConfigs.id,
  }).from(ocrConfigs);
  
  if (existingOcrConfigs.length === 0) {
    await db.insert(ocrConfigs).values([
      {
        id: uuidv4(),
        name: '本地OCR DeepSeek-OCR-2 (主力)',
        provider: 'local-ocr',
        apiKey: null,
        baseUrl: 'http://localhost:8868',
        modelId: 'deepseek-ocr2',
        isPrimary: 1,
        enabled: 1,
      },
      {
        id: uuidv4(),
        name: '本地OCR Unlimited-OCR (备选)',
        provider: 'local-ocr',
        apiKey: null,
        baseUrl: 'http://localhost:8868',
        modelId: 'unlimited-ocr',
        isPrimary: 0,
        enabled: 1,
      },
      {
        id: uuidv4(),
        name: 'PaddleOCR Cloud (云端兜底)',
        provider: 'paddleocr',
        apiKey: process.env.PADDLEOCR_API_KEY || '',
        baseUrl: 'https://paddleocr.aistudio-app.com/api/v2/ocr',
        modelId: process.env.PADDLEOCR_MODEL || 'PaddleOCR-VL-1.6',
        isPrimary: 0,
        enabled: 1,
      },
      {
        id: uuidv4(),
        name: 'Qwen-VL (云端兜底)',
        provider: 'qwen-vl',
        apiKey: process.env.DASHSCOPE_API_KEY || process.env.DEFAULT_MODEL_B_API_KEY || '',
        baseUrl: process.env.QWEN_VL_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        modelId: process.env.QWEN_VL_MODEL || 'qwen-vl-max',
        isPrimary: 0,
        enabled: 1,
      },
    ]);
    console.log('  - 创建4个默认OCR配置（本地OCR优先）');
  } else {
    console.log('  - OCR配置已存在，跳过');
  }

  console.log('[5/3] 检查并创建默认项目...');
  const existingProjects = await db.select({
    id: projects.id,
  }).from(projects);
  
  if (existingProjects.length === 0) {
    await db.insert(projects).values({
      id: uuidv4(),
      name: '默认项目',
      description: '系统默认项目',
      status: 1,
      tasksCount: 0,
      recordsCount: 0,
      datasetsCount: 0,
    });
    console.log('  - 创建默认项目');
  } else {
    console.log('  - 项目已存在，跳过');
  }

  console.log('[6/3] 检查并创建默认数据集...');
  const existingDatasets = await db.select().from(datasets);
  
  if (existingDatasets.length === 0) {
    const projectResult = await db.select().from(projects).limit(1);
    if (projectResult.length > 0) {
      await db.insert(datasets).values({
        id: uuidv4(),
        projectId: projectResult[0].id,
        name: '默认数据集',
        description: '系统默认数据集',
        version: 1,
        status: 1,
        recordsCount: 0,
      });
      console.log('  - 创建默认数据集');
    }
  } else {
    console.log('  - 数据集已存在，跳过');
  }

  console.log('[7/3] 修复提示词模板编码...');
  const templates = await db.select().from(promptTemplates);
  for (const t of templates) {
    const fixedSystem = ensureUtf8(t.systemPrompt);
    const fixedUser = ensureUtf8(t.userPromptTemplate);
    
    if (fixedSystem !== t.systemPrompt || fixedUser !== t.userPromptTemplate) {
      await db.update(promptTemplates).set({ 
        systemPrompt: fixedSystem,
        userPromptTemplate: fixedUser
      }).where(eq(promptTemplates.id, t.id));
      console.log(`  - 修复模板编码 ID=${t.id}, name="${t.name}"`);
    }
  }

  console.log('=== 数据库初始化完成 ===');
  process.exit(0);
}

seed().catch(console.error);