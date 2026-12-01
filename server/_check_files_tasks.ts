
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 检查文件与任务对应情况 ===\n');

// 统计上传文件数
const totalFiles = db.prepare('SELECT COUNT(*) as c FROM uploaded_files').get() as any;
console.log(`上传文件总数: ${totalFiles.c}`);

// 统计有任务的文件数
const filesWithTasks = db.prepare(`
  SELECT COUNT(DISTINCT file_id) as c
  FROM extraction_tasks
  WHERE file_id IS NOT NULL
`).get() as any;
console.log(`有提取任务的文件数: ${filesWithTasks.c}`);

// 统计没有任务的文件数
const filesWithoutTasks = db.prepare(`
  SELECT COUNT(*) as c
  FROM uploaded_files f
  WHERE NOT EXISTS (
    SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id
  )
`).get() as any;
console.log(`无提取任务的文件数: ${filesWithoutTasks.c}`);

// 看看没有任务的文件是哪些（前20个）
const sampleFiles = db.prepare(`
  SELECT f.id, f.original_name, f.file_size, f.ocr_status, f.created_at
  FROM uploaded_files f
  WHERE NOT EXISTS (
    SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id
  )
  ORDER BY f.created_at DESC
  LIMIT 20
`).all() as any[];

console.log(`\n前20个无任务的文件:`);
for (const f of sampleFiles) {
  console.log(`  ${f.ocr_status || 'N/A'} - ${f.original_name?.slice(0, 50)} (${f.created_at?.slice(0, 19)})`);
}

// 检查当前pending任务数
const pendingCount = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'pending'").get() as any;
console.log(`\npending 任务数: ${pendingCount.c}`);

const extractingCount = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'extracting'").get() as any;
console.log(`extracting 任务数: ${extractingCount.c}`);

const doneCount = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'done'").get() as any;
console.log(`done 任务数: ${doneCount.c}`);

db.close();
