
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

// 查看extraction_tasks表结构
const cols = db.prepare('PRAGMA table_info(extraction_tasks)').all() as any[];
console.log('extraction_tasks 字段:');
for (const c of cols) {
  console.log(`  ${c.name}: ${c.type}`);
}

db.close();
