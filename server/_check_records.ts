
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

const latestTask = db.prepare(`
  SELECT id FROM extraction_tasks
  ORDER BY created_at DESC
  LIMIT 1
`).get() as any;

const records = db.prepare(`
  SELECT * FROM material_records
  WHERE task_id = ?
  LIMIT 5
`).all(latestTask.id) as any[];

for (let i = 0; i < records.length; i++) {
  const r = records[i];
  const fields = Object.entries(r)
    .filter(([k, v]) => v !== null && v !== undefined && v !== '');
  
  console.log(`\n=== 记录 ${i+1} (${fields.length} 个有值字段) ===`);
  for (const [key, value] of fields) {
    if (['id', 'task_id', 'created_at', 'updated_at', 'extra_data', 'source_model', 'source_result_id', 'source_extraction_id'].includes(key)) continue;
    const val = String(value).length > 80 ? String(value).slice(0, 80) + '...' : String(value);
    console.log(`  ${key}: ${val}`);
  }
}

db.close();
