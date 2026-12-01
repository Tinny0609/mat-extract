
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 快速统计 ===\n');

const uploadedCount = db.prepare('SELECT COUNT(*) as c FROM uploaded_files').get() as any;
const taskCount = db.prepare('SELECT COUNT(*) as c FROM extraction_tasks').get() as any;
const tasksWithFile = db.prepare("SELECT COUNT(DISTINCT file_id) as c FROM extraction_tasks WHERE file_id IS NOT NULL").get() as any;

console.log(`上传文件总数: ${uploadedCount.c}`);
console.log(`任务总数: ${taskCount.c}`);
console.log(`有任务的文件数: ${tasksWithFile.c}`);
console.log(`（可能）遗漏的文件数: ${uploadedCount.c - tasksWithFile.c}`);

// 检查pending任务数
const pendingCount = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'pending'").get() as any;
const extractingCount = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'extracting'").get() as any;
const doneCount = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'done'").get() as any;

console.log(`\n任务状态:`);
console.log(`  pending: ${pendingCount.c}`);
console.log(`  extracting: ${extractingCount.c}`);
console.log(`  done: ${doneCount.c}`);

db.close();
