
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 快速统计遗漏文件 ===\n');

// 总数
const total = db.prepare(`
  SELECT COUNT(*) as c FROM uploaded_files f
  WHERE NOT EXISTS (SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id)
`).get() as any;

console.log(`遗漏文件总数: ${total.c}`);

// 路径分类
const stainlessCount = db.prepare(`
  SELECT COUNT(*) as c FROM uploaded_files f
  WHERE NOT EXISTS (SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id)
  AND (f.file_path LIKE '%不锈钢%' OR f.file_name LIKE '%不锈钢%')
`).get() as any;

const pressureCount = db.prepare(`
  SELECT COUNT(*) as c FROM uploaded_files f
  WHERE NOT EXISTS (SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id)
  AND (f.file_path LIKE '%压力容器%' OR f.file_name LIKE '%压力容器%')
`).get() as any;

const steel304 = db.prepare(`
  SELECT COUNT(*) as c FROM uploaded_files f
  WHERE NOT EXISTS (SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id)
  AND f.file_name LIKE '%304%'
`).get() as any;

const steel316 = db.prepare(`
  SELECT COUNT(*) as c FROM uploaded_files f
  WHERE NOT EXISTS (SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id)
  AND f.file_name LIKE '%316%'
`).get() as any;

const hasMaterial = db.prepare(`
  SELECT COUNT(*) as c FROM uploaded_files f
  WHERE NOT EXISTS (SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id)
  AND (f.file_name LIKE '%304%' OR f.file_name LIKE '%316%' 
       OR f.file_name LIKE '%321%' OR f.file_name LIKE '%347%'
       OR f.file_name LIKE '%不锈钢%' OR f.file_name LIKE '%压力容器%'
       OR f.file_name LIKE '%Q235%' OR f.file_name LIKE '%Q345%')
`).get() as any;

console.log(`\n分类统计:`);
console.log(`  路径/文件名含"不锈钢": ${stainlessCount.c}`);
console.log(`  路径/文件名含"压力容器": ${pressureCount.c}`);
console.log(`  文件名含"304": ${steel304.c}`);
console.log(`  文件名含"316": ${steel316.c}`);
console.log(`  文件名含材料关键词: ${hasMaterial.c}`);

// 显示前20个
const top20 = db.prepare(`
  SELECT f.file_name, f.file_path, f.file_size
  FROM uploaded_files f
  WHERE NOT EXISTS (SELECT 1 FROM extraction_tasks t WHERE t.file_id = f.id)
  ORDER BY f.created_at DESC
  LIMIT 20
`).all() as any[];

console.log(`\n最近20个遗漏文件:`);
top20.forEach((f, i) => {
  const size = (f.file_size || 0) / (1024*1024);
  const name = f.file_name?.slice(0, 60) || '(无文件名)';
  console.log(`  ${i+1}. ${name} (${size.toFixed(1)}MB)`);
});

db.close();
