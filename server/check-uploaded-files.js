const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== uploaded_files 实际列 ===');
try {
  const cols = db.prepare("PRAGMA table_info(uploaded_files)").all();
  cols.forEach(c => console.log('  ' + c.name + ' (' + c.type + ')'));
} catch(e) { console.log('错误: ' + e.message); }

// 检查已有的文件记录数量
try {
  const count = db.prepare("SELECT COUNT(*) as cnt FROM uploaded_files").get();
  console.log('\nuploaded_files 记录数:', count.cnt);
} catch(e) { console.log('错误: ' + e.message); }
