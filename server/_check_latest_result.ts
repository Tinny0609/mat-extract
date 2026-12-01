
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

// 表结构
const taskCols = db.prepare("PRAGMA table_info(extraction_tasks)").all() as any[];
console.log('extraction_tasks 字段:');
console.log(taskCols.map(c => c.name).join(', '));

const resultCols = db.prepare("PRAGMA table_info(extraction_results)").all() as any[];
console.log('\nextraction_results 字段:');
console.log(resultCols.map(c => c.name).join(', '));

const recordCols = db.prepare("PRAGMA table_info(material_records)").all() as any[];
console.log(`\nmaterial_records 字段数: ${recordCols.length}`);

// 最新任务
const latestTask = db.prepare(`
  SELECT * FROM extraction_tasks
  ORDER BY created_at DESC
  LIMIT 1
`).get() as any;

console.log(`\n最新任务:`);
console.log(`  id: ${latestTask.id}`);
console.log(`  title: ${latestTask.title}`);
console.log(`  status: ${latestTask.status}`);
console.log(`  created_at: ${latestTask.created_at}`);
console.log(`  updated_at: ${latestTask.updated_at}`);

// 提取结果
const results = db.prepare(`
  SELECT * FROM extraction_results WHERE task_id = ?
`).all(latestTask.id) as any[];

console.log(`\n提取结果 (${results.length}条):`);
for (const r of results) {
  console.log(`  ${r.model_name}: ${r.status} - record_count=${r.record_count}`);
  if (r.error_message) console.log(`    error: ${r.error_message.slice(0, 200)}`);
}

// material records
const recCount = db.prepare("SELECT COUNT(*) as c FROM material_records WHERE task_id = ?").get(latestTask.id) as any;
console.log(`\nmaterial_records: ${recCount.c} 条`);

db.close();
