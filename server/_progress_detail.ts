
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 任务进度详细统计 ===\n');

// 总任务统计
const total = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks").get() as any;
const done = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'done'").get() as any;
const error = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'error'").get() as any;
const pending = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'pending'").get() as any;
const extracting = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'extracting'").get() as any;

console.log(`任务状态:`);
console.log(`  总计: ${total.c}`);
console.log(`  完成: ${done.c}`);
console.log(`  错误: ${error.c}`);
console.log(`  待处理: ${pending.c}`);
console.log(`  提取中: ${extracting.c}`);

// 材料记录统计
const totalRecords = db.prepare("SELECT COUNT(*) as c FROM material_records").get() as any;
console.log(`\n材料记录总数: ${totalRecords.c}`);

// 新提交的任务（3816个）的提取结果
// 通过创建时间判断（2026-07-12T02:xx 之后创建的）
const newTasks = db.prepare(`
  SELECT COUNT(*) as c FROM extraction_tasks 
  WHERE created_at >= '2026-07-12T02:50:00'
`).get() as any;

const newDone = db.prepare(`
  SELECT COUNT(*) as c FROM extraction_tasks 
  WHERE created_at >= '2026-07-12T02:50:00' AND status = 'done'
`).get() as any;

const newError = db.prepare(`
  SELECT COUNT(*) as c FROM extraction_tasks 
  WHERE created_at >= '2026-07-12T02:50:00' AND status = 'error'
`).get() as any;

console.log(`\n新提交的任务 (>=02:50):`);
console.log(`  总数: ${newTasks.c}`);
console.log(`  完成: ${newDone.c}`);
console.log(`  错误: ${newError.c}`);

// 新任务提取到的记录数
const newRecords = db.prepare(`
  SELECT COUNT(*) as c FROM material_records mr
  INNER JOIN extraction_tasks et ON et.id = mr.task_id
  WHERE et.created_at >= '2026-07-12T02:50:00'
`).get() as any;

console.log(`  提取到的材料记录: ${newRecords.c}`);

// 有数据的任务 vs 无数据的任务
const tasksWithRecords = db.prepare(`
  SELECT COUNT(DISTINCT task_id) as c FROM material_records
`).get() as any;

const tasksWithoutRecords = db.prepare(`
  SELECT COUNT(*) as c FROM extraction_tasks et
  WHERE et.status = 'done' AND NOT EXISTS (
    SELECT 1 FROM material_records mr WHERE mr.task_id = et.id
  )
`).get() as any;

console.log(`\n所有任务数据统计:`);
console.log(`  有材料记录的任务: ${tasksWithRecords.c}`);
console.log(`  无材料记录的任务: ${tasksWithoutRecords.c}`);

// 新任务中有数据的 vs 无数据的
const newWithRecords = db.prepare(`
  SELECT COUNT(DISTINCT et.id) as c FROM extraction_tasks et
  INNER JOIN material_records mr ON mr.task_id = et.id
  WHERE et.created_at >= '2026-07-12T02:50:00'
`).get() as any;

const newWithoutRecords = db.prepare(`
  SELECT COUNT(*) as c FROM extraction_tasks et
  WHERE et.created_at >= '2026-07-12T02:50:00' AND et.status = 'done' AND NOT EXISTS (
    SELECT 1 FROM material_records mr WHERE mr.task_id = et.id
  )
`).get() as any;

console.log(`\n新任务数据统计:`);
console.log(`  有材料记录: ${newWithRecords.c}`);
console.log(`  无材料记录: ${newWithoutRecords.c}`);
console.log(`  数据率: ${(newWithRecords.c / (newWithRecords.c + newWithoutRecords.c) * 100).toFixed(1)}%`);

db.close();
