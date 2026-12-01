/**
 * 黄金判定实验结果分析 + 当年所用模型核实
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DIR = 'D:/TRAE/mat-extract/server/data/gold-test/20261023092250';
const res = JSON.parse(fs.readFileSync(path.join(DIR, 'result.json'), 'utf-8'));

console.log('=== 1. 逐单元质量分层（有效 = 记录≥1 且 非空字段≥5）===');
const rawFiles = fs.readdirSync(path.join(DIR, 'raw')).map((f) => JSON.parse(fs.readFileSync(path.join(DIR, 'raw', f), 'utf-8')));
const rows = rawFiles.map((r) => ({
  band: r.band, id: r.sampleId.slice(0, 8), cfg: r.config, kind: r.kind,
  rec: r.totalRecords, fld: r.nonEmptyFieldCount, grades: r.grades.length, len: r.textLen,
  quality: r.totalRecords === 0 ? '空([])' : (r.nonEmptyFieldCount >= 5 ? '有效' : '空壳'),
}));
rows.sort((a, b) => a.band.localeCompare(b.band) || a.id.localeCompare(b.id) || a.cfg.localeCompare(b.cfg));

const fmt = (x) => `${String(x).padStart(3)}`;
console.log('  档  样本        配置          记录  字段  牌号  长度    判定');
for (const r of rows) {
  console.log(`  ${r.band.padEnd(3)} ${r.id}  ${r.cfg.padEnd(12)} ${fmt(r.rec)} ${fmt(r.fld)} ${fmt(r.grades)}  ${String(r.len).padStart(5)}  ${r.quality}`);
}

const agg = (f) => {
  const sel = rows.filter(f);
  return {
    n: sel.length,
    empty: sel.filter((r) => r.quality === '空([])').length,
    shell: sel.filter((r) => r.quality === '空壳').length,
    valid: sel.filter((r) => r.quality === '有效').length,
    rec: sel.reduce((a, r) => a + r.rec, 0),
  };
};

console.log('\n=== 2. 按配置汇总 ===');
for (const cfg of ['A_material', 'B_hydrogen']) {
  console.log(`  ${cfg}:`, JSON.stringify(agg((r) => r.cfg === cfg && r.kind === 'sample')));
}
console.log('  CTRL       :', JSON.stringify(agg((r) => r.kind === 'control')));

console.log('\n=== 3. 按相关性 × 配置 ===');
for (const band of ['H', 'M', 'L']) {
  for (const cfg of ['A_material', 'B_hydrogen']) {
    const a = agg((r) => r.band === band && r.cfg === cfg && r.kind === 'sample');
    console.log(`  ${band} / ${cfg.padEnd(12)}: 有效=${a.valid}/${a.n}  空壳=${a.shell}  全空=${a.empty}  记录=${a.rec}`);
  }
}

console.log('\n=== 4. 当年所用模型（17,670 条严格全空 material 任务）===');
const db = new Database('D:/TRAE/mat-extract/server/data/mat-extract.db', { readonly: true });
const models = db.prepare(`
  SELECT t.model_a, COUNT(*) n FROM extraction_tasks t
  WHERE t.std_type='material'
    AND EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id)
    AND NOT EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id AND r.result_json <> '[]')
  GROUP BY t.model_a ORDER BY n DESC
`).all();
for (const m of models) {
  const mc = db.prepare('SELECT model_id, provider FROM model_configs WHERE id=?').get(m.model_a);
  console.log(`  model_a=${m.model_a}  n=${m.n}  → ${mc ? mc.provider + '/' + mc.model_id : '(配置已不存在)'}`);
}

console.log('\n=== 5. 对照：有结果的 material 任务所用模型 ===');
const models2 = db.prepare(`
  SELECT t.model_a, COUNT(*) n FROM extraction_tasks t
  WHERE t.std_type='material'
    AND EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id AND r.result_json <> '[]' AND LENGTH(r.result_json) > 20)
  GROUP BY t.model_a ORDER BY n DESC LIMIT 5
`).all();
for (const m of models2) {
  const mc = db.prepare('SELECT model_id, provider FROM model_configs WHERE id=?').get(m.model_a);
  console.log(`  model_a=${m.model_a}  n=${m.n}  → ${mc ? mc.provider + '/' + mc.model_id : '(配置已不存在)'}`);
}

console.log('\n=== 6. 17,670 全空任务的标题分档（SQL 近似）===');
const bands = db.prepare(`
  SELECT
    SUM(CASE WHEN title LIKE '%化学成分%' OR title LIKE '%力学性能%' OR title LIKE '%组织和性能%'
              OR title LIKE '%组织与性能%' OR title LIKE '%显微组织%' OR title LIKE '%成分%' THEN 1 ELSE 0 END) AS H,
    SUM(CASE WHEN title LIKE '%技术经济%' OR title LIKE '%市场%' OR title LIKE '%管理%' OR title LIKE '%建筑%'
              OR title LIKE '%推荐%' OR title LIKE '%浅谈%' OR title LIKE '%发展现状%' THEN 1 ELSE 0 END) AS L,
    COUNT(*) total
  FROM extraction_tasks t
  WHERE t.std_type='material'
    AND EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id)
    AND NOT EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id AND r.result_json <> '[]')
`).get();
console.log('  ', JSON.stringify(bands), '  H 占比=', (bands.H / bands.total * 100).toFixed(1) + '%', ' L 占比=', (bands.L / bands.total * 100).toFixed(1) + '%');

db.close();
