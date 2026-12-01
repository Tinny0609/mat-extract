/**
 * 字段名覆盖率校验（F4）
 *
 * 目标：确认提取结果中出现的每个字段 key 都能解析出中文名，
 *      从而在展示层彻底消除中英混杂。
 *
 * 解析优先级与前端 fieldNormalize.formatFieldLabel 一致：
 *   1. 任务所用「字段设置」的 label
 *   2. 前端 SYSTEM_FIELD_LABELS（系统元数据）
 *   3. 前端 FIELD_LABEL_MAP（历史兼容映射）
 *   4. key 本身已是中文
 *
 * 输出：按字段设置分组的未覆盖字段清单；全部覆盖时打印 ✅。
 */

import Database from 'better-sqlite3';
import * as path from 'path';
import * as fs from 'fs';
import { createFieldKeyResolver } from '../../client/src/utils/fieldAliases';

const DB_PATH = path.join(__dirname, '..', 'data', 'mat-extract.db');
const NORMALIZE_FILE = path.join(__dirname, '..', '..', 'client', 'src', 'utils', 'fieldNormalize.ts');

/** 从 TS 源文件中抽取 const 对象的直接 key */
function extractObjectKeys(source: string, constName: string): Set<string> {
  const keys = new Set<string>();
  const start = source.indexOf(`const ${constName}`);
  if (start === -1) return keys;
  const open = source.indexOf('{', start);
  const end = source.indexOf('\n};', open);
  const body = source.slice(open + 1, end === -1 ? source.length : end);
  for (const line of body.split('\n')) {
    const m = line.match(/^\s{2}([A-Za-z_$][A-Za-z0-9_$]*)\s*:/);
    if (m) keys.add(m[1]);
  }
  return keys;
}

function main() {
  const src = fs.readFileSync(NORMALIZE_FILE, 'utf-8');
  const systemLabels = extractObjectKeys(src, 'SYSTEM_FIELD_LABELS');
  const compatLabels = extractObjectKeys(src, 'FIELD_LABEL_MAP');
  console.log(`系统元数据字段名: ${systemLabels.size} 个 → ${[...systemLabels].join(', ')}`);
  console.log(`兼容映射表键: ${compatLabels.size} 个`);

  const db = new Database(DB_PATH, { readonly: true });
  try {
    // 各字段设置的 label 映射
    const configs = db
      .prepare('SELECT id, name, fields FROM field_configs')
      .all() as Array<{ id: string; name: string; fields: string }>;
    const labelMaps = new Map<string, Map<string, string>>();
    const configNames = new Map<string, string>();
    const resolvers = new Map<string, (key: string) => string>();
    for (const c of configs) {
      const map = new Map<string, string>();
      const names: string[] = [];
      try {
        const arr = JSON.parse(c.fields) as any[];
        for (const f of arr) {
          if (f && typeof f === 'object' && f.name && f.label) {
            map.set(f.name, f.label);
            names.push(f.name);
          }
        }
      } catch {
        /* 忽略解析失败 */
      }
      labelMaps.set(c.id, map);
      configNames.set(c.id, c.name);
      resolvers.set(c.id, createFieldKeyResolver(names));
    }

    // 按字段设置扫数据 key
    const rows = db
      .prepare(
        `SELECT t.field_config_id AS cfgId, c.final_json AS finalJson
           FROM extraction_tasks t
           JOIN comparison_results c ON c.task_id = t.id
          WHERE c.final_json IS NOT NULL`
      )
      .all() as Array<{ cfgId: string | null; finalJson: string }>;

    const keysByConfig = new Map<string, Map<string, number>>();
    for (const r of rows) {
      const cfgId = r.cfgId || '(未绑定字段设置)';
      let map = keysByConfig.get(cfgId);
      if (!map) {
        map = new Map<string, number>();
        keysByConfig.set(cfgId, map);
      }
      const localKeys = new Set<string>();
      try {
        const arr = JSON.parse(r.finalJson);
        const list = Array.isArray(arr) ? arr : [arr];
        for (const rec of list) {
          if (rec && typeof rec === 'object') {
            for (const k of Object.keys(rec)) localKeys.add(k);
            // customFields 展开后的 key 也要校验
            if (rec.customFields && typeof rec.customFields === 'object') {
              for (const k of Object.keys(rec.customFields)) localKeys.add(k);
            }
          }
        }
      } catch {
        /* 忽略 */
      }
      for (const k of localKeys) map.set(k, (map.get(k) || 0) + 1);
    }

    console.log(`\n扫描任务数: ${rows.length}，涉及字段设置 ${keysByConfig.size} 套`);

    let totalKeys = 0;
    let totalUncovered = 0;
    let totalAliasCovered = 0;
    const report: Array<{
      config: string;
      dataKeys: number;
      configLabels: number;
      /** 通过别名归一命中字段设置的数量 */
      aliasCovered: number;
      uncoveredCount: number;
      /** 未覆盖 key 中出现于 ≥2 个任务的（系统性）与仅 1 个任务的（偶发）数量 */
      systemic: number;
      sporadic: number;
      topKeys: string[];
      uncovered: string[];
    }> = [];

    for (const [cfgId, keyCounts] of keysByConfig) {
      const labelMap = labelMaps.get(cfgId);
      const resolve = resolvers.get(cfgId);
      const cfgName = configNames.get(cfgId) || cfgId;
      const uncovered: Array<{ key: string; tasks: number }> = [];
      let aliasCovered = 0;
      for (const [k, cnt] of keyCounts) {
        totalKeys++;
        const direct =
          (labelMap && labelMap.has(k)) ||
          systemLabels.has(k) ||
          compatLabels.has(k) ||
          /[\u4e00-\u9fa5]/.test(k);
        let aliasHit = false;
        if (!direct && resolve) {
          const canonical = resolve(k);
          if (canonical !== k && labelMap?.has(canonical)) aliasHit = true;
        }
        if (aliasHit) aliasCovered++;
        if (!direct && !aliasHit) uncovered.push({ key: k, tasks: cnt });
      }
      totalUncovered += uncovered.length;
      totalAliasCovered += aliasCovered;
      const systemicList = uncovered.filter((u) => u.tasks >= 2).sort((a, b) => b.tasks - a.tasks);
      const sporadicList = uncovered.filter((u) => u.tasks < 2);
      report.push({
        config: cfgName,
        dataKeys: keyCounts.size,
        configLabels: labelMap?.size || 0,
        aliasCovered,
        uncoveredCount: uncovered.length,
        systemic: systemicList.length,
        sporadic: sporadicList.length,
        topKeys: systemicList.slice(0, 20).map((u) => `${u.key}(${u.tasks}篇)`),
        uncovered: uncovered.sort((a, b) => b.tasks - a.tasks).map((u) => `${u.key}\t${u.tasks}`),
      });
    }

    report.sort((a, b) => b.systemic - a.systemic);
    for (const r of report) {
      console.log(
        `\n[${r.config}] 数据字段 ${r.dataKeys} / 字段设置名 ${r.configLabels} / 别名归一命中 ${r.aliasCovered} → 未覆盖 ${r.uncoveredCount}（系统性 ${r.systemic}｜偶发 ${r.sporadic}）`
      );
      if (r.topKeys.length) console.log(`    系统性 TOP: ${r.topKeys.join(', ')}`);
    }

    const reportPath = path.join(__dirname, '..', 'data', 'field-label-coverage-report.json');
    fs.writeFileSync(reportPath, JSON.stringify({ totalKeys, totalUncovered, totalAliasCovered, report }, null, 2), 'utf-8');
    console.log(`\n==== 汇总 ====`);
    console.log(`数据字段 key 总计（含重复计入各配置）: ${totalKeys}`);
    console.log(`别名归一命中: ${totalAliasCovered}`);
    console.log(`未覆盖 key 总计: ${totalUncovered}`);
    console.log(`明细报告: ${reportPath}`);
    if (totalUncovered === 0) console.log('✅ 全部字段均可解析出中文名，无中英混杂');
  } finally {
    db.close();
  }
}

main();