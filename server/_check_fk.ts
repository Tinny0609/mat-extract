
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

// 查看所有表
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as any[];
console.log('所有表:');
for (const t of tables) {
  console.log(`  ${t.name}`);
}

// 查看外键约束
console.log('\n外键约束检查:');
const fkCheck = db.prepare('PRAGMA foreign_key_check(extraction_tasks)').all() as any[];
console.log(`有 ${fkCheck.length} 个外键冲突`);
for (const fk of fkCheck.slice(0, 10)) {
  console.log(`  ${JSON.stringify(fk)}`);
}

// 查看其他表的外键
const otherTables = ['comparison_results', 'material_records', 'extraction_results'];
for (const table of otherTables) {
  const fks = db.prepare(`PRAGMA foreign_key_list(${table})`).all() as any[];
  if (fks.length > 0) {
    console.log(`\n${table} 的外键:`);
    for (const fk of fks) {
      console.log(`  ${fk.from} -> ${fk.table}.${fk.to}`);
    }
  }
}

db.close();
