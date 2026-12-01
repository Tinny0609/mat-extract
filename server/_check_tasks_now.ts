
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

// 查看最近10个任务的状态
const recentTasks = db.prepare(`
  SELECT id, title, status, created_at, updated_at, std_type
  FROM extraction_tasks
  ORDER BY created_at DESC
  LIMIT 10
`).all() as any[];

console.log('最近10个任务:');
for (const t of recentTasks) {
  console.log(`  [${t.status}] ${t.title?.slice(0, 50) || t.id.slice(0, 8)} (${t.created_at?.slice(11, 19)} -> ${t.updated_at?.slice(11, 19)})`);
}

// 查看正在运行的任务
const runningTasks = db.prepare(`
  SELECT id, title, status, progress_stage, progress_current, progress_total
  FROM extraction_tasks
  WHERE status IN ('pending', 'extracting', 'processing')
  ORDER BY created_at DESC
`).all() as any[];

console.log(`\n运行中任务数: ${runningTasks.length}`);
for (const t of runningTasks) {
  console.log(`  [${t.status}] ${t.title?.slice(0, 50) || t.id.slice(0, 8)} - ${t.progress_stage}: ${t.progress_current}/${t.progress_total}`);
}

db.close();
