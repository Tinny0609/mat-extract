/**
 * 阶段3：模型对比评分（五维）
 *
 * 权重：有效性 20% / 完整性 25% / 准确性 30% / 一致性 15% / 效率 10%
 *
 * 口径说明：
 *  - 完整性：改为「核心字段覆盖率」= 化学成分(24) + 力学性能(14) + 牌号(1) = 39 个核心字段的非空率
 *    （原口径用全部 110 字段作分母，其中工艺/氢相关等字段对本批文献不适用，导致全员 13~19% 且区分度失真）
 *  - 准确性：仅针对金标准 (牌号, 元素) 对；额外提取单独统计不计入 F1
 *  - 一致性：同一模型对同样本跑两遍（raw vs raw-r2）的牌号 Jaccard + 元素值一致率
 */
import * as fs from 'fs';
import * as path from 'path';
import Database from 'better-sqlite3';
import { mergeBatchResults } from '../src/utils/batch';

const DIR = 'D:/TRAE/mat-extract/server/data/model-comparison/20261008030606';
const RAW_DIR = path.join(DIR, 'raw');
const RAW_R2_DIR = path.join(DIR, 'raw-r2');
const GOLD = 'D:/TRAE/mat-extract/server/data/gold-standard/gold-standard.json';
const OUT = path.join(DIR, 'scoring.json');

const WEIGHTS = { validity: 0.2, completeness: 0.25, accuracy: 0.3, consistency: 0.15, efficiency: 0.1 };

// ============ 工具 ============
const normGrade = (g: any) =>
  String(g ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[＃]/g, '#')
    .replace(/号$/, '#');

const isBlank = (v: any) =>
  v === null || v === undefined || String(v).trim() === '' || String(v).trim() === 'null';

function toNum(v: any): number {
  if (typeof v === 'number') return v;
  const m = String(v ?? '').match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : NaN;
}

function numMatch(modelVal: any, gold: any): boolean {
  if (gold.kind === 'bal') return /余量|bal|balance/i.test(String(modelVal ?? ''));
  const mv = toNum(modelVal);
  if (!isFinite(mv)) return false;
  const tol = (x: number) => Math.max(Math.abs(x) * 0.1, 0.005);
  if (gold.kind === 'exact') return Math.abs(mv - gold.value) <= tol(gold.value);
  if (gold.kind === 'max') return mv <= gold.value + tol(gold.value);
  if (gold.kind === 'min') return mv >= gold.value - tol(gold.value);
  if (gold.kind === 'range') return mv >= gold.min - tol(gold.min) && mv <= gold.max + tol(gold.max);
  return false;
}

// ============ 0. 字段集与核心字段 ============
const _db = new Database('D:/TRAE/mat-extract/server/data/mat-extract.db', { readonly: true });
const _fc = _db.prepare("SELECT fields FROM field_configs WHERE name='抗氢钢文献数据字段集'").get() as any;
_db.close();
const FIELD_LIST: any[] = JSON.parse(_fc.fields);
const FIELD_TOTAL = FIELD_LIST.length;
const FIELD_SET = new Set<string>(FIELD_LIST.map((f: any) => (typeof f === 'string' ? f : f.name)));

const CORE_CATEGORIES = ['化学成分', '力学性能'];
const CORE_FIELDS = FIELD_LIST.filter(
  (f: any) => typeof f === 'object' && CORE_CATEGORIES.includes(f.category)
).map((f: any) => f.name);
CORE_FIELDS.push('gradeName');
const CORE_SET = new Set<string>(CORE_FIELDS);

const isComparableElement = (el: string) => FIELD_SET.has(el);

// ============ 1. 金标准 ============
const gold: any = JSON.parse(fs.readFileSync(GOLD, 'utf8'));

// ============ 2. 载入实验输出 ============
interface ModelSample {
  model: string;
  taskId: string;
  band: string;
  okBatches: number;
  totalBatches: number;
  records: any[];
  elapsedMs: number;
  outTok: number;
  inTok: number;
}

function loadDir(dir: string): ModelSample[] {
  if (!fs.existsSync(dir)) return [];
  const out: ModelSample[] = [];
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('summary'))) {
    const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const batchRecords = (p.batches || []).map((b: any) => b.records || []);
    out.push({
      model: p.model,
      taskId: p.taskId,
      band: p.band,
      okBatches: (p.batches || []).filter((b: any) => b.ok).length,
      totalBatches: p.batchCount,
      records: mergeBatchResults(batchRecords, 'by_condition'),
      elapsedMs: p.elapsedMs,
      outTok: p.totalCompletionTokens,
      inTok: p.totalPromptTokens,
    });
  }
  return out;
}

const data = loadDir(RAW_DIR);
const dataR2 = loadDir(RAW_R2_DIR);
console.log(`载入第一遍 ${data.length} 个产物；第二遍 ${dataR2.length} 个产物`);
const MODELS = [...new Set(data.map((d) => d.model))];

// ============ 维度 1：有效性 ============
function scoreValidity(model: string) {
  const rows = data.filter((d) => d.model === model);
  const okRate = rows.reduce((s, r) => s + r.okBatches / Math.max(r.totalBatches, 1), 0) / rows.length;
  const nonEmptyRate = rows.filter((r) => r.records.length > 0).length / rows.length;
  return { okRate, nonEmptyRate, score: okRate * 0.5 + nonEmptyRate * 0.5 };
}

// ============ 维度 2：完整性（核心字段覆盖率） ============
function scoreCompleteness(model: string) {
  const rows = data.filter((d) => d.model === model);
  const perSample = rows.map((r) => {
    if (r.records.length === 0) return 0;
    const fills = r.records.map((rec) => {
      let n = 0;
      for (const k of CORE_FIELDS) if (!isBlank(rec[k])) n++;
      return n / CORE_FIELDS.length;
    });
    return fills.reduce((a, b) => a + b, 0) / fills.length;
  });
  return { score: perSample.reduce((a, b) => a + b, 0) / perSample.length, coreFieldCount: CORE_FIELDS.length };
}

// ============ 维度 3：准确性 ============
function scoreAccuracy(model: string) {
  let TP = 0,
    FP = 0,
    FN = 0,
    extra = 0;
  const perSample: any[] = [];

  for (const gs of gold.samples) {
    const row = data.find((d) => d.model === model && d.taskId === gs.taskId);
    if (!row) continue;

    const modelByGrade = new Map<string, any[]>();
    for (const rec of row.records) {
      const g = normGrade(rec.gradeName ?? rec.grade_name ?? rec['牌号']);
      if (!g) continue;
      if (!modelByGrade.has(g)) modelByGrade.set(g, []);
      modelByGrade.get(g)!.push(rec);
    }

    let sTP = 0,
      sFP = 0,
      sFN = 0;
    for (const grade of gs.grades) {
      const gn = normGrade(grade.gradeName);
      const recs = modelByGrade.get(gn) || [];
      for (const el of grade.elements) {
        if (!isComparableElement(el.element)) continue;
        const vals = recs.map((r) => r[el.element]).filter((v) => !isBlank(v));
        if (vals.length === 0) sFN++;
        else if (vals.some((v) => numMatch(v, el))) sTP++;
        else sFP++;
      }
    }

    const extraSet = new Set<string>();
    const goldGradeMap = new Map(gs.grades.map((g: any) => [normGrade(g.gradeName), g]));
    for (const [gn, recs] of modelByGrade) {
      const g: any = goldGradeMap.get(gn);
      for (const r of recs) {
        for (const [k, v] of Object.entries(r)) {
          if (isBlank(v) || !isComparableElement(k)) continue;
          if (!g || !g.elements.find((e: any) => e.element === k)) extraSet.add(`${gn}|${k}`);
        }
      }
    }
    extra += extraSet.size;

    TP += sTP;
    FP += sFP;
    FN += sFN;
    perSample.push({
      taskId: gs.taskId.slice(0, 8),
      TP: sTP,
      FP: sFP,
      FN: sFN,
      extra: extraSet.size,
      P: sTP + sFP > 0 ? sTP / (sTP + sFP) : 0,
      R: sTP + sFN > 0 ? sTP / (sTP + sFN) : 0,
      modelGrades: [...modelByGrade.keys()].slice(0, 12),
    });
  }

  const P = TP + FP > 0 ? TP / (TP + FP) : 0;
  const R = TP + FN > 0 ? TP / (TP + FN) : 0;
  const F1 = P + R > 0 ? (2 * P * R) / (P + R) : 0;
  return { TP, FP, FN, extra, P, R, F1, score: F1, perSample };
}

// ============ 维度 4：一致性 ============
function scoreConsistency(model: string) {
  const rows1 = data.filter((d) => d.model === model);
  const rows2 = dataR2.filter((d) => d.model === model);
  const pairs: [ModelSample, ModelSample][] = [];
  for (const r1 of rows1) {
    const r2 = rows2.find((r) => r.taskId === r1.taskId);
    if (r2) pairs.push([r1, r2]);
  }
  if (pairs.length === 0) return { score: null, note: '无第二遍数据', perSample: [] };

  const perSample: any[] = [];
  for (const [r1, r2] of pairs) {
    const gradesOf = (r: ModelSample) =>
      [...new Set(r.records.map((x) => normGrade(x.gradeName ?? x.grade_name ?? x['牌号'])).filter(Boolean))];
    const g1 = gradesOf(r1);
    const g2 = gradesOf(r2);
    const set1 = new Set(g1);
    const set2 = new Set(g2);
    const inter = [...set1].filter((g) => set2.has(g));
    const union = new Set([...set1, ...set2]);
    const jaccard = union.size > 0 ? inter.length / union.size : 0;

    let same = 0,
      total = 0;
    for (const g of inter) {
      const rec1 = r1.records.find((r) => normGrade(r.gradeName ?? r.grade_name ?? r['牌号']) === g);
      const rec2 = r2.records.find((r) => normGrade(r.gradeName ?? r.grade_name ?? r['牌号']) === g);
      for (const k of FIELD_SET) {
        const v1 = rec1?.[k];
        const v2 = rec2?.[k];
        if (isBlank(v1) && isBlank(v2)) continue;
        total++;
        if (isBlank(v1) !== isBlank(v2)) continue;
        const n1 = toNum(v1);
        const n2 = toNum(v2);
        if (isFinite(n1) && isFinite(n2)) {
          if (Math.abs(n1 - n2) < 1e-6) same++;
        } else if (String(v1).trim() === String(v2).trim()) {
          same++;
        }
      }
    }
    const valueAgree = total > 0 ? same / total : 0;
    perSample.push({
      taskId: r1.taskId.slice(0, 8),
      jaccard,
      valueAgree,
      combined: (jaccard + valueAgree) / 2,
      onlyIn1: [...set1].filter((g) => !set2.has(g)),
      onlyIn2: [...set2].filter((g) => !set1.has(g)),
      comparedValues: total,
    });
  }
  const score = perSample.reduce((a, b) => a + b.combined, 0) / perSample.length;
  return { score, perSample };
}

// ============ 维度 5：效率 ============
function rawEfficiency(model: string) {
  const rows = data.filter((d) => d.model === model);
  return {
    avgMs: rows.reduce((s, r) => s + r.elapsedMs, 0) / rows.length,
    totalOut: rows.reduce((s, r) => s + r.outTok, 0),
  };
}

// ============ 汇总 ============
const effRaw: Record<string, any> = {};
for (const m of MODELS) effRaw[m] = rawEfficiency(m);
const fastest = Math.min(...MODELS.map((m) => effRaw[m].avgMs));
const minOut = Math.min(...MODELS.map((m) => effRaw[m].totalOut));

const results: any[] = [];
for (const m of MODELS) {
  const v = scoreValidity(m);
  const c = scoreCompleteness(m);
  const a = scoreAccuracy(m);
  const cons = scoreConsistency(m);
  const speedScore = fastest / effRaw[m].avgMs;
  const tokenScore = minOut / effRaw[m].totalOut;
  const e = (speedScore + tokenScore) / 2;

  let total: number;
  let missingDims: string[] = [];
  if (cons.score === null) {
    const available = WEIGHTS.validity + WEIGHTS.completeness + WEIGHTS.accuracy + WEIGHTS.efficiency;
    total =
      (v.score * WEIGHTS.validity +
        c.score * WEIGHTS.completeness +
        a.score * WEIGHTS.accuracy +
        e * WEIGHTS.efficiency) /
      available;
    missingDims = ['consistency'];
  } else {
    total =
      v.score * WEIGHTS.validity +
      c.score * WEIGHTS.completeness +
      a.score * WEIGHTS.accuracy +
      cons.score * WEIGHTS.consistency +
      e * WEIGHTS.efficiency;
  }

  results.push({
    model: m,
    validity: v,
    completeness: c,
    accuracy: a,
    consistency: cons,
    efficiency: { speedScore, tokenScore, avgMs: effRaw[m].avgMs, totalOut: effRaw[m].totalOut, score: e },
    total,
    missingDims,
  });
}
results.sort((x, y) => y.total - x.total);

// ============ 输出 ============
console.log('\n=== 五维评分 ===');
console.log(
  '模型'.padEnd(20) + '有效性  完整性  准确性  一致性  效率    总分'
);
for (const r of results) {
  console.log(
    r.model.padEnd(20) +
      (r.validity.score * 100).toFixed(1).padStart(6) +
      (r.completeness.score * 100).toFixed(1).padStart(8) +
      (r.accuracy.F1 * 100).toFixed(1).padStart(8) +
      (r.consistency.score === null ? '  n/a' : (r.consistency.score * 100).toFixed(1)).padStart(8) +
      (r.efficiency.score * 100).toFixed(1).padStart(8) +
      (r.total * 100).toFixed(2).padStart(9) +
      (r.missingDims.length ? '  (缺:' + r.missingDims.join(',') + ',已归一化)' : '')
  );
}

console.log('\n=== 完整性明细（核心字段 %d 个：化学成分+力学性能+牌号） ===', CORE_FIELDS.length);
for (const r of results) {
  console.log(`${r.model.padEnd(20)} ${(r.completeness.score * 100).toFixed(1)}%`);
}

console.log('\n=== 一致性明细（第一遍 vs 第二遍） ===');
for (const r of results) {
  const c = r.consistency;
  if (c.score === null) {
    console.log(`${r.model.padEnd(20)} n/a (${c.note})`);
    continue;
  }
  console.log(`${r.model.padEnd(20)} 综合=${(c.score * 100).toFixed(1)}%`);
  for (const s of c.perSample) {
    console.log(
      `    ${s.taskId}: 牌号Jaccard=${(s.jaccard * 100).toFixed(0)}% 值一致率=${(s.valueAgree * 100).toFixed(0)}%（比对 ${s.comparedValues} 个值）` +
        (s.onlyIn1.length ? ` 仅第一遍有:[${s.onlyIn1.join(',')}]` : '') +
        (s.onlyIn2.length ? ` 仅第二遍有:[${s.onlyIn2.join(',')}]` : '')
    );
  }
}

console.log('\n=== 准确性明细 ===');
for (const r of results) {
  const a = r.accuracy;
  console.log(
    `${r.model.padEnd(20)} TP=${String(a.TP).padStart(3)} FP=${String(a.FP).padStart(3)} FN=${String(a.FN).padStart(3)} 额外=${String(a.extra).padStart(3)}  P=${(a.P * 100).toFixed(1)}%  R=${(a.R * 100).toFixed(1)}%  F1=${(a.F1 * 100).toFixed(1)}%`
  );
}

console.log('\n=== 效率明细 ===');
for (const r of results) {
  console.log(
    `${r.model.padEnd(20)} 均耗时=${(r.efficiency.avgMs / 1000).toFixed(1)}s 速度分=${(r.efficiency.speedScore * 100).toFixed(0)} 总输出=${r.efficiency.totalOut} token分=${(r.efficiency.tokenScore * 100).toFixed(0)}`
  );
}

fs.writeFileSync(OUT, JSON.stringify({ results, coreFields: CORE_FIELDS, goldMeta: gold.meta }, null, 2), 'utf8');
console.log(`\n结果已写入: ${OUT}`);