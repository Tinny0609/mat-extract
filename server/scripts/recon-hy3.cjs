const Database = require('better-sqlite3');
const db = new Database('D:/TRAE/mat-extract/server/data/mat-extract.db', { readonly: true });

console.log('=== 7/11 断崖检查（00-08时）===');
const rows = db.prepare(`
  SELECT substr(r.created_at,1,16) minute,
         SUM(CASE WHEN r.result_json='[]' THEN 1 ELSE 0 END) empty,
         SUM(CASE WHEN r.result_json<>'[]' THEN 1 ELSE 0 END) ok
  FROM extraction_results r JOIN extraction_tasks t ON t.id=r.task_id
  WHERE t.model_a='7ee3f7b1-98b2-41b8-b2ed-560ae79c815b'
    AND r.created_at >= '2026-07-11T00:00' AND r.created_at < '2026-07-11T08:00'
  GROUP BY minute ORDER BY minute
`).all();
let lastOk = null;
for (const r of rows) if (r.ok > 0) lastOk = r.minute;
const seg = 10;
for (let i = 0; i < rows.length; i += seg) {
  const chunk = rows.slice(i, i + seg);
  const e = chunk.reduce((a, r) => a + r.empty, 0), o = chunk.reduce((a, r) => a + r.ok, 0);
  console.log(`  ${chunk[0].minute} ~ ${chunk[chunk.length - 1].minute}  空=${e}  非空=${o}`);
}
console.log(`  最后一个成功分钟: ${lastOk}`);

console.log('\n=== 按「服务断崖」划分全空任务（7/12 03:18 起为非可信区）===');
const split = db.prepare(`
  SELECT
    SUM(CASE WHEN t.created_at < '2026-07-12T03:18' THEN 1 ELSE 0 END) AS before_cliff,
    SUM(CASE WHEN t.created_at >= '2026-07-12T03:18' THEN 1 ELSE 0 END) AS after_cliff,
    COUNT(*) total
  FROM extraction_tasks t
  WHERE t.std_type='material'
    AND EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id)
    AND NOT EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id AND r.result_json <> '[]')
`).get();
console.log(`  断崖前（可能真无数据）: ${split.before_cliff}`);
console.log(`  断崖后（静默失败）:     ${split.after_cliff}`);
console.log(`  合计: ${split.total}`);

console.log('\n=== 断崖后全空任务的标题分档 ===');
const bands = db.prepare(`
  SELECT
    SUM(CASE WHEN title LIKE '%化学成分%' OR title LIKE '%力学性能%' OR title LIKE '%组织和性能%'
              OR title LIKE '%组织与性能%' OR title LIKE '%显微组织%' OR title LIKE '%成分%' THEN 1 ELSE 0 END) AS H,
    SUM(CASE WHEN title LIKE '%技术经济%' OR title LIKE '%市场%' OR title LIKE '%管理%' OR title LIKE '%建筑%'
              OR title LIKE '%推荐%' OR title LIKE '%浅谈%' OR title LIKE '%发展现状%' THEN 1 ELSE 0 END) AS L,
    COUNT(*) total
  FROM extraction_tasks t
  WHERE t.std_type='material' AND t.created_at >= '2026-07-12T03:18'
    AND EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id)
    AND NOT EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id AND r.result_json <> '[]')
`).get();
console.log('  ', JSON.stringify(bands));

console.log('\n=== 断崖后全空任务的清洗后文本总量（估算重跑 token）===');
const size = db.prepare(`
  SELECT COUNT(*) n, SUM(LENGTH(t.input_text)) chars, ROUND(AVG(LENGTH(t.input_text))) avgLen
  FROM extraction_tasks t
  WHERE t.std_type='material' AND t.created_at >= '2026-07-12T03:18'
    AND EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id)
    AND NOT EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id AND r.result_json <> '[]')
`).get();
console.log(`  任务数=${size.n}  总字符=${size.chars}  平均=${size.avgLen}`);

db.close();
