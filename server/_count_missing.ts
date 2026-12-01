
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 未提取文件统计 ===\n');

// 用临时表加速：先收集有任务的file_id
db.exec("CREATE TEMP TABLE IF NOT EXISTS task_file_ids AS SELECT DISTINCT file_id FROM extraction_tasks WHERE file_id IS NOT NULL");
db.exec("CREATE INDEX IF NOT EXISTS idx_tmp_task_file ON task_file_ids (file_id)");

const totalFiles = db.prepare('SELECT COUNT(*) as c FROM uploaded_files').get() as any;
const uniqueNames = db.prepare('SELECT COUNT(DISTINCT file_name) as c FROM uploaded_files').get() as any;
console.log(`已上传文件: ${totalFiles.c} 条 / ${uniqueNames.c} 个去重文件名`);

const filesWithTask = db.prepare('SELECT COUNT(*) as c FROM task_file_ids').get() as any;
console.log(`有任务的文件: ${filesWithTask.c}`);

const missingRecords = db.prepare(`
  SELECT COUNT(*) as c FROM uploaded_files f
  WHERE f.id NOT IN (SELECT file_id FROM task_file_ids)
`).get() as any;
const missingUnique = db.prepare(`
  SELECT COUNT(DISTINCT f.file_name) as c FROM uploaded_files f
  WHERE f.id NOT IN (SELECT file_id FROM task_file_ids)
`).get() as any;
console.log(`\n【未提取(无任务)】: ${missingRecords.c} 条 / ${missingUnique.c} 个去重文件名`);

// 有任务无数据 - 也用临时表
db.exec("CREATE TEMP TABLE IF NOT EXISTS tasks_no_data AS SELECT DISTINCT et.id as task_id FROM extraction_tasks et WHERE et.status = 'done' AND NOT EXISTS (SELECT 1 FROM material_records mr WHERE mr.task_id = et.id)");
const tasksNoData = db.prepare('SELECT COUNT(*) as c FROM tasks_no_data').get() as any;
console.log(`【有任务但无数据】: ${tasksNoData.c} 个任务`);

// 有数据产出的任务
db.exec("CREATE TEMP TABLE IF NOT EXISTS tasks_with_data AS SELECT DISTINCT task_id FROM material_records");
const tasksWithData = db.prepare('SELECT COUNT(*) as c FROM tasks_with_data').get() as any;
console.log(`【有数据产出】: ${tasksWithData.c} 个任务`);

console.log(`\n=== 总结 ===`);
console.log(`上传文件总数(去重): ${uniqueNames.c}`);
console.log(`  已提取有数据: ${tasksWithData.c} 个任务`);
console.log(`  已提取无数据: ${tasksNoData.c} 个任务`);
console.log(`  未提取(无任务): ${missingUnique.c} 个去重文件名`);

// 材料记录总数
const totalRecords = db.prepare('SELECT COUNT(*) as c FROM material_records').get() as any;
console.log(`\n材料记录总数: ${totalRecords.c}`);

db.close();
