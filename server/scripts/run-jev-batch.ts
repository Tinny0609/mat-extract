/**
 * JEV 批量评判脚本（零 LLM、零 OCR 成本）
 *
 * 用法：
 *   npx tsx scripts/run-jev-batch.ts [--limit=N] [--config=<字段设置名>] [--no-persist]
 *
 * 输出：总体与分字段设置的分级分布、五维均分、partial 维度占比；
 *       报告落盘 data/jev-report-<时间戳>.json
 */

import Database from 'better-sqlite3';
import * as path from 'path';
import * as fs from 'fs';
import { runJevCheck, computeJev, type JevResult } from '../src/services/jevService';

const DB_PATH = path.join(__dirname, '..', 'data', 'mat-extract.db');

const argv = process.argv.slice(2);
const getArg = (name: string): string | undefined => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : undefined;
};
const LIMIT = getArg('limit') ? Number(getArg('limit')) : 0;
const CONFIG_NAME = getArg('config');
const PERSIST = !argv.includes('--no-persist');

const db = new Database(DB_PATH, { readonly: true });

let where = 'WHERE c.final_json IS NOT NULL';
const params: any[] = [];
if (CONFIG_NAME) {
  where += ' AND f.name = ?';
  params.push(CONFIG_NAME);
}
const sql =
  `SELECT t.id AS taskId, COALESCE(f.name,'(未绑定)') AS cfg
     FROM extraction_tasks t
     JOIN comparison_results c ON c.task_id = t.id
     LEFT JOIN field_configs f ON f.id = t.field_config_id
     ${where}
     ORDER BY t.created_at DESC` + (LIMIT > 0 ? ` LIMIT ${LIMIT}` : '');
const tasks = db.prepare(sql).all(...params) as Array<{ taskId: string; cfg: string }>;
db.close();

console.log(
  `==== JEV 批量评判（${PERSIST ? '落库' : '仅计算'}）任务数=${tasks.length}` +
    (CONFIG_NAME ? ` 字段设置=${CONFIG_NAME}` : '') +
    (LIMIT ? ` limit=${LIMIT}` : '') +
    ' ====\n'
);

type Dim = 'completeness' | 'accuracy' | 'consistency' | 'traceability' | 'reasonability';
const DIMS: Dim[] = ['completeness', 'accuracy', 'consistency', 'traceability', 'reasonability'];

interface Agg {
  tasks: number;
  grades: Record<string, number>;
  /** 仅统计非低置信任务的等级分布 */
  hiGrades: Record<string, number>;
  hiTasks: number;
  lowConfidence: number;
  /** 无有效提取数据的任务（final_json 为空 / 模型判定无可提取数据） */
  noDataTasks: number;
  /** 有有效提取数据的任务 */
  dataTasks: number;
  dataGrades: Record<string, number>;
  dimSum: Record<Dim, number>;
  dimCount: Record<Dim, number>;
  partialCount: Record<string, number>;
  failed: number;
}
const emptyAgg = (): Agg => ({
  tasks: 0,
  grades: { A: 0, B: 0, C: 0, D: 0 },
  hiGrades: { A: 0, B: 0, C: 0, D: 0 },
  hiTasks: 0,
  lowConfidence: 0,
  noDataTasks: 0,
  dataTasks: 0,
  dataGrades: { A: 0, B: 0, C: 0, D: 0 },
  dimSum: { completeness: 0, accuracy: 0, consistency: 0, traceability: 0, reasonability: 0 },
  dimCount: { completeness: 0, accuracy: 0, consistency: 0, traceability: 0, reasonability: 0 },
  partialCount: {},
  failed: 0,
});

const overall = emptyAgg();
const byConfig = new Map<string, Agg>();
const issueTypes: Record<string, number> = {};
const samples: Array<{ taskId: string; cfg: string; totalScore: number; grade: string; scores: any; partialDims: string[] }> = [];

async function main() {
  const t0 = Date.now();
  for (let i = 0; i < tasks.length; i++) {
  const { taskId, cfg } = tasks[i];
  let r: JevResult;
  try {
    r = PERSIST ? await runJevCheck(taskId) : await computeJev(taskId);
  } catch (err: any) {
    overall.failed++;
    console.error(`  [失败] ${taskId}: ${(err as Error)?.message || err}`);
    continue;
  }

  const agg = byConfig.get(cfg) || emptyAgg();
  const recordCount = (r.metrics?.recordCount as number) ?? 0;
  for (const a of [overall, agg]) {
    a.tasks++;
    a.grades[r.grade] = (a.grades[r.grade] || 0) + 1;
    if (recordCount === 0) {
      a.noDataTasks++;
    } else {
      a.dataTasks++;
      a.dataGrades[r.grade] = (a.dataGrades[r.grade] || 0) + 1;
    }
    if (r.lowConfidence) {
      a.lowConfidence++;
    } else {
      a.hiTasks++;
      a.hiGrades[r.grade] = (a.hiGrades[r.grade] || 0) + 1;
    }
    for (const d of DIMS) {
      const s = r.scores[d];
      if (s !== null) {
        a.dimSum[d] += s;
        a.dimCount[d]++;
      }
    }
    for (const p of r.partialDims) a.partialCount[p] = (a.partialCount[p] || 0) + 1;
  }
  byConfig.set(cfg, agg);

  for (const issue of r.issues) issueTypes[issue.type] = (issueTypes[issue.type] || 0) + 1;
  if (samples.length < 5) {
    samples.push({
      taskId,
      cfg,
      totalScore: r.totalScore,
      grade: r.grade,
      scores: r.scores,
      partialDims: r.partialDims,
    });
  }

  if ((i + 1) % 500 === 0) {
    console.log(`  进度 ${i + 1}/${tasks.length}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
  }

  const pct = (n: number, total: number) => (total > 0 ? ((n / total) * 100).toFixed(1) + '%' : '-');

  function printAgg(label: string, a: Agg) {
    const avg = (d: Dim) => (a.dimCount[d] > 0 ? (a.dimSum[d] / a.dimCount[d]).toFixed(1) : 'n/a');
    console.log(`\n[${label}] 任务数 ${a.tasks}（失败 ${a.failed}）`);
    console.log(
      `  分级: A=${a.grades.A}(${pct(a.grades.A, a.tasks)}) B=${a.grades.B}(${pct(a.grades.B, a.tasks)}) ` +
        `C=${a.grades.C}(${pct(a.grades.C, a.tasks)}) D=${a.grades.D}(${pct(a.grades.D, a.tasks)})`
    );
    const bPlus = (a.grades.A + a.grades.B) / (a.tasks || 1);
    console.log(`  B级及以上占比（全量）: ${(bPlus * 100).toFixed(1)}%`);
    console.log(
      `  无数据任务: ${a.noDataTasks}(${pct(a.noDataTasks, a.tasks)}) | 有数据任务: ${a.dataTasks}(${pct(a.dataTasks, a.tasks)})`
    );
    if (a.dataTasks > 0) {
      const dBPlus = (a.dataGrades.A + a.dataGrades.B) / a.dataTasks;
      console.log(
        `  有数据子集(${a.dataTasks} 个): A=${a.dataGrades.A} B=${a.dataGrades.B} C=${a.dataGrades.C} D=${a.dataGrades.D} ` +
          `→ B级及以上 ${(dBPlus * 100).toFixed(1)}%`
      );
    }
    console.log(`  低置信任务: ${a.lowConfidence}(${pct(a.lowConfidence, a.tasks)})`);
    if (a.hiTasks > 0) {
      const hiBPlus = (a.hiGrades.A + a.hiGrades.B) / a.hiTasks;
      console.log(
        `  高置信子集(${a.hiTasks} 个): A=${a.hiGrades.A} B=${a.hiGrades.B} C=${a.hiGrades.C} D=${a.hiGrades.D} ` +
          `→ B级及以上 ${(hiBPlus * 100).toFixed(1)}%`
      );
    }
    console.log(
      `  五维均分: 完整性 ${avg('completeness')} / 准确性 ${avg('accuracy')} / 一致性 ${avg('consistency')} / ` +
        `可追溯性 ${avg('traceability')} / 合理性 ${avg('reasonability')}`
    );
    const partial = Object.entries(a.partialCount)
      .map(([k, v]) => `${k}=${v}(${pct(v, a.tasks)})`)
      .join(', ');
    if (partial) console.log(`  partial 维度: ${partial}`);
  }

  printAgg('总体', overall);
  for (const [cfg, a] of [...byConfig.entries()].sort((x, y) => y[1].tasks - x[1].tasks)) {
    printAgg(cfg, a);
  }

  console.log('\n==== 问题类型分布 ====');
  for (const [t, c] of Object.entries(issueTypes).sort((a, b) => b[1] - a[1]).slice(0, 12)) {
    console.log(`  ${t}: ${c}`);
  }

  console.log('\n==== 样本 ====');
  for (const s of samples) {
    console.log(
      `  ${s.cfg} ${s.taskId.slice(0, 8)} 总分=${s.totalScore} 分级=${s.grade} ` +
        `partial=[${s.partialDims.join(',')}] scores=${JSON.stringify(s.scores)}`
    );
  }

  const ts = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const reportPath = path.join(__dirname, '..', 'data', `jev-report-${ts}.json`);
  fs.writeFileSync(
    reportPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        persisted: PERSIST,
        limit: LIMIT || null,
        configFilter: CONFIG_NAME || null,
        overall,
        byConfig: Object.fromEntries(byConfig),
        issueTypes,
        samples,
        elapsedSec: (Date.now() - t0) / 1000,
      },
      null,
      2
    ),
    'utf-8'
  );
  console.log(`\n报告已写入: ${reportPath}`);
  console.log(`耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main();