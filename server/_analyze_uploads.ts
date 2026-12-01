
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 上传文件分析 ===\n');

const totalFiles = db.prepare('SELECT COUNT(*) as c FROM uploaded_files').get() as any;
const uniqueNames = db.prepare('SELECT COUNT(DISTINCT file_name) as c FROM uploaded_files').get() as any;

console.log(`上传文件总数: ${totalFiles.c}`);
console.log(`去重文件名数: ${uniqueNames.c}`);
console.log(`重复数: ${totalFiles.c - uniqueNames.c}`);

// 有任务的文件
const filesWithTasks = db.prepare("SELECT COUNT(DISTINCT file_id) as c FROM extraction_tasks WHERE file_id IS NOT NULL").get() as any;
const uniqueNamesWithTasks = db.prepare(`
  SELECT COUNT(DISTINCT f.file_name) as c 
  FROM uploaded_files f
  INNER JOIN extraction_tasks t ON t.file_id = f.id
`).get() as any;

console.log(`\n有任务的文件数: ${filesWithTasks.c}`);
console.log(`有任务的去重文件名: ${uniqueNamesWithTasks.c}`);

// Top 10 重复文件名
const topDupes = db.prepare(`
  SELECT file_name, COUNT(*) as cnt
  FROM uploaded_files
  GROUP BY file_name
  HAVING cnt > 1
  ORDER BY cnt DESC
  LIMIT 10
`).all() as any[];

console.log(`\nTop 10 重复文件名:`);
topDupes.forEach((row, i) => {
  console.log(`  ${i+1}. ${row.file_name?.slice(0, 60) || '(null)'}: ${row.cnt} 次`);
});

db.close();
