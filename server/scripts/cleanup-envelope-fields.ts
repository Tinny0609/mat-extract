/**
 * 存量清理：剔除模型包字段与「无有效数据」记录
 *
 * 处理范围：
 *   1. comparison_results.final_json —— 逐记录剔除模型包字段；剔除「无有效数据」记录
 *   2. material_records.extra_data   —— 剔除模型包字段；「无有效数据」记录整行删除
 *      （同时删除其 field_traces 锚点，避免悬空）
 *
 * 安全：执行前把受影响的行完整备份到 data/cleanup-backup-<时间戳>.json
 * 幂等：可重复执行；第二次执行变更数为 0
 *
 * 用法：npx tsx scripts/cleanup-envelope-fields.ts [--dry-run]
 */

import Database from 'better-sqlite3';
import * as path from 'path';
import * as fs from 'fs';
import { LLM_ENVELOPE_KEYS, isNoDataRecord, sanitizeRecords } from '../src/utils/recordSanitize';

const DB_PATH = path.join(__dirname, '..', 'data', 'mat-extract.db');
const DRY_RUN = process.argv.includes('--dry-run');

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

console.log(`==== 存量清理（模型包字段 + 无有效数据记录）${DRY_RUN ? '【试运行】' : ''} ====\n`);

const backup: Array<{ table: string; id: string; before: string }> = [];

// ---------- 1. comparison_results.final_json ----------
const compRows = db
  .prepare('SELECT id, task_id, final_json FROM comparison_results WHERE final_json IS NOT NULL')
  .all() as Array<{ id: string; task_id: string; final_json: string }>;

let compChanged = 0;
let compDroppedRecords = 0;
let compStrippedFields = 0;
const strippedKeyCount: Record<string, number> = {};
const updateComp = db.prepare('UPDATE comparison_results SET final_json = ? WHERE id = ?');

for (const row of compRows) {
  let records: any[] = [];
  try {
    const parsed = JSON.parse(row.final_json);
    records = Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    continue;
  }

  const res = sanitizeRecords(records);
  const changed =
    res.droppedNoData > 0 || JSON.stringify(res.records) !== JSON.stringify(records);
  if (!changed) continue;

  compChanged++;
  compDroppedRecords += res.droppedNoData;
  for (const [k, c] of Object.entries(res.strippedKeys)) {
    strippedKeyCount[k] = (strippedKeyCount[k] || 0) + c;
    compStrippedFields += c;
  }

  backup.push({ table: 'comparison_results', id: row.id, before: row.final_json });
  if (!DRY_RUN) updateComp.run(JSON.stringify(res.records), row.id);
}

console.log('[1/2] comparison_results.final_json');
console.log(`  扫描 ${compRows.length} 行，需变更 ${compChanged} 行`);
console.log(
  `  剔除「无有效数据」记录 ${compDroppedRecords} 条，剔除模型包字段 ${compStrippedFields} 处`
);
const topKeys = Object.entries(strippedKeyCount)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 15)
  .map(([k, c]) => `${k}(${c})`)
  .join(', ');
if (topKeys) console.log(`  高频剔除字段: ${topKeys}`);

// ---------- 2. material_records.extra_data ----------
const mrRows = db
  .prepare('SELECT id, task_id, extra_data FROM material_records WHERE extra_data IS NOT NULL')
  .all() as Array<{ id: string; task_id: string; extra_data: string }>;

let mrStrippedRows = 0;
let mrStrippedFields = 0;
let mrDeleted = 0;
const updateMr = db.prepare('UPDATE material_records SET extra_data = ? WHERE id = ?');
const deleteMr = db.prepare('DELETE FROM material_records WHERE id = ?');
const deleteTrace = db.prepare('DELETE FROM field_traces WHERE record_id = ?');

for (const row of mrRows) {
  let rec: any;
  try {
    rec = JSON.parse(row.extra_data);
  } catch {
    continue;
  }
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;

  if (isNoDataRecord(rec)) {
    mrDeleted++;
    backup.push({ table: 'material_records', id: row.id, before: row.extra_data });
    if (!DRY_RUN) {
      deleteTrace.run(row.id);
      deleteMr.run(row.id);
    }
    continue;
  }

  const cleaned: Record<string, any> = {};
  let hit = 0;
  for (const [k, v] of Object.entries(rec)) {
    if (LLM_ENVELOPE_KEYS.has(k)) {
      hit++;
      continue;
    }
    cleaned[k] = v;
  }
  if (hit > 0) {
    mrStrippedRows++;
    mrStrippedFields += hit;
    backup.push({ table: 'material_records', id: row.id, before: row.extra_data });
    if (!DRY_RUN) updateMr.run(JSON.stringify(cleaned), row.id);
  }
}

console.log('\n[2/2] material_records.extra_data');
console.log(
  `  扫描 ${mrRows.length} 行，剔除字段 ${mrStrippedRows} 行 / ${mrStrippedFields} 处`
);
console.log(`  删除「无有效数据」材料记录 ${mrDeleted} 条（含其溯源锚点）`);

// ---------- 备份 ----------
if (backup.length) {
  const ts = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const backupPath = path.join(__dirname, '..', 'data', `cleanup-backup-${ts}.json`);
  if (!DRY_RUN) {
    fs.writeFileSync(backupPath, JSON.stringify(backup, null, 2), 'utf-8');
    console.log(`\n备份已写入: ${backupPath}（${backup.length} 行）`);
  } else {
    console.log(`\n【试运行】预计备份 ${backup.length} 行（未写盘）`);
  }
} else {
  console.log('\n无变更，未生成备份');
}

db.close();
console.log(`\n==== 完成${DRY_RUN ? '（试运行，未写库）' : ''} ====`);