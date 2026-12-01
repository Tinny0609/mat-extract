/**
 * 阶段0：混元配置治理
 * 1) 备份 model_configs 全表
 * 2) 复核引用关系（安全前置）
 * 3) 历史-A/B/C → is_enabled=0 + 名称加「已停用」后缀
 * 4) 删除 2 条 0 引用配置
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = 'D:/TRAE/mat-extract/server/data/mat-extract.db';
const BACKUP_DIR = 'D:/TRAE/mat-extract/server/data/backup';

const db = new Database(DB_PATH);
db.pragma('busy_timeout = 10000');

// ---------- 1. 备份 ----------
fs.mkdirSync(BACKUP_DIR, { recursive: true });
const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const backupFile = path.join(BACKUP_DIR, `model_configs_backup_${ts}.json`);
const before = db.prepare('SELECT * FROM model_configs ORDER BY id').all();
fs.writeFileSync(backupFile, JSON.stringify(before, null, 2), 'utf8');
console.log(`[备份] ${backupFile}  (${before.length} 条)`);

// ---------- 2. 引用复核 ----------
const HIST_IDS = [
  '7ee3f7b1-98b2-41b8-b2ed-560ae79c815b', // 历史-A
  '7072e7ac-abdc-48a4-b774-6e8d968666d2', // 历史-B
  '65f50d58-6fe6-441d-bb5f-4735dab936c6', // 历史-C
];
const DEL_IDS = [
  '668659d9-0ea5-4a06-b998-be45d649e148', // 混元Hy3（0 引用）
  'de99b049-4844-4893-b83b-0fab5c0fc748', // 混元 (腾讯)（0 引用，base_url 错）
];

function refCount(id) {
  const r = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM extraction_tasks WHERE model_a=@id) AS a,
         (SELECT COUNT(*) FROM extraction_tasks WHERE model_b=@id) AS b,
         (SELECT COUNT(*) FROM extraction_tasks WHERE model_c=@id) AS c`
    )
    .get({ id });
  return r.a + r.b + r.c;
}

console.log('\n[引用复核]');
let unsafe = false;
for (const id of HIST_IDS) {
  const n = refCount(id);
  const m = before.find((x) => x.id === id);
  console.log(`  保留禁用  ${m.name.padEnd(24)} 引用=${n}`);
}
for (const id of DEL_IDS) {
  const n = refCount(id);
  const m = before.find((x) => x.id === id);
  console.log(`  待删除    ${m.name.padEnd(24)} 引用=${n}`);
  if (n > 0) unsafe = true;
}
if (unsafe) {
  console.error('\n[中止] 待删除配置存在引用，已停止，未做任何修改。');
  process.exit(1);
}

// ---------- 3. 禁用历史配置 ----------
console.log('\n[执行变更]');
const upd = db.prepare('UPDATE model_configs SET name = ?, is_enabled = 0 WHERE id = ?');
for (const id of HIST_IDS) {
  const m = before.find((x) => x.id === id);
  const newName = m.name.replace(/\s*\(历史-([ABC])\)\s*$/, ' (历史-$1·已停用)');
  upd.run(newName, id);
  console.log(`  禁用  ${m.name}  →  ${newName}`);
}

// ---------- 4. 删除 0 引用配置 ----------
const del = db.prepare('DELETE FROM model_configs WHERE id = ?');
for (const id of DEL_IDS) {
  const m = before.find((x) => x.id === id);
  del.run(id);
  console.log(`  删除  ${m.name}  (${m.model_id})`);
}

// ---------- 5. 变更后快照 ----------
const after = db.prepare('SELECT id, name, provider, model_id, base_url, max_tokens, is_enabled FROM model_configs ORDER BY provider, model_id').all();
console.log(`\n[变更后] 共 ${after.length} 条（原 ${before.length} 条）`);
console.log('\n=== 启用中的模型 ===');
for (const m of after.filter((x) => x.is_enabled === 1)) {
  console.log(`  ${m.provider.padEnd(10)} ${String(m.model_id).padEnd(28)} max=${String(m.max_tokens).padEnd(6)} ${m.name}`);
}
console.log('\n=== 已停用的模型 ===');
for (const m of after.filter((x) => x.is_enabled !== 1)) {
  console.log(`  ${m.provider.padEnd(10)} ${String(m.model_id).padEnd(28)} ${m.name}`);
}

db.close();