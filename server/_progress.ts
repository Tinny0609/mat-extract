
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 任务进度详细统计 ===\n');

const total = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks").get() as any;
const pending = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'pending'").get() as any;
const extracting = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'extracting'").get() as any;
const done = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'done'").get() as any;
const error = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'error'").get() as any;

console.log(`任务状态:`);
console.log(`  总计: ${total.c}`);
console.log(`  pending: ${pending.c}`);
console.log(`  extracting: ${extracting.c}`);
console.log(`  done: ${done.c} (${(done.c/total.c*100).toFixed(1)}%)`);
console.log(`  error: ${error.c}`);

const totalRecords = db.prepare("SELECT COUNT(*) as c FROM material_records").get() as any;
console.log(`\n材料记录总数: ${totalRecords.c}`);

const tasksWithRecords = db.prepare("SELECT COUNT(DISTINCT task_id) as c FROM material_records").get() as any;
console.log(`有材料记录的任务: ${tasksWithRecords.c}`);

const tasksWithoutRecords = db.prepare(`
  SELECT COUNT(*) as c FROM extraction_tasks et
  WHERE et.status = 'done' AND NOT EXISTS (
    SELECT 1 FROM material_records mr WHERE mr.task_id = et.id
  )
`).get() as any;
console.log(`无材料记录的任务: ${tasksWithoutRecords.c}`);

const newRecordsSinceSwitch = db.prepare(`
  SELECT COUNT(*) as c FROM material_records mr
  INNER JOIN extraction_tasks et ON et.id = mr.task_id
  WHERE et.updated_at >= '2026-07-14T07:00:00'
`).get() as any;
console.log(`\n今日新增记录: ${newRecordsSinceSwitch.c}`);

db.close();
