import Database from 'better-sqlite3';
const db = new Database('data/mat-extract.db');

const lastProj = db.prepare('SELECT * FROM projects ORDER BY created_at DESC LIMIT 1').get() as any;
console.log('最新项目:', lastProj.id, lastProj.name);

const tasks = db.prepare('SELECT count(*) as cnt FROM extraction_tasks WHERE project_id = ?').get(lastProj.id) as any;
console.log('任务数:', tasks.cnt);

const recs = db.prepare('SELECT count(*) as cnt FROM material_records WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?)').get(lastProj.id) as any;
console.log('记录数:', recs.cnt);

const imgs = db.prepare('SELECT count(*) as cnt FROM extracted_images WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?)').get(lastProj.id) as any;
console.log('图片数:', imgs.cnt);

db.prepare('UPDATE projects SET tasks_count = ?, records_count = ?, datasets_count = 1, updated_at = ? WHERE id = ?')
  .run(tasks.cnt, recs.cnt, new Date().toISOString(), lastProj.id);
console.log('项目统计已更新');

db.close();
