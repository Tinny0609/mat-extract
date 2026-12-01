
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

// 找没有提取任务的文件
const missingFiles = db.prepare(`
  SELECT f.id, f.file_name, f.file_path, f.file_size
  FROM uploaded_files f
  WHERE NOT EXISTS (
    SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id
  )
  ORDER BY f.created_at DESC
  LIMIT 20
`).all() as any[];

console.log('前20个无任务的文件:');
for (const f of missingFiles) {
  console.log(`  ${f.file_name?.slice(0, 50)} - path: ${f.file_path?.slice(0, 60)}`);
}

// 统计总数
const count = db.prepare(`
  SELECT COUNT(*) as c
  FROM uploaded_files f
  WHERE NOT EXISTS (
    SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id
  )
`).get() as any;

console.log(`\n无任务的文件总数: ${count.c}`);

// 看看这些文件的来源（从file_path中能否看出来源目录）
const withSteel = db.prepare(`
  SELECT COUNT(*) as c
  FROM uploaded_files f
  WHERE NOT EXISTS (SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id)
    AND f.file_path LIKE '%不锈钢%'
`).get() as any;

const withPressure = db.prepare(`
  SELECT COUNT(*) as c
  FROM uploaded_files f
  WHERE NOT EXISTS (SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id)
    AND f.file_path LIKE '%压力容器%'
`).get() as any;

console.log(`路径含'不锈钢': ${withSteel.c}`);
console.log(`路径含'压力容器': ${withPressure.c}`);

db.close();
