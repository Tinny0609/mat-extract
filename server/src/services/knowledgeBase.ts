// server/src/services/knowledgeBase.ts
// MatExtract 材料标准知识库服务
// 用于管理标准牌号基准、字段规范、幻觉模式等知识

import { db } from '../db';
import { knowledgeEntries, knowledgeGraphNodes } from '../db/schema';
import { eq, and } from 'drizzle-orm';
import { logger } from '../utils/logger';

// ============ 类型定义 ============

export interface StandardGrade {
  grade: string;
  category: string;
  note?: string;
}

export interface StandardInfo {
  stdNo: string;
  stdName: string;
  validGrades: StandardGrade[];
  hallucinatedGrades: Array<{ grade: string; source: string; reason: string }>;
  standardFields: string[];
}

export interface HallucinationPattern {
  pattern: string;
  manifestation: string;
  rootCause: string;
  fixDirection: string;
}

export interface FieldAlias {
  alias: string;
  canonical: string;
}

// ============ 内置知识库数据 ============

// GB/T 699-2015 优质碳素结构钢
const GB699_GRADES: StandardGrade[] = [
  { grade: '08', category: '优质碳素结构钢' },
  { grade: '08Al', category: '优质碳素结构钢', note: '脱氧方式标记' },
  { grade: '10', category: '优质碳素结构钢' },
  { grade: '15', category: '优质碳素结构钢' },
  { grade: '20', category: '优质碳素结构钢' },
  { grade: '25', category: '优质碳素结构钢' },
  { grade: '30', category: '优质碳素结构钢' },
  { grade: '35', category: '优质碳素结构钢' },
  { grade: '40', category: '优质碳素结构钢' },
  { grade: '45', category: '优质碳素结构钢' },
  { grade: '50', category: '优质碳素结构钢' },
  { grade: '55', category: '优质碳素结构钢' },
  { grade: '60', category: '优质碳素结构钢' },
  { grade: '65', category: '优质碳素结构钢' },
  { grade: '70', category: '优质碳素结构钢' },
  { grade: '75', category: '优质碳素结构钢' },
  { grade: '80', category: '优质碳素结构钢' },
  { grade: '85', category: '优质碳素结构钢' },
  { grade: '15Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '20Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '25Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '30Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '35Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '40Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '45Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '50Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '60Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '65Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '70Mn', category: '优质碳素结构钢', note: '锰钢' },
];

const GB699_HALLUCINATED: Array<{ grade: string; source: string; reason: string }> = [
  { grade: '08F', source: 'batch1/batch2 DeepSeek', reason: '旧版GB/T 699中存在的沸腾钢牌号，2015版已取消' },
  { grade: '10F', source: 'batch1/batch2 DeepSeek', reason: '旧版GB/T 699中存在的沸腾钢牌号，2015版已取消' },
  { grade: '15F', source: 'batch1/batch2 DeepSeek', reason: '旧版GB/T 699中存在的沸腾钢牌号，2015版已取消' },
];

// GB/T 711-2017 优质碳素结构钢热轧钢板和钢带
const GB711_GRADES: StandardGrade[] = [
  { grade: '08', category: '优质碳素结构钢' },
  { grade: '08Al', category: '优质碳素结构钢', note: '注a：铝脱氧' },
  { grade: '10', category: '优质碳素结构钢' },
  { grade: '15', category: '优质碳素结构钢' },
  { grade: '20', category: '优质碳素结构钢' },
  { grade: '25', category: '优质碳素结构钢' },
  { grade: '30', category: '优质碳素结构钢' },
  { grade: '35', category: '优质碳素结构钢' },
  { grade: '40', category: '优质碳素结构钢' },
  { grade: '45', category: '优质碳素结构钢' },
  { grade: '50', category: '优质碳素结构钢' },
  { grade: '55', category: '优质碳素结构钢' },
  { grade: '60', category: '优质碳素结构钢' },
  { grade: '65', category: '优质碳素结构钢' },
  { grade: '70', category: '优质碳素结构钢' },
  { grade: '20Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '25Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '30Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '35Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '40Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '45Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '50Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '55Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '60Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '65Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '70Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '75Mn', category: '优质碳素结构钢', note: '2017版新增' },
];

const GB711_HALLUCINATED: Array<{ grade: string; source: string; reason: string }> = [
  { grade: '08F', source: 'batch1/batch2', reason: '旧版GB/T 710-2008沸腾钢牌号' },
  { grade: '10F', source: 'batch1/batch2', reason: '旧版GB/T 710-2008沸腾钢牌号' },
  { grade: '15F', source: 'batch1/batch2', reason: '旧版GB/T 710-2008沸腾钢牌号' },
  { grade: '08Al^a', source: '比对合并', reason: '上标注记"^a"被误入牌号名，应为"08Al"' },
];

// GB/T 712-2022 船舶及海洋工程用结构钢
const GB712_GRADES: StandardGrade[] = [
  // 一般强度级
  { grade: 'A', category: '一般强度级' },
  { grade: 'B', category: '一般强度级' },
  { grade: 'D', category: '一般强度级' },
  { grade: 'E', category: '一般强度级' },
  // 高强度级
  { grade: 'AH32', category: '高强度级' },
  { grade: 'AH36', category: '高强度级' },
  { grade: 'AH40', category: '高强度级' },
  { grade: 'DH32', category: '高强度级' },
  { grade: 'DH36', category: '高强度级' },
  { grade: 'DH40', category: '高强度级' },
  { grade: 'EH32', category: '高强度级' },
  { grade: 'EH36', category: '高强度级' },
  { grade: 'EH40', category: '高强度级' },
  { grade: 'FH32', category: '高强度级' },
  { grade: 'FH36', category: '高强度级' },
  { grade: 'FH40', category: '高强度级' },
  // 超高强度级
  { grade: 'AH420', category: '超高强度级' },
  { grade: 'AH460', category: '超高强度级' },
  { grade: 'AH500', category: '超高强度级' },
  { grade: 'AH550', category: '超高强度级' },
  { grade: 'AH620', category: '超高强度级' },
  { grade: 'AH690', category: '超高强度级' },
  { grade: 'AH790', category: '超高强度级' },
  { grade: 'AH890', category: '超高强度级' },
  { grade: 'AH960', category: '超高强度级' },
  { grade: 'DH420', category: '超高强度级' },
  { grade: 'DH460', category: '超高强度级' },
  { grade: 'DH500', category: '超高强度级' },
  { grade: 'DH550', category: '超高强度级' },
  { grade: 'DH620', category: '超高强度级' },
  { grade: 'DH690', category: '超高强度级' },
  { grade: 'DH790', category: '超高强度级' },
  { grade: 'DH890', category: '超高强度级' },
  { grade: 'DH960', category: '超高强度级' },
  { grade: 'EH420', category: '超高强度级' },
  { grade: 'EH460', category: '超高强度级' },
  { grade: 'EH500', category: '超高强度级' },
  { grade: 'EH550', category: '超高强度级' },
  { grade: 'EH620', category: '超高强度级' },
  { grade: 'EH690', category: '超高强度级' },
  { grade: 'EH790', category: '超高强度级' },
  { grade: 'EH890', category: '超高强度级' },
  { grade: 'EH960', category: '超高强度级' },
  { grade: 'FH420', category: '超高强度级' },
  { grade: 'FH460', category: '超高强度级' },
  { grade: 'FH500', category: '超高强度级' },
  { grade: 'FH550', category: '超高强度级' },
  { grade: 'FH620', category: '超高强度级' },
  { grade: 'FH690', category: '超高强度级' },
  { grade: 'FH790', category: '超高强度级' },
];

const GB712_HALLUCINATED: Array<{ grade: string; source: string; reason: string }> = [
  { grade: 'N', source: 'LLM误读', reason: '不是牌号，是"正火"交货状态缩写' },
  { grade: 'NR', source: 'LLM误读', reason: '不是牌号，是"正火轧制"缩写' },
  { grade: 'TM', source: 'LLM误读', reason: '不是牌号，是"热机械控制轧制"缩写' },
  { grade: 'QT', source: 'LLM误读', reason: '不是牌号，是"淬火加回火"缩写' },
  { grade: '...', source: 'LLM截断', reason: '字面省略号被当成牌号' },
  { grade: 'KA32', source: 'LLM混淆', reason: '疑似船级社代号变体，非标准牌号' },
  { grade: 'D40', source: 'LLM拼接错误', reason: '疑似D级40kg级的非标写法' },
  { grade: 'D460', source: 'LLM遗漏', reason: '疑似DH460的简写' },
  { grade: 'E32', source: 'LLM遗漏', reason: '缺少H的简写，应为EH32' },
  { grade: 'E36', source: 'LLM遗漏', reason: '缺少H的简写，应为EH36' },
  { grade: 'E40', source: 'LLM遗漏', reason: '缺少H的简写，应为EH40' },
  { grade: 'F32', source: 'LLM遗漏', reason: '缺少H的简写，应为FH32' },
  { grade: 'F36', source: 'LLM遗漏', reason: '缺少H的简写，应为FH36' },
  { grade: 'F40', source: 'LLM遗漏', reason: '缺少H的简写，应为FH40' },
];

// 交货状态缩写黑名单
export const DELIVERY_STATUS_ABBREVIATIONS = [
  'N', 'NR', 'TM', 'QT', 'AR', 'CR', 'AC', 'DQ', 'NT',
  'TMCP', '正火', '正火轧制', '热机械控制轧制', '淬火加回火',
];

// 非牌号模式黑名单
export const NON_GRADE_PATTERNS = [
  /^\.{2,}$/,           // 省略号 "..."
  /^—$/,               // 破折号
  /^[-–—]$/,           // 各类破折号
  /^\d+$/,             // 纯数字
  /^(表|图|注|备注)/,   // 表格/图表标题
  /^附录/,              // 附录标记
];

// 字段别名映射（别名 → 标准名）
export const FIELD_ALIAS_MAP: Record<string, string> = {
  // ===== 化学成分前缀 =====
  '化学成分_C': 'C',
  '化学成分_Si': 'Si',
  '化学成分_Mn': 'Mn',
  '化学成分_P': 'P',
  '化学成分_S': 'S',
  '化学成分_Cr': 'Cr',
  '化学成分_Ni': 'Ni',
  '化学成分_Cu': 'Cu',
  '化学成分_Mo': 'Mo',
  '化学成分_V': 'V',
  '化学成分_W': 'W',
  '化学成分_Ti': 'Ti',
  '化学成分_Nb': 'Nb',
  '化学成分_Al': 'Al',
  '化学成分_N': 'N',
  '化学成分_B': 'B',
  '化学成分_Co': 'Co',
  '化学成分_Zn': 'Zn',
  '化学成分_Zr': 'Zr',
  '化学成分_Re': 'Re',
  '化学成分_Pb': 'Pb',
  '化学成分_Sn': 'Sn',
  '化学成分_As': 'As',
  '化学成分_Sb': 'Sb',
  '化学成分_Bi': 'Bi',
  '化学成分_Se': 'Se',
  '化学成分_Te': 'Te',
  '化学成分_Ca': 'Ca',
  '化学成分_Mg': 'Mg',
  '化学成分_H': 'H',
  '化学成分_O': 'O',
  '化学成分_Fe': 'Fe',

  // ===== 文档信息（snake_case → camelCase）=====
  'std_no': 'stdNo',
  'std_name': 'stdName',
  'system_name': 'systemName',
  'system_code': 'systemCode',
  'system_country': 'systemCountry',
  'publish_date': 'publishDate',
  'std_remark': 'stdRemark',
  'mat_no_type': 'matNoType',
  'grade_name': 'gradeName',
  'mat_no': 'matNo',
  'serial_no': 'serialNo',
  'base_element': 'baseElement',
  'grade_desc': 'gradeDesc',
  'mat_category_tech': 'matCategoryTech',
  'mat_category_industry': 'matCategoryIndustry',
  'product_category': 'productCategory',
  'delivery_condition': 'deliveryCondition',
  'shape': 'shape',
  'usage': 'usage',

  // ===== 性能参数 =====
  'tensile_strength': 'tensileStrength',
  'tensile_strength_min': 'tensileStrength',
  'tensile_strength_max': 'tensileStrengthMax',
  'yield_strength': 'yieldStrength',
  'yield_strength_min': 'yieldStrength',
  'yield_strength_max': 'yieldStrengthMax',
  'elongation': 'elongation',
  'elongation_a5': 'elongationA5',
  'elongation_a': 'elongationA',
  'reduction_of_area': 'reductionOfArea',
  'impact_energy': 'impactEnergy',
  'impact_energy_aku': 'impactEnergyAku',
  'impact_energy_akv': 'impactEnergyAkv',
  'hardness_hb': 'hardnessHb',
  'hardness_hrc': 'hardnessHrc',
  'hardness_hv': 'hardnessHv',
  'creep_strength': 'creepStrength',
  'fatigue_limit': 'fatigueLimit',
  'density': 'density',
  'melting_point': 'meltingPoint',
  'thermal_conductivity': 'thermalConductivity',
  'elastic_modulus': 'elasticModulus',
  'poisson_ratio': 'poissonRatio',

  // ===== 碳当量 =====
  'ceq_formula': 'ceqFormula',
  'ceq_value': 'ceqValue',
  'pcm_formula': 'pcmFormula',
  'pcm_value': 'pcmValue',

  // ===== 中文字段名 =====
  '牌号': 'gradeName',
  '标准号': 'stdNo',
  '标准名称': 'stdName',
  '标准名称_zh': 'stdName',
  '标准备注': 'stdRemark',
  '材料号': 'matNo',
  '材料号类型': 'matNoType',
  '序号': 'serialNo',
  '体系名称': 'systemName',
  '体系代号': 'systemCode',
  '发布日期': 'publishDate',
  '基体元素': 'baseElement',
  '牌号说明': 'gradeDesc',
  '技术类别': 'matCategoryTech',
  '行业类别': 'matCategoryIndustry',
  '产品类别': 'productCategory',
  '形状': 'shape',
  '用途': 'usage',
  '交货状态': 'deliveryCondition',
  '抗拉强度': 'tensileStrength',
  '抗拉强度_min': 'tensileStrength',
  '抗拉强度_max': 'tensileStrengthMax',
  '屈服强度': 'yieldStrength',
  '屈服强度_min': 'yieldStrength',
  '屈服强度_max': 'yieldStrengthMax',
  '断后伸长率': 'elongation',
  '伸长率': 'elongation',
  '断面收缩率': 'reductionOfArea',
  '冲击功': 'impactEnergy',
  '硬度': 'hardness',
  '布氏硬度': 'hardnessHb',
  '洛氏硬度': 'hardnessHrc',
  '维氏硬度': 'hardnessHv',
  '蠕变强度': 'creepStrength',
  '疲劳极限': 'fatigueLimit',
  '密度': 'density',
  '熔点': 'meltingPoint',
  '热导率': 'thermalConductivity',
  '弹性模量': 'elasticModulus',
  '泊松比': 'poissonRatio',
  '碳当量公式': 'ceqFormula',
  '碳当量值': 'ceqValue',
  '冷裂纹敏感指数': 'pcmValue',
};

// 反向索引：标准名 → 所有别名
let _reverseFieldMap: Record<string, string[]> | null = null;

function getReverseFieldMap(): Record<string, string[]> {
  if (_reverseFieldMap) return _reverseFieldMap;
  const map: Record<string, string[]> = {};
  for (const [alias, canonical] of Object.entries(FIELD_ALIAS_MAP)) {
    if (!map[canonical]) map[canonical] = [];
    map[canonical].push(alias);
  }
  _reverseFieldMap = map;
  return map;
}

/**
 * 通用 snake_case → camelCase 转换
 */
function snakeToCamel(str: string): string {
  return str.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

/**
 * 字段名归一化：别名 → 标准名
 * 优先级：1. FIELD_ALIAS_MAP 精确匹配  2. 化学成分_前缀剥离  3. snake→camel 通用转换
 */
export function normalizeFieldName(fieldName: string): string {
  if (!fieldName) return fieldName;

  // 1. 精确匹配别名表
  if (FIELD_ALIAS_MAP[fieldName]) {
    return FIELD_ALIAS_MAP[fieldName];
  }

  // 2. 化学成分_* 前缀剥离（元素名单字母大写）
  const chemMatch = fieldName.match(/^(化学成分|化学成分_|chem_|chemical_)([A-Za-z]+)$/);
  if (chemMatch) {
    const element = chemMatch[2];
    // 首字母大写，其余小写（标准化元素符号）
    return element.charAt(0).toUpperCase() + element.slice(1).toLowerCase();
  }

  // 3. 通用 snake_case → camelCase 转换
  if (fieldName.includes('_') && /^[a-z_]+$/.test(fieldName)) {
    const camel = snakeToCamel(fieldName);
    // 如果转换后的结果在别名表的标准名里，直接返回
    const reverse = getReverseFieldMap();
    if (reverse[camel]) return camel;
    return camel;
  }

  return fieldName;
}

/**
 * 获取字段的所有可能别名（反向查询）
 * 用于"这个标准字段可能有哪些写法"
 */
export function getFieldCandidates(canonical: string): string[] {
  const reverse = getReverseFieldMap();
  return reverse[canonical] || [canonical];
}

/**
 * 对整条记录的所有字段名做归一化
 * 注意：如果两个别名映射到同一个标准名，后者覆盖前者（保留非空值优先）
 */
export function normalizeRecordFields(record: Record<string, any>): Record<string, any> {
  if (!record) return record;

  const result: Record<string, any> = {};
  const tempValues: Record<string, Array<{ value: any; quality: number }>> = {};

  for (const [key, value] of Object.entries(record)) {
    const canonical = normalizeFieldName(key);

    // 计算"值的质量"：非空字符串 > 非空其他 > 空字符串 > null/undefined
    let quality = 0;
    if (value !== null && value !== undefined && value !== '') {
      quality = typeof value === 'string' ? 3 : 2;
    } else if (value === '') {
      quality = 1;
    }

    if (!tempValues[canonical]) {
      tempValues[canonical] = [];
    }
    tempValues[canonical].push({ value, quality });
  }

  // 每个标准字段取质量最高的值
  for (const [canonical, entries] of Object.entries(tempValues)) {
    entries.sort((a, b) => b.quality - a.quality);
    result[canonical] = entries[0].value;
  }

  return result;
}

// ============ 知识库服务类 ============

export class MatExtractKnowledgeBase {
  private validGradesCache: Map<string, Set<string>> = new Map();
  private hallucinatedGradesCache: Map<string, Set<string>> = new Map();
  private fieldAliasCache: Map<string, string> = new Map();
  private reverseFieldAliasCache: Map<string, string[]> = new Map();
  private fieldAliasMeta: Map<string, { category?: string; source?: string; discoveredFrom?: string }> = new Map();

  async init(): Promise<void> {
    await this.loadGradesCache();
    await this.loadFieldAliases();
    logger.info('[知识库] 初始化完成');
  }

  /**
   * 从数据库加载标准牌号到缓存
   */
  private async loadGradesCache(): Promise<void> {
    try {
      const entries = await db.select()
        .from(knowledgeEntries)
        .where(eq(knowledgeEntries.entryType, 'standard_info'));

      for (const entry of entries) {
        const metadata = entry.metadataJson ? JSON.parse(entry.metadataJson) : {};
        const stdNo = metadata.stdNo;

        if (stdNo && entry.content) {
          // 解析有效牌号
          const validSet = new Set<string>();
          const validGrades: StandardGrade[] = JSON.parse(entry.content);
          for (const g of validGrades) {
            validSet.add(g.grade.toUpperCase());
            validSet.add(g.grade.toLowerCase());
          }
          this.validGradesCache.set(stdNo, validSet);
        }
      }

      // 加载幻觉牌号
      const hallucinatedEntries = await db.select()
        .from(knowledgeEntries)
        .where(eq(knowledgeEntries.entryType, 'hallucinated_grade'));

      for (const entry of hallucinatedEntries) {
        const metadata = entry.metadataJson ? JSON.parse(entry.metadataJson) : {};
        const stdNo = metadata.stdNo;

        if (stdNo) {
          const hallSet = new Set<string>();
          const hallGrades: Array<{ grade: string }> = JSON.parse(entry.content);
          for (const g of hallGrades) {
            hallSet.add(g.grade.toUpperCase());
            hallSet.add(g.grade.toLowerCase());
          }
          this.hallucinatedGradesCache.set(stdNo, hallSet);
        }
      }

      logger.info(`[知识库] 加载了 ${this.validGradesCache.size} 个标准的有效牌号`);
      logger.info(`[知识库] 加载了 ${this.hallucinatedGradesCache.size} 个标准的幻觉牌号`);
    } catch (error) {
      logger.error('[知识库] 加载缓存失败', error);
    }
  }

  /**
   * 检查牌号是否为该标准的有效牌号
   */
  isValidGrade(stdNo: string, grade: string): boolean {
    const normalized = this.normalizeGrade(grade);
    const validSet = this.validGradesCache.get(stdNo);
    if (!validSet) {
      // 如果没有该标准的知识，使用通用检查
      return this.isValidGradeGeneric(grade);
    }
    return validSet.has(normalized);
  }

  /**
   * 检查牌号是否为已知的幻觉牌号
   */
  isHallucinatedGrade(stdNo: string, grade: string): boolean {
    const normalized = this.normalizeGrade(grade);
    const hallSet = this.hallucinatedGradesCache.get(stdNo);
    if (hallSet && hallSet.has(normalized)) {
      return true;
    }
    // 通用交货状态缩写检查
    if (DELIVERY_STATUS_ABBREVIATIONS.includes(normalized.toUpperCase())) {
      return true;
    }
    // 通用非牌号模式检查
    for (const pattern of NON_GRADE_PATTERNS) {
      if (pattern.test(normalized)) {
        return true;
      }
    }
    return false;
  }

  /**
   * 通用牌号有效性检查（不依赖标准）
   */
  private isValidGradeGeneric(grade: string): boolean {
    const normalized = this.normalizeGrade(grade);

    if (!normalized) return false;
    if (DELIVERY_STATUS_ABBREVIATIONS.includes(normalized.toUpperCase())) return false;
    for (const pattern of NON_GRADE_PATTERNS) {
      if (pattern.test(normalized)) return false;
    }
    if (normalized.length > 20) return false;
    if (!/[0-9A-Za-z]/.test(normalized)) return false;

    return true;
  }

  /**
   * 清洗牌号字符串
   */
  normalizeGrade(grade: string): string {
    if (!grade) return '';
    return grade
      .trim()
      .replace(/\^?\{?[a-z0-9]+\}?$/g, '')  // 去除上标 ^a, ^{a} 等
      .replace(/\s+/g, '')                    // 去除所有空格
      .replace(/　+/g, '')                    // 去除全角空格
      .replace(/[Ff]$/g, '')                 // 去掉末尾的F/f后缀
      .replace(/[Ａ-Ｚ]/g, (m) => String.fromCharCode(m.charCodeAt(0) - 0xFEE0)) // 全角转半角
      .replace(/[ａ-ｚ]/g, (m) => String.fromCharCode(m.charCodeAt(0) - 0xFEE0))
      .replace(/[０-９]/g, (m) => String.fromCharCode(m.charCodeAt(0) - 0xFF10))
      .toUpperCase();
  }

  /**
   * 对整条记录的所有字段名做归一化（使用实例方法）
   */
  normalizeRecordFields(record: Record<string, any>): Record<string, any> {
    if (!record) return record;
    const result: Record<string, any> = {};
    for (const [key, value] of Object.entries(record)) {
      const canonical = this.normalizeFieldName(key);
      if (result[canonical]) {
        // 已存在同名字段，合并值
        const existing = result[canonical];
        if (existing === null || existing === undefined || existing === '') {
          result[canonical] = value;
        }
      } else {
        result[canonical] = value;
      }
    }
    return result;
  }

  /**
   * 同步提取结果到知识库
   */
  async syncExtractionResult(
    taskId: string,
    fileId: string,
    stdNo: string,
    records: Array<{ gradeName: string; [key: string]: any }>
  ): Promise<{ synced: number; newGrades: string[] }> {
    let synced = 0;
    const newGrades: string[] = [];

    // 检查是否已有该标准的知识条目
    const existing = await db.select()
      .from(knowledgeEntries)
      .where(and(
        eq(knowledgeEntries.entryType, 'extraction_result'),
        eq(knowledgeEntries.sourceFileId, fileId)
      ));

    // 收集新牌号
    const knownGrades = this.validGradesCache.get(stdNo) || new Set<string>();
    for (const record of records) {
      const normalized = this.normalizeGrade(record.gradeName);
      if (normalized && !knownGrades.has(normalized)) {
        newGrades.push(record.gradeName);
      }
    }

    // 如果有新牌号，更新缓存
    if (newGrades.length > 0) {
      const hallSet = this.hallucinatedGradesCache.get(stdNo) || new Set<string>();
      const validSet = this.validGradesCache.get(stdNo) || new Set<string>();
      for (const g of newGrades) {
        const normalized = this.normalizeGrade(g);
        if (!hallSet.has(normalized)) {
          validSet.add(normalized);
        }
      }
      this.validGradesCache.set(stdNo, validSet);
    }

    // 更新或创建知识条目
    if (existing.length > 0) {
      // 更新现有条目
      await db.update(knowledgeEntries)
        .set({
          content: JSON.stringify(records),
          updatedAt: new Date().toISOString(),
        })
        .where(eq(knowledgeEntries.id, existing[0].id));
    } else {
      // 创建新条目
      await db.insert(knowledgeEntries).values({
        entryType: 'extraction_result',
        title: `${stdNo} 提取结果`,
        content: JSON.stringify(records),
        sourceFileId: fileId,
        metadataJson: JSON.stringify({ stdNo, taskId, recordCount: records.length }),
      });
    }

    synced = records.length;
    logger.info(`[知识库] 同步 ${stdNo} 提取结果: ${synced} 条记录, ${newGrades.length} 个新牌号`);

    return { synced, newGrades };
  }

  /**
   * 从数据库加载字段别名到缓存
   */
  private async loadFieldAliases(): Promise<void> {
    try {
      this.fieldAliasCache.clear();
      this.reverseFieldAliasCache.clear();
      this.fieldAliasMeta.clear();

      // 先加载内置别名（硬编码的FIELD_ALIAS_MAP）作为基础
      for (const [alias, canonical] of Object.entries(FIELD_ALIAS_MAP)) {
        this.fieldAliasCache.set(alias, canonical);
        if (!this.reverseFieldAliasCache.has(canonical)) {
          this.reverseFieldAliasCache.set(canonical, []);
        }
        this.reverseFieldAliasCache.get(canonical)!.push(alias);
        this.fieldAliasMeta.set(canonical, { source: 'builtin' });
      }

      // 从数据库加载 field_alias 类型的知识条目
      const entries = await db.select()
        .from(knowledgeEntries)
        .where(eq(knowledgeEntries.entryType, 'field_alias'));

      let dbAliasCount = 0;
      for (const entry of entries) {
        try {
          const aliases = JSON.parse(entry.content);
          const metadata = entry.metadataJson ? JSON.parse(entry.metadataJson) : {};
          const category = metadata.category || '其他';

          if (Array.isArray(aliases)) {
            for (const a of aliases) {
              if (a.alias && a.canonical) {
                this.fieldAliasCache.set(a.alias, a.canonical);
                if (!this.reverseFieldAliasCache.has(a.canonical)) {
                  this.reverseFieldAliasCache.set(a.canonical, []);
                }
                if (!this.reverseFieldAliasCache.get(a.canonical)!.includes(a.alias)) {
                  this.reverseFieldAliasCache.get(a.canonical)!.push(a.alias);
                }
                const existingMeta = this.fieldAliasMeta.get(a.canonical) || {};
                this.fieldAliasMeta.set(a.canonical, { ...existingMeta, category, source: 'database' });
                dbAliasCount++;
              }
            }
          }
        } catch (e) {
          logger.warn(`[知识库] 解析字段别名条目失败: ${entry.title}`);
        }
      }

      logger.info(`[知识库] 加载字段别名: 内置 ${Object.keys(FIELD_ALIAS_MAP).length} 个, 数据库 ${dbAliasCount} 个`);
    } catch (error) {
      logger.error('[知识库] 加载字段别名失败', error);
    }
  }

  /**
   * 获取字段名的标准形式（别名 → 标准名）
   */
  normalizeFieldName(fieldName: string): string {
    if (!fieldName) return fieldName;

    // 1. 精确匹配缓存
    if (this.fieldAliasCache.has(fieldName)) {
      return this.fieldAliasCache.get(fieldName)!;
    }

    // 2. 化学成分前缀剥离
    const chemMatch = fieldName.match(/^(化学成分|化学成分_|chem_|chemical_)([A-Za-z]+)$/);
    if (chemMatch) {
      const element = chemMatch[2];
      return element.charAt(0).toUpperCase() + element.slice(1).toLowerCase();
    }

    // 3. snake_case → camelCase
    if (fieldName.includes('_') && /^[a-z_]+$/.test(fieldName)) {
      const camel = fieldName.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
      if (this.reverseFieldAliasCache.has(camel)) return camel;
      return camel;
    }

    // 4. 尝试小写匹配
    const lower = fieldName.toLowerCase();
    for (const [alias, canonical] of this.fieldAliasCache.entries()) {
      if (alias.toLowerCase() === lower) {
        return canonical;
      }
    }

    return fieldName;
  }

  /**
   * 获取标准字段的所有别名
   */
  getFieldCandidates(canonical: string): string[] {
    return this.reverseFieldAliasCache.get(canonical) || [canonical];
  }

  /**
   * 从提取结果中学习新的字段别名
   * 自动发现和记录新的字段变体
   */
  async learnFieldAliases(
    records: Record<string, any>[],
    context: { taskId?: string; source?: string; category?: string } = {}
  ): Promise<{ learned: number; newAliases: Array<{ alias: string; canonical: string }> }> {
    const newAliases: Array<{ alias: string; canonical: string }> = [];
    const knownCanonicals = new Set(this.reverseFieldAliasCache.keys());
    const allFieldNames = new Set<string>();

    records.forEach(r => {
      Object.keys(r).forEach(k => allFieldNames.add(k));
      if (r.customFields && typeof r.customFields === 'object') {
        Object.keys(r.customFields).forEach(k => allFieldNames.add(k));
      }
    });

    for (const fieldName of allFieldNames) {
      if (!fieldName || fieldName.length < 2) continue;
      if (this.fieldAliasCache.has(fieldName)) continue;

      const normalized = this.normalizeFieldName(fieldName);

      // 如果归一化后变成了已知字段，说明这是一个新别名
      if (normalized !== fieldName && knownCanonicals.has(normalized)) {
        if (!this.reverseFieldAliasCache.get(normalized)!.includes(fieldName)) {
          newAliases.push({ alias: fieldName, canonical: normalized });
        }
      }
    }

    if (newAliases.length === 0) {
      return { learned: 0, newAliases: [] };
    }

    // 更新缓存
    for (const { alias, canonical } of newAliases) {
      this.fieldAliasCache.set(alias, canonical);
      if (!this.reverseFieldAliasCache.has(canonical)) {
        this.reverseFieldAliasCache.set(canonical, []);
      }
      if (!this.reverseFieldAliasCache.get(canonical)!.includes(alias)) {
        this.reverseFieldAliasCache.get(canonical)!.push(alias);
      }
      const existingMeta = this.fieldAliasMeta.get(canonical) || {};
      this.fieldAliasMeta.set(canonical, {
        ...existingMeta,
        source: existingMeta.source || 'learned',
        discoveredFrom: context.source || context.taskId,
      });
    }

    // 保存到数据库
    try {
      const category = context.category || '自动学习';
      const title = `${category} - 字段别名 (${context.taskId?.slice(0, 8) || 'auto'})`;

      await db.insert(knowledgeEntries).values({
        entryType: 'field_alias',
        title,
        content: JSON.stringify(newAliases),
        sourceRecordId: context.taskId,
        metadataJson: JSON.stringify({
          category,
          source: context.source || 'auto_learn',
          taskId: context.taskId,
          learnedAt: new Date().toISOString(),
        }),
      });

      logger.info(`[知识库] 自动学习了 ${newAliases.length} 个新字段别名`);
    } catch (error) {
      logger.error('[知识库] 保存学习到的字段别名失败', error);
    }

    return { learned: newAliases.length, newAliases };
  }

  /**
   * 获取所有字段别名映射（用于前端展示）
   */
  getAllFieldAliases(): Array<{
    canonical: string;
    aliases: string[];
    category?: string;
    source?: string;
    aliasCount: number;
  }> {
    const result: Array<{
      canonical: string;
      aliases: string[];
      category?: string;
      source?: string;
      aliasCount: number;
    }> = [];

    for (const [canonical, aliases] of this.reverseFieldAliasCache.entries()) {
      const meta = this.fieldAliasMeta.get(canonical) || {};
      result.push({
        canonical,
        aliases,
        category: meta.category,
        source: meta.source,
        aliasCount: aliases.length,
      });
    }

    return result.sort((a, b) => b.aliasCount - a.aliasCount);
  }

  /**
   * 获取标准的有效牌号列表
   */
  getValidGrades(stdNo: string): string[] {
    const set = this.validGradesCache.get(stdNo);
    return set ? Array.from(set) : [];
  }

  /**
   * 获取标准的幻觉牌号列表
   */
  getHallucinatedGrades(stdNo: string): Array<{ grade: string; reason: string }> {
    return [];
  }

  /**
   * 清理缓存
   */
  clearCache(): void {
    this.validGradesCache.clear();
    this.hallucinatedGradesCache.clear();
    this.fieldAliasCache.clear();
    this.reverseFieldAliasCache.clear();
    this.fieldAliasMeta.clear();
    logger.info('[知识库] 缓存已清理');
  }
}

// 单例导出
export const knowledgeBase = new MatExtractKnowledgeBase();
