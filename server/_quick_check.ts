
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 快速检查 ===\n');

const totalFiles = db.prepare('SELECT COUNT(*) as c FROM uploaded_files').get() as any;
console.log(`上传文件总数: ${totalFiles.c}`);

const pendingCount = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'pending'").get() as any;
console.log(`pending 任务数: ${pendingCount.c}`);

const extractingCount = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'extracting'").get() as any;
console.log(`extracting 任务数: ${extractingCount.c}`);

const doneCount = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'done'").get() as any;
console.log(`done 任务数: ${doneCount.c}`);

const errorCount = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'error'").get() as any;
console.log(`error 任务数: ${errorCount.c}`);

// 检查 OCR 队列
const ocrPending = db.prepare("SELECT COUNT(*) as c FROM uploaded_files WHERE ocr_status = 'pending'").get() as any;
console.log(`\nOCR pending 文件数: ${ocrPending.c}`);

const ocrDone = db.prepare("SELECT COUNT(*) as c FROM uploaded_files WHERE ocr_status = 'done'").get() as any;
console.log(`OCR done 文件数: ${ocrDone.c}`);

db.close();
