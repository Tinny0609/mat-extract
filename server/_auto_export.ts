
import Database from 'better-sqlite3';
import path from 'path';
import { execSync } from 'child_process';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');

function checkAndExport() {
  const db = new Database(dbPath);
  const pending = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'pending'").get() as any;
  const extracting = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'extracting'").get() as any;
  const done = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'done'").get() as any;
  db.close();

  console.log(`[${new Date().toISOString()}] pending=${pending.c}, extracting=${extracting.c}, done=${done.c}`);

  if (pending.c === 0 && extracting.c === 0) {
    console.log('\n所有任务已完成！开始导出...');
    try {
      execSync('npx tsx _export_done_results.ts', { 
        stdio: 'inherit',
        cwd: process.cwd()
      });
      console.log('导出完成！');
      process.exit(0);
    } catch (e) {
      console.error('导出失败:', e);
      process.exit(1);
    }
  }
}

// 每60秒检查一次
console.log('=== 等待任务完成，自动导出 ===\n');
checkAndExport();
setInterval(checkAndExport, 60000);
