
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

// 找最后一个有数据的任务的时间
const lastWithData = db.prepare(`
  SELECT t.id, t.title, t.updated_at
  FROM extraction_tasks t
  WHERE t.status = 'done'
    AND EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
  ORDER BY t.updated_at DESC
  LIMIT 1
`).get() as any;

console.log('最后一个有数据的任务:');
console.log(`  时间: ${lastWithData?.updated_at}`);
console.log(`  标题: ${lastWithData?.title?.slice(0, 60)}`);

// 统计分界点之后的无数据任务
const emptyTasks = db.prepare(`
  SELECT COUNT(*) as c
  FROM extraction_tasks t
  WHERE t.status = 'done'
    AND t.updated_at > ?
    AND NOT EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
`).get(lastWithData.updated_at) as any;

console.log(`\n分界点之后的无数据 done 任务数: ${emptyTasks.c}`);

// 看看是否有pending或extracting的任务
const pendingTasks = db.prepare(`
  SELECT status, COUNT(*) as c
  FROM extraction_tasks
  WHERE updated_at > ?
  GROUP BY status
`).all(lastWithData.updated_at) as any[];

console.log('\n分界点之后各状态任务数:');
for (const t of pendingTasks) {
  console.log(`  ${t.status}: ${t.c}`);
}

// 看看这些任务对应的文献文件，避免重复
const taskFiles = db.prepare(`
  SELECT DISTINCT t.source_file_id, u.original_name, COUNT(*) as task_count
  FROM extraction_tasks t
  LEFT JOIN uploaded_files u ON t.source_file_id = u.id
  WHERE t.status = 'done'
    AND t.updated_at > ?
    AND NOT EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
  GROUP BY t.source_file_id, u.original_name
  ORDER BY task_count DESC
`).all(lastWithData.updated_at) as any[];

console.log(`\n涉及的不同文件数: ${taskFiles.length}`);
console.log('前10个文件:');
for (const f of taskFiles.slice(0, 10)) {
  console.log(`  ${f.task_count}个任务 - ${f.original_name?.slice(0, 50) || 'unknown'}`);
}

db.close();
