const Database = require('better-sqlite3');
const path = require('path');
const dbPath = path.join(__dirname, 'data', 'mat-extract.db');
const db = new Database(dbPath);

const checkTable = (name) => {
  console.log('\n=== ' + name + ' 实际列 ===');
  try {
    const cols = db.prepare("PRAGMA table_info(" + name + ")").all();
    cols.forEach(c => console.log('  ' + c.name + ' (' + c.type + ')'));
  } catch(e) { console.log('  错误: ' + e.message); }
};

checkTable('comparison_results');
checkTable('extraction_results');
checkTable('material_records');
