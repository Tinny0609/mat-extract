import { logger } from '../utils/logger';
import { knowledgeBase, normalizeRecordFields } from './knowledgeBase';

// ============ 类型定义 ============

export interface FieldSource {
  value: any;
  batchIndex: number;
}

export interface MergedField {
  value: any;
  sources: FieldSource[];
  hasConflict: boolean;
}

export interface MergedRecord {
  牌号: string;
  fields: Record<string, MergedField>;
  sourceBatches: number[];
  totalCount: number;
  isHallucinated: boolean;
  hallucinationNote?: string;
}

export interface MergedResult {
  model_a: MergedRecord[];
  model_b: MergedRecord[];
}

interface BatchRecord {
  batchIndex: number;
  record: Record<string, any>;
}

// ============ 工具函数 ============

/**
 * 牌号归一化
 * 注意：08 和 08F 是不同牌号，不能合并。"F"后缀有材料学含义（沸腾钢）
 */
export function normalizeGrade(grade: string): string {
  if (!grade) return '';
  return grade
    .replace(/\s+/g, '')     // 去空格
    .replace(/[　]/g, '')    // 去全角空格
    .replace(/[Ff]$/g, '')   // 去掉末尾的F/f后缀（用于比较，但保留原始牌号）
    .trim()
    .toUpperCase();          // 统一大写
}

/**
 * 从记录中提取文献数据唯一键（用于按条件区分模式）
 * 使用「牌号 + 取样位置 + 试验类型 + 环境条件 + 氢气压力 + 试验温度」的组合
 */
function extractLiteratureRecordKey(record: Record<string, any>): string {
  if (!record || typeof record !== 'object') return '';
  
  // 1. 优先使用 testGroupId（统一命名的试验组别ID）
  const testGroupIdCandidates = [
    'testGroupId', 'test_group_id', '试验组别ID', '试验组ID', 'groupID', 'group_id',
  ];
  for (const key of testGroupIdCandidates) {
    const val = record[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return `tgid:${String(val).trim().toLowerCase()}`;
    }
  }
  
  // 2. 降级到条件维度组合键
  const getVal = (keys: string[]): string => {
    for (const key of keys) {
      const snakeKey = key.replace(/[A-Z]/g, m => '_' + m.toLowerCase());
      const val = record[key] ?? record[snakeKey];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim().toLowerCase();
      }
    }
    return '';
  };
  
  const grade = getVal(['gradeName', 'grade_name', 'grade', '牌号', '牌号名称', 'materialName', 'material_name']);
  const samplingPos = getVal(['samplingPosition', 'sampling_position', '取样位置', 'sampleLocation', 'sample_location']);
  const testType = getVal(['testType', 'test_type', 'testConditionType', 'test_condition_type', '试验类型', '试验方法']);
  const hydrogenEnv = getVal(['hydrogenEnvironment', 'hydrogen_environment', 'testEnvironment', 'test_environment', '环境条件', '充氢条件', 'hydrogenChargingMethod', 'hydrogen_charging_method']);
  const hydrogenPressure = getVal(['hydrogenPressure', 'hydrogen_pressure', '氢气压力', '充氢压力']);
  const temperature = getVal(['testTemperature', 'test_temperature', '试验温度', '温度']);
  
  const parts = [grade, samplingPos, testType, hydrogenEnv, hydrogenPressure, temperature].filter(Boolean);
  return parts.length > 0 ? parts.join('|') : '';
}

/**
 * 获取牌号原始值（保留格式）
 */
function getGradeValue(record: Record<string, any>): string {
  const candidates = [
    'gradeName', 'grade_name', 'grade', '牌号', '牌号名称',
    'materialName', 'material_name', 'name', '名称',
  ];
  for (const key of candidates) {
    if (record[key] !== undefined && record[key] !== null && String(record[key]).trim() !== '') {
      return String(record[key]).trim();
    }
  }
  return '';
}

// ============ 幻觉检测 ============

/**
 * 从 OCR 原文中提取化学成分表里出现的所有牌号
 */
export function extractGradeListFromOriginal(originalText: string): string[] {
  const grades: string[] = [];
  const seenGrades = new Set<string>();

  if (!originalText) return grades;

  // 策略1：从HTML表格中提取第一列（牌号列）
  const tableRowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;

  let rowMatch;
  let inDataRows = false;
  // const headerColCount = 0;

  while ((rowMatch = tableRowRegex.exec(originalText)) !== null) {
    const row = rowMatch[1];
    const cells: string[] = [];
    let cellMatch;
    cellRegex.lastIndex = 0;
    while ((cellMatch = cellRegex.exec(row)) !== null) {
      cells.push(cellMatch[1].replace(/<[^>]+>/g, '').trim());
    }

    // 跳过表头行（包含"牌号"或"化学成分"的行）
    if (cells.some(c => c.includes('牌号') || c.includes('化学成分'))) {
      inDataRows = true;
      continue;
    }

    // 数据行：第一列是牌号
    if (inDataRows && cells.length > 0) {
      let grade = cells[0]
        .replace(/<[^>]+>/g, '')
        .replace(/[\$]/g, '')
        .replace(/\^{[^}]*}/g, '^')
        .replace(/\\\w+/g, '')
        .replace(/[{}|]/g, '')
        .replace(/\s+/g, '')
        .trim();

      // 处理 rowspan 导致的空单元格
      if (grade && !seenGrades.has(grade) && /^[A-Z0-9]+[A-Z0-9Ff]*$/i.test(grade)) {
        seenGrades.add(grade);
        grades.push(grade.toUpperCase());
      }
    }
  }

  // 策略2：从Markdown表格中提取牌号
  if (grades.length === 0) {
    const mdTableRegex = /\|\s*([^|\n]+)\s*\|/g;
    let match;
    let inTable = false;
    let lineCount = 0;

    const lines = originalText.split('\n');
    for (const line of lines) {
      if (line.includes('|') && line.trim().startsWith('|')) {
        lineCount++;
        if (line.includes('---')) continue; // 跳过分隔行

        // 提取每行的第一列
        const cells = line.split('|').filter(c => c.trim());
        if (cells.length >= 2) {
          let grade = cells[1].trim()
            .replace(/<[^>]+>/g, '')
            .replace(/[\$]/g, '')
            .replace(/\s+/g, '');

          // 检查是否是表格表头行
          if (grade.includes('牌号') || grade.includes('化学')) {
            inTable = true;
            continue;
          }

          if (inTable && grade && !seenGrades.has(grade) && /^[A-Z0-9]+[A-Z0-9Ff]*$/i.test(grade)) {
            seenGrades.add(grade);
            grades.push(grade.toUpperCase());
          }
        }
      } else {
        inTable = false;
      }
    }
  }

  // 策略3：从纯文本中匹配常见牌号模式
  if (grades.length === 0) {
    // 匹配常见的碳钢牌号模式：数字+可选后缀
    const gradePattern = /\b(\d{2}(?:F|Al|Mn)?(?:\s*[A-Z]\d{0,2})?)\b/g;
    let m;
    while ((m = gradePattern.exec(originalText)) !== null) {
      const g = normalizeGrade(m[1]).replace(/F$/i, ''); // 去掉末尾F用于比较
      if (g && !seenGrades.has(g)) {
        seenGrades.add(g);
        grades.push(g);
      }
    }
  }

  logger.debug(`[幻觉检测] 从原文提取到 ${grades.length} 个牌号: ${grades.slice(0, 10).join(', ')}`);
  return grades;
}

// ============ 核心合并函数 ============

/**
 * 按牌号分组合并多批次提取结果
 * @param mergeStrategy 合并策略：by_grade（按牌号合并）或 by_condition（按试验条件区分）
 */
export function mergeRecordsByGrade(
  batches: Array<{ batchIndex: number; result: any[] }>,
  originalText?: string,
  mergeStrategy: 'by_grade' | 'by_condition' = 'by_grade'
): MergedRecord[] {
  // Step 1: 分组（按牌号或按条件）
  const grouped = new Map<string, BatchRecord[]>();

  for (const batch of batches) {
    for (const record of batch.result || []) {
      // 字段名归一化（snake_case→camelCase，化学成分_X→X，中文字段名→英文）
      const normalizedRecord = normalizeRecordFields(record);
      
      let groupKey: string;
      if (mergeStrategy === 'by_condition') {
        // 按条件区分模式：使用「牌号+取样位置+试验类型+环境条件」组合键
        groupKey = extractLiteratureRecordKey(normalizedRecord) || `unknown_${batch.batchIndex}`;
      } else {
        // 按牌号合并模式：使用牌号作为键
        const gradeOriginal = getGradeValue(normalizedRecord);
        groupKey = normalizeGrade(gradeOriginal) || `unknown_${batch.batchIndex}`;
      }

      if (!grouped.has(groupKey)) {
        grouped.set(groupKey, []);
      }
      grouped.get(groupKey)!.push({
        batchIndex: batch.batchIndex,
        record: normalizedRecord,
      });
    }
  }

  logger.info(`[合并] 分组完成，共 ${grouped.size} 个分组（策略: ${mergeStrategy}）`);

  // Step 2: 逐牌号合并字段
  const merged: MergedRecord[] = [];

  for (const [gradeKey, entries] of grouped) {
    const allKeys = new Set<string>();
    entries.forEach(e => Object.keys(e.record).forEach(k => {
      if (k !== 'gradeName' && k !== 'grade_name' && k !== '牌号') {
        allKeys.add(k);
      }
    }));

    const fields: Record<string, MergedField> = {};

    for (const key of allKeys) {
      const sources: FieldSource[] = entries
        .filter(e => {
          const val = e.record[key];
          return val !== null && val !== undefined && val !== '' && String(val).trim() !== '';
        })
        .map(e => ({ value: e.record[key], batchIndex: e.batchIndex }));

      if (sources.length === 0) {
        fields[key] = { value: null, sources: [], hasConflict: false };
        continue;
      }

      // 检查冲突：所有非空值是否一致
      const uniqueValues = new Set(sources.map(s => JSON.stringify(s.value)));
      const hasConflict = uniqueValues.size > 1;

      // 取值策略：优先取 batch_index 最小的（最早批次最可靠）
      let bestValue = sources[0].value;
      if (hasConflict) {
        const sorted = [...sources].sort((a, b) => {
          // 对象类型按字段数排序（字段多的更完整）
          if (typeof a.value === 'object' && typeof b.value === 'object') {
            return Object.keys(b.value).length - Object.keys(a.value).length;
          }
          // 否则按 batch_index 升序
          return a.batchIndex - b.batchIndex;
        });
        bestValue = sorted[0].value;
      }

      fields[key] = { value: bestValue, sources, hasConflict };
    }

    // 获取原始牌号（保留格式）
    const originalGrade = entries[0]?.record?.gradeName
      || entries[0]?.record?.grade_name
      || entries[0]?.record?.牌号
      || gradeKey;

    merged.push({
      牌号: originalGrade,
      fields,
      sourceBatches: entries.map(e => e.batchIndex),
      totalCount: entries.length,
      isHallucinated: false, // 稍后标记
    });
  }

  // Step 3: 幻觉牌号检测（优先知识库黑名单，再回退原文检测）
  for (const record of merged) {
    const normalizedGrade = normalizeGrade(record.牌号).replace(/F$/i, '');
    let isHallucinated = false;
    let hallucinationNote = '';

    // 3a. 知识库黑名单检查（交货状态缩写、N/NR/TM/QT/... 等已知幻觉牌号）
    if (knowledgeBase.isHallucinatedGrade('UNKNOWN', record.牌号)) {
      isHallucinated = true;
      hallucinationNote = '⚠️ 命中知识库黑名单（非牌号/交货状态缩写）';
      logger.info(`[幻觉检测] 知识库黑名单命中: ${record.牌号}`);
    }
    // 3b. 原文文本检查（如果提供了 originalText）
    else if (originalText) {
      const verifiedGrades = extractGradeListFromOriginal(originalText);
      const verifiedSet = new Set(verifiedGrades.map(g => normalizeGrade(g).replace(/F$/i, '')));
      if (verifiedGrades.length > 0 && !verifiedSet.has(normalizedGrade)) {
        isHallucinated = true;
        hallucinationNote = '⚠️ 原文未检出此牌号，可能为模型推理生成';
        logger.info(`[幻觉检测] 原文未检出: ${record.牌号}`);
      }
    }

    if (isHallucinated) {
      record.isHallucinated = true;
      record.hallucinationNote = hallucinationNote;
    }
  }

  // 按牌号排序
  merged.sort((a, b) => {
    const numA = parseInt(a.牌号.match(/^\d+/)?.[0] || '999');
    const numB = parseInt(b.牌号.match(/^\d+/)?.[0] || '999');
    if (numA !== numB) return numA - numB;
    return a.牌号.localeCompare(b.牌号);
  });

  logger.info(`[合并] 完成，共 ${merged.length} 条记录`);
  return merged;
}

/**
 * 合并两个模型的提取结果
 * @param mergeStrategy 合并策略：by_grade（按牌号合并）或 by_condition（按试验条件区分）
 */
export function mergeAllResults(
  modelAResults: Array<{ batchIndex: number; result: any[] }>,
  modelBResults: Array<{ batchIndex: number; result: any[] }>,
  originalText?: string,
  mergeStrategy: 'by_grade' | 'by_condition' = 'by_grade'
): MergedResult {
  const model_a = mergeRecordsByGrade(modelAResults, originalText, mergeStrategy);
  const model_b = mergeRecordsByGrade(modelBResults, originalText, mergeStrategy);

  return { model_a, model_b };
}
