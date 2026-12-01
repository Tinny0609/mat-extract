/**
 * 临时探针：F4a 别名自动归一可覆盖范围 + F4c 污染数据形态
 */
import Database from 'better-sqlite3';
import * as path from 'path';
import * as fs from 'fs';

const db = new Database(path.join(__dirname, '..', 'data', 'mat-extract.db'), { readonly: true });
const reportPath = path.join(__dirname, '..', 'data', 'field-label-coverage-report.json');
const rep = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));

const norm = (s: string) => s.toLowerCase().replace(/[_\s\-.]/g, '');

const configs = db
  .prepare('SELECT id, name, fields FROM field_configs')
  .all() as Array<{ id: string; name: string; fields: string }>;

console.log('=========== F4a：别名自动归一面 ===========');
for (const c of configs) {
  const cfgFields = (JSON.parse(c.fields) as any[])
    .filter((f) => f && typeof f === 'object')
    .map((f) => f.name as string);
  const normIndex = new Map<string, string>();
  cfgFields.forEach((f) => normIndex.set(norm(f), f));

  const r = rep.report.find((x: any) => x.config === c.name);
  if (!r) continue;
  const systemic = (r.uncovered as string[])
    .map((l: string) => l.split('\t'))
    .filter((p: string[]) => Number(p[1]) >= 2)
    .map((p: string[]) => p[0]);

  const auto: string[] = [];
  const needAlias: string[] = [];
  for (const k of systemic) {
    if (normIndex.has(norm(k))) auto.push(`${k}→${normIndex.get(norm(k))}`);
    else needAlias.push(k);
  }
  console.log(`\n[${c.name}] 系统性未覆盖 ${systemic.length} → 自动归一 ${auto.length}｜需显式同义词 ${needAlias.length}`);
  console.log('  自动归一: ' + (auto.join(', ') || '无'));
  console.log('  需显式同义词: ' + (needAlias.join(', ') || '无'));
}

console.log('\n\n=========== F4c：污染数据形态 ===========');
const SUSPECT = ['msg', 'code', 'error', 'finishReason', '@type', 'role', 'content', 'parameters', 'statusCode', 'errMsg', '/error', 'isOver', 'thinking', 'isEnd', 'answer'];
const rows = db
  .prepare(
    `SELECT t.title, f.name AS cfg, c.final_json AS fj
       FROM extraction_tasks t
       JOIN comparison_results c ON c.task_id = t.id
       JOIN field_configs f ON f.id = t.field_config_id
      WHERE c.final_json IS NOT NULL`
  )
  .all() as any[];

const samples: Record<string, any[]> = {};
for (const row of rows) {
  let list: any[] = [];
  try {
    const fj = JSON.parse(row.fj);
    list = Array.isArray(fj) ? fj : [fj];
  } catch {
    continue;
  }
  for (const rec of list) {
    if (!rec || typeof rec !== 'object') continue;
    const hit = Object.keys(rec).filter((k) => SUSPECT.includes(k));
    if (hit.length >= 2) {
      samples[row.cfg] = samples[row.cfg] || [];
      if (samples[row.cfg].length < 2) {
        samples[row.cfg].push({
          title: row.title,
          suspectKeys: hit,
          totalKeys: Object.keys(rec).length,
          preview: JSON.stringify(rec).slice(0, 600),
        });
      }
    }
  }
}
for (const [cfg, list] of Object.entries(samples)) {
  console.log(`\n[${cfg}]`);
  for (const s of list) {
    console.log(`  任务=${s.title} 命中可疑key=${s.suspectKeys.join(',')} 总key数=${s.totalKeys}`);
    console.log(`  预览: ${s.preview}`);
  }
}
db.close();