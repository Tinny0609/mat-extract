/**
 * JEV 评判服务（Judge-Evaluate-Verify）
 *
 * 五维评分与权重：完整性 25% / 准确性 30% / 一致性 25% / 可追溯性 10% / 合理性 10%
 * 分级：A≥90 / B≥75 / C≥60 / D<60
 *
 * 一期采用「规则可算」口径，零 LLM、零 OCR 依赖：
 *   - 可追溯性：字段锚点覆盖率；无块级数据（未回填）时标记 partial，不参与加权归一
 *   - 一致性：A/B 仲裁分歧率 + 仲裁降级率（直接读已落库的 diffs，无需回填）
 *   - 完整性：有前置链路时按四要素节点覆盖；无链路时降级为「字段配置覆盖率」(partial)
 *   - 准确性：数值越界校验（材料学范围规则）
 *   - 合理性：材料学交叉规则（屈服≤抗拉、相含率之和≤100 等）
 *
 * 部分维度不可算时（partial），总分按可用维度重新归一权重，并在 partialDims 中标注。
 */

import { db } from '../db';
import {
  extractionTasks,
  comparisonResults,
  fieldTraces,
  ocrBlocks,
  fieldConfigs,
  preChains,
  jevChecks,
} from '../db/schema';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';

export type JevGrade = 'A' | 'B' | 'C' | 'D';

export interface JevScores {
  completeness: number | null;
  accuracy: number | null;
  consistency: number | null;
  traceability: number | null;
  reasonability: number | null;
}

export interface JevIssue {
  type: string;
  detail: string;
}

export interface JevResult {
  taskId: string;
  fileId: string;
  taskTitle: string;
  scores: JevScores;
  /** 不可算/降级计算的维度 */
  partialDims: string[];
  weightsUsed: Record<string, number>;
  totalScore: number;
  grade: JevGrade;
  /** 可算维度权重不足（<0.5）时置真，表示总分与分级可靠性不足 */
  lowConfidence: boolean;
  issues: JevIssue[];
  metrics: Record<string, unknown>;
}

const WEIGHTS: Record<keyof JevScores, number> = {
  completeness: 0.25,
  accuracy: 0.3,
  consistency: 0.25,
  traceability: 0.1,
  reasonability: 0.1,
};

/** 前置链路中「四要素 + 执行链」应有节点类型 */
const REQUIRED_CHAIN_TYPES = [
  'Composition',
  'Process',
  'Structure',
  'Property',
  'Scheme',
  'Experiment',
  'Result',
];

/** 材料学四面体要素 */
const ELEMENTS = ['composition', 'process', 'structure', 'property'] as const;
type Element = (typeof ELEMENTS)[number];

/**
 * 字段设置的类别名 → 四面体要素
 * 用于无前置链路时，以「四要素是否有数据支撑」作为完整性的降级口径。
 */
const CATEGORY_ELEMENT: Record<string, Element> = {
  化学成分: 'composition',
  工艺条件: 'process',
  工艺信息: 'process',
  制造工艺: 'process',
  工艺: 'process',
  结构信息: 'structure',
  微观结构: 'structure',
  微观组织: 'structure',
  沉淀相: 'structure',
  力学性能: 'property',
  断裂韧性: 'property',
  腐蚀与疲劳: 'property',
  物理性能: 'property',
  氢扩散: 'property',
  氢相关参数: 'property',
  氢脆相关: 'property',
  氢环境: 'property',
  氢渗透: 'property',
  时效行为: 'property',
  轻量化: 'property',
  蠕变性能: 'property',
  疲劳性能: 'property',
  耐腐蚀性能: 'property',
  高温性能: 'property',
  焊接接头性能: 'property',
  经验公式: 'property',
  其他性能: 'property',
};

/** 低置信阈值：可算维度权重之和低于此值时，结论可靠性不足 */
const LOW_CONFIDENCE_WEIGHT = 0.5;

/** 非数据字段：溯源元数据与展开容器，不计入字段统计 */
const NON_DATA_KEYS = new Set([
  'sourceTaskId',
  'sourceFileName',
  'sourceFileId',
  'sourceTaskTitle',
  'sourceStdType',
  'customFields',
]);

function isDataField(key: string): boolean {
  return !NON_DATA_KEYS.has(key) && !key.startsWith('_');
}

/**
 * 字段名归一：去分隔符 + 转小写
 * 用于兼容 camelCase / snake_case / kebab-case 等模型输出变体
 * （字段设置用 snake_case，模型常输出 camelCase）
 */
function normKey(k: string): string {
  return k.replace(/[_\s\-.]/g, '').toLowerCase();
}

function isEmptyValue(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v as object).length === 0;
  return false;
}

const clamp100 = (n: number): number => Math.max(0, Math.min(100, Math.round(n)));

function gradeOf(total: number): JevGrade {
  if (total >= 90) return 'A';
  if (total >= 75) return 'B';
  if (total >= 60) return 'C';
  return 'D';
}

/** 取字段值中的首个数值（忽略「余量/bal」等非数值表述） */
function firstNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s || /^(余量|bal|balance|—|-)$/i.test(s)) return null;
  const m = s.match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = parseFloat(m[0]);
  return Number.isFinite(n) ? n : null;
}

/** 跨字段取值（兼容 snake_case 与 camelCase） */
function pick(record: Record<string, any>, ...keys: string[]): unknown {
  for (const k of keys) {
    if (record[k] !== undefined && record[k] !== null && record[k] !== '') return record[k];
    const snake = k.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
    if (record[snake] !== undefined && record[snake] !== null && record[snake] !== '') return record[snake];
  }
  return undefined;
}

// ================================================================
// 准确性：数值越界规则
// ================================================================

const ELEMENT_KEYS = new Set([
  'c', 'mn', 'si', 'p', 's', 'cr', 'ni', 'mo', 'cu', 'v', 'nb', 'ti', 'al', 'n', 'co', 'w',
  'b', 'zr', 'ta', 're', 'as', 'sn', 'sb', 'zn', 'mg', 'ca', 'pb', 'se', 'te', 'fe', 'o',
  'h', 'rem', 'la', 'ce', 'y', 'als', 'alr', 'nd', 'ag', 'ga', 'li', 'hg', 'gd',
]);

interface RangeRule {
  match: (key: string) => boolean;
  min: number;
  max: number;
  label: string;
}

const RANGE_RULES: RangeRule[] = [
  { match: (k) => ELEMENT_KEYS.has(k), min: 0, max: 100, label: '元素含量(%)' },
  { match: (k) => /temp|温度/.test(k), min: -273, max: 3500, label: '温度(℃)' },
  { match: (k) => /strength|强度|stress|应力/.test(k), min: 0, max: 6000, label: '强度/应力(MPa)' },
  {
    match: (k) => /elongation|伸长率|reductionofarea|断面收缩率|fraction|含量|reduction/.test(k),
    min: 0,
    max: 100,
    label: '比率/含量(%)',
  },
  { match: (k) => /density|密度/.test(k), min: 0, max: 25, label: '密度(g/cm³)' },
  { match: (k) => /hardness|硬度/.test(k), min: 0, max: 2500, label: '硬度' },
  { match: (k) => /energy|冲击功/.test(k), min: 0, max: 5000, label: '能量(J)' },
  { match: (k) => /time|时间|寿命|life|hour/.test(k), min: 0, max: 1e8, label: '时间/寿命' },
];

function evalAccuracy(records: Record<string, any>[]): {
  score: number | null;
  checked: number;
  violations: JevIssue[];
} {
  const violations: JevIssue[] = [];
  let checked = 0;

  for (const record of records) {
    for (const [key, value] of Object.entries(record)) {
      if (!isDataField(key)) continue;
      const nk = key.toLowerCase().replace(/[_\s\-.]/g, '');
      const rule = RANGE_RULES.find((r) => r.match(nk));
      if (!rule) continue;
      const num = firstNumber(value);
      if (num === null) continue;
      checked++;
      if (num < rule.min || num > rule.max) {
        violations.push({
          type: 'out_of_range',
          detail: `字段 ${key}=${String(value).slice(0, 40)} 超出${rule.label}合理区间 [${rule.min}, ${rule.max}]`,
        });
      }
    }
  }

  if (checked === 0) return { score: null, checked, violations };
  const rate = violations.length / checked;
  return { score: clamp100(100 - rate * 100 * 10), checked, violations };
}

// ================================================================
// 合理性：材料学交叉规则
// ================================================================

interface CrossRule {
  name: string;
  /** 返回 null 表示该规则不适用；true 通过，false 违规 */
  test: (record: Record<string, any>) => boolean | null;
}

const CROSS_RULES: CrossRule[] = [
  {
    name: '屈服强度不应高于抗拉强度',
    test: (r) => {
      const y = firstNumber(pick(r, 'yield_strength', 'yieldStrength'));
      const t = firstNumber(pick(r, 'tensile_strength', 'tensileStrength'));
      if (y === null || t === null) return null;
      return y <= t * 1.05;
    },
  },
  {
    name: '铁素体与奥氏体含量之和不应超过 100%',
    test: (r) => {
      const a = firstNumber(pick(r, 'ferrite_fraction', 'ferriteFraction', 'ferriteContent'));
      const b = firstNumber(pick(r, 'austenite_fraction', 'austeniteFraction', 'austeniteContent'));
      if (a === null || b === null) return null;
      return a + b <= 100;
    },
  },
  {
    name: 'κ碳化物含量不应超过 100%',
    test: (r) => {
      const v = firstNumber(pick(r, 'kappa_carbide_fraction'));
      if (v === null) return null;
      return v >= 0 && v <= 100;
    },
  },
  {
    name: '减重率应在 0-100% 区间',
    test: (r) => {
      const v = firstNumber(pick(r, 'weight_reduction'));
      if (v === null) return null;
      return v >= 0 && v <= 100;
    },
  },
  {
    name: '抗拉强度 >2000MPa 与伸长率 >50% 不应同时出现',
    test: (r) => {
      const t = firstNumber(pick(r, 'tensile_strength', 'tensileStrength'));
      const e = firstNumber(pick(r, 'elongation', 'elongation_percent'));
      if (t === null || e === null) return null;
      return !(t > 2000 && e > 50);
    },
  },
  {
    name: '固溶温度应在 400-1400℃ 合理区间',
    test: (r) => {
      const v = firstNumber(pick(r, 'solution_treatment_temp', 'solutionTemp', 'solution_temperature'));
      if (v === null) return null;
      return v >= 400 && v <= 1400;
    },
  },
  {
    name: '时效温度不应高于固溶温度',
    test: (r) => {
      const s = firstNumber(pick(r, 'solution_treatment_temp', 'solutionTemp'));
      const a = firstNumber(pick(r, 'aging_temp', 'agingTemp'));
      if (s === null || a === null) return null;
      return a <= s;
    },
  },
];

function evalReasonability(records: Record<string, any>[]): {
  score: number | null;
  evaluated: number;
  violations: JevIssue[];
} {
  const violations: JevIssue[] = [];
  let evaluated = 0;

  for (const record of records) {
    for (const rule of CROSS_RULES) {
      const r = rule.test(record);
      if (r === null) continue;
      evaluated++;
      if (!r) {
        violations.push({
          type: 'rule_violation',
          detail: `合理性规则未通过：${rule.name}`,
        });
      }
    }
  }

  if (evaluated === 0) return { score: null, evaluated, violations };
  const rate = violations.length / evaluated;
  return { score: clamp100(100 - rate * 100 * 5), evaluated, violations };
}

// ================================================================
// 主流程
// ================================================================

export async function computeJev(taskId: string): Promise<JevResult> {
  const [task] = await db.select().from(extractionTasks).where(eq(extractionTasks.id, taskId));
  if (!task) throw new Error(`任务不存在: ${taskId}`);

  const [comp] = await db.select().from(comparisonResults).where(eq(comparisonResults.taskId, taskId));

  let records: Record<string, any>[] = [];
  let diffs: any[] = [];
  if (comp?.finalJson) {
    try {
      const parsed = JSON.parse(comp.finalJson);
      records = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      /* 忽略 */
    }
  }
  if (comp?.resultJson) {
    try {
      const parsed = JSON.parse(comp.resultJson);
      diffs = Array.isArray(parsed?.diffs) ? parsed.diffs : [];
    } catch {
      /* 忽略 */
    }
  }

  const issues: JevIssue[] = [];
  const metrics: Record<string, unknown> = {};
  const partialDims: string[] = [];
  const scores: JevScores = {
    completeness: null,
    accuracy: null,
    consistency: null,
    traceability: null,
    reasonability: null,
  };

  // ---------- 字段槽统计 ----------
  let dataFieldSlots = 0;
  for (const record of records) {
    for (const [key, value] of Object.entries(record)) {
      if (isDataField(key) && !isEmptyValue(value)) dataFieldSlots++;
    }
  }
  metrics.recordCount = records.length;
  metrics.dataFieldSlots = dataFieldSlots;

  // 无有效数据：模型判定该文献不含可提取的材料数据（比对阶段产出空数组）
  // 这类任务的低分不代表提取质量差，单独标记以便门控按「有数据子集」统计
  if (records.length === 0) {
    metrics.noData = true;
    issues.push({
      type: 'no_data_extracted',
      detail: '模型未提取到任何材料数据（文献本身不含目标领域数据），不参与「有数据子集」达标率统计',
    });
  }

  // ---------- 可追溯性 ----------
  const traces = await db
    .select({ recordId: fieldTraces.recordId, field: fieldTraces.field, method: fieldTraces.method })
    .from(fieldTraces)
    .where(eq(fieldTraces.taskId, taskId));
  const blocks = await db
    .select({ id: ocrBlocks.id })
    .from(ocrBlocks)
    .where(eq(ocrBlocks.taskId, taskId))
    .limit(1);
  const hasBlocks = blocks.length > 0;

  if (!hasBlocks) {
    partialDims.push('traceability');
    issues.push({
      type: 'no_block_data',
      detail: '该任务无 OCR 块级数据（待块级回填），可追溯性暂不计分',
    });
  } else if (dataFieldSlots === 0) {
    partialDims.push('traceability');
  } else {
    const anchored = traces.length;
    const strong = traces.filter((t) => t.method === 'table' || t.method === 'labeled' || t.method === 'exact').length;
    scores.traceability = clamp100((anchored / dataFieldSlots) * 100);
    metrics.traceability = { anchored, strong, dataFieldSlots };
    if (scores.traceability < 60) {
      issues.push({
        type: 'low_traceability',
        detail: `字段锚点覆盖率仅 ${scores.traceability}%（${anchored}/${dataFieldSlots}）`,
      });
    }
  }

  // ---------- 一致性（分歧率 + 仲裁降级率）----------
  {
    const fallbackCount = diffs.filter((d: any) => d?.fallback).length;
    const conflictRate = dataFieldSlots > 0 ? diffs.length / dataFieldSlots : 0;
    const fallbackRate = diffs.length > 0 ? fallbackCount / diffs.length : 0;
    const conflictPenalty = Math.min(60, conflictRate * 600);
    const fallbackPenalty = Math.min(40, fallbackRate * 40);
    scores.consistency = clamp100(100 - conflictPenalty - fallbackPenalty);
    metrics.consistency = { diffs: diffs.length, fallbackCount, conflictRate, fallbackRate };
    if (fallbackCount > 0) {
      issues.push({
        type: 'arbitration_fallback',
        detail: `${fallbackCount}/${diffs.length} 个差异字段仲裁降级，未真正经过 Model C 判定`,
      });
    }
  }

  // ---------- 完整性 ----------
  {
    const [chain] = await db.select().from(preChains).where(eq(preChains.taskId, taskId));
    let chainTypes: string[] = [];
    if (chain?.chainJson) {
      try {
        const parsed = JSON.parse(chain.chainJson);
        const nodes = Array.isArray(parsed?.nodes) ? parsed.nodes : [];
        chainTypes = [...new Set(nodes.map((n: any) => n?.type).filter(Boolean))] as string[];
      } catch {
        /* 忽略 */
      }
    }

    if (chainTypes.length > 0) {
      const present = REQUIRED_CHAIN_TYPES.filter((t) => chainTypes.includes(t));
      scores.completeness = clamp100((present.length / REQUIRED_CHAIN_TYPES.length) * 100);
      metrics.completeness = { source: 'pre_chain', present, required: REQUIRED_CHAIN_TYPES.length };
      const missing = REQUIRED_CHAIN_TYPES.filter((t) => !chainTypes.includes(t));
      if (missing.length) {
        issues.push({ type: 'missing_node', detail: `前置链路缺失节点类型: ${missing.join(', ')}` });
      }
    } else {
      // 降级口径：四要素是否有数据支撑（成分 / 工艺 / 结构 / 性能）
      partialDims.push('completeness');

      // 由字段设置构建「归一字段名 → 四面体要素」
      const fieldElement = new Map<string, Element>();
      if (task.fieldConfigId) {
        const [cfg] = await db
          .select({ fields: fieldConfigs.fields })
          .from(fieldConfigs)
          .where(eq(fieldConfigs.id, task.fieldConfigId));
        if (cfg?.fields) {
          try {
            const arr = JSON.parse(cfg.fields) as any[];
            for (const f of arr) {
              const name = typeof f === 'string' ? f : f?.name;
              const category = typeof f === 'object' ? f?.category : undefined;
              if (!name) continue;
              const el = category ? CATEGORY_ELEMENT[category] : undefined;
              if (el) fieldElement.set(normKey(name), el);
            }
          } catch {
            /* 忽略 */
          }
        }
      }

      // 反向映射：归一字段名 → 类别名（用于 present 的类别口径统计）
      const present = new Set<Element>();
      const elementKeys: Record<Element, string[]> = {
        composition: [],
        process: [],
        structure: [],
        property: [],
      };
      for (const record of records) {
        for (const [key, value] of Object.entries(record)) {
          if (!isDataField(key) || isEmptyValue(value)) continue;
          const el = fieldElement.get(normKey(key));
          if (el) {
            present.add(el);
            elementKeys[el].push(key);
          }
        }
      }

      if (fieldElement.size > 0) {
        scores.completeness = clamp100((present.size / ELEMENTS.length) * 100);
        const missing = ELEMENTS.filter((e) => !present.has(e));
        metrics.completeness = {
          source: 'tetrahedron_fallback',
          present: [...present],
          missing,
          configFieldCount: fieldElement.size,
          elementKeys,
        };
        if (missing.length) {
          issues.push({
            type: 'missing_element',
            detail: `材料学四面体缺失要素: ${missing.join(', ')}`,
          });
        }
      }
      issues.push({
        type: 'missing_pre_chain',
        detail: '无前置链路，完整性降级为「四要素覆盖率」计算（partial）',
      });
    }
  }

  // ---------- 准确性 ----------
  {
    const acc = evalAccuracy(records);
    scores.accuracy = acc.score;
    metrics.accuracy = { checked: acc.checked, violations: acc.violations.length };
    if (acc.score === null) partialDims.push('accuracy');
    else issues.push(...acc.violations.slice(0, 20));
  }

  // ---------- 合理性 ----------
  {
    const rea = evalReasonability(records);
    scores.reasonability = rea.score;
    metrics.reasonability = { evaluated: rea.evaluated, violations: rea.violations.length };
    if (rea.score === null) partialDims.push('reasonability');
    else issues.push(...rea.violations.slice(0, 20));
  }

  // ---------- 加权总分（仅对可算维度归一）----------
  let weightSum = 0;
  let weighted = 0;
  const weightsUsed: Record<string, number> = {};
  (Object.keys(WEIGHTS) as Array<keyof JevScores>).forEach((dim) => {
    const s = scores[dim];
    if (s === null) return;
    weightSum += WEIGHTS[dim];
    weighted += WEIGHTS[dim] * s;
    weightsUsed[dim] = WEIGHTS[dim];
  });
  const totalScore = weightSum > 0 ? Math.round(weighted / weightSum) : 0;
  const lowConfidence = weightSum < LOW_CONFIDENCE_WEIGHT;
  if (lowConfidence) {
    issues.push({
      type: 'low_confidence',
      detail: `可算维度权重仅 ${weightSum.toFixed(2)}（低于 ${LOW_CONFIDENCE_WEIGHT}），总分与分级可靠性不足`,
    });
  }

  return {
    taskId,
    fileId: task.fileId || task.id,
    taskTitle: task.title,
    scores,
    partialDims,
    weightsUsed,
    totalScore,
    grade: gradeOf(totalScore),
    lowConfidence,
    issues,
    metrics,
  };
}

/** 计算并落库（jev_checks 按 fileId 覆盖更新） */
export async function runJevCheck(taskId: string): Promise<JevResult> {
  const result = await computeJev(taskId);
  const existing = await db.select().from(jevChecks).where(eq(jevChecks.fileId, result.fileId));

  const payload = {
    scoresJson: JSON.stringify({
      ...result.scores,
      partialDims: result.partialDims,
      weightsUsed: result.weightsUsed,
      lowConfidence: result.lowConfidence,
      noData: result.metrics?.noData === true,
    }),
    totalScore: result.totalScore,
    grade: result.grade,
    issuesJson: JSON.stringify({ issues: result.issues, metrics: result.metrics, taskId: result.taskId }),
  };

  if (existing.length > 0) {
    await db.update(jevChecks).set(payload).where(eq(jevChecks.fileId, result.fileId));
  } else {
    await db.insert(jevChecks).values({ id: uuidv4(), fileId: result.fileId, ...payload });
  }

  logger.info(
    `[JEV] taskId=${taskId} 总分=${result.totalScore} 分级=${result.grade} ` +
      `可算维度=${Object.keys(result.weightsUsed).join(',')} partial=${result.partialDims.join(',') || '无'}`
  );
  return result;
}

/** 查询已落库的 JEV 结果 */
export async function getJevCheck(fileId: string) {
  const [row] = await db.select().from(jevChecks).where(eq(jevChecks.fileId, fileId));
  if (!row) return null;
  let scores: any = {};
  let issues: any = {};
  try {
    scores = JSON.parse(row.scoresJson);
  } catch {
    /* 忽略 */
  }
  try {
    issues = JSON.parse(row.issuesJson || '{}');
  } catch {
    /* 忽略 */
  }
  return {
    id: row.id,
    fileId: row.fileId,
    scores: {
      completeness: scores.completeness ?? null,
      accuracy: scores.accuracy ?? null,
      consistency: scores.consistency ?? null,
      traceability: scores.traceability ?? null,
      reasonability: scores.reasonability ?? null,
    },
    partialDims: scores.partialDims || [],
    weightsUsed: scores.weightsUsed || {},
    lowConfidence: scores.lowConfidence === true,
    noData: scores.noData === true,
    totalScore: row.totalScore,
    grade: row.grade,
    issues: issues.issues || [],
    metrics: issues.metrics || {},
    taskId: issues.taskId,
    createdAt: row.createdAt,
  };
}