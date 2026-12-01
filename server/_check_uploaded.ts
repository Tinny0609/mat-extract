
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

const cols = db.prepare('PRAGMA table_info(uploaded_files)').all() as any[];
console.log('uploaded_files 字段:');
for (const c of cols) {
  console.log(`  ${c.name}: ${c.type}`);
}

// 看看前3条数据
const sample = db.prepare('SELECT * FROM uploaded_files LIMIT 3').all() as any[];
console.log('\n样例数据:');
for (const s of sample) {
  console.log(`  ID: ${s.id}`);
  for (const key of Object.keys(s)) {
    const val = s[key];
    if (typeof val === 'string' && val.length > 100) {
      console.log(`    ${key}: ${val.slice(0, 50)}...`);
    } else {
      console.log(`    ${key}: ${val}`);
    }
  }
}

db.close();
