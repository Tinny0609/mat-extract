
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 清理无数据任务 ===\n');

// 找最后一个有数据的任务的时间
const lastWithData = db.prepare(`
  SELECT t.id, t.updated_at
  FROM extraction_tasks t
  WHERE t.status = 'done'
    AND EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
  ORDER BY t.updated_at DESC
  LIMIT 1
`).get() as any;

const cutoffTime = lastWithData.updated_at;
console.log(`分界时间: ${cutoffTime}`);

// 先统计要删除的任务数
const taskCount = db.prepare(`
  SELECT COUNT(*) as c
  FROM extraction_tasks t
  WHERE t.updated_at > ?
    AND NOT EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
`).get(cutoffTime) as any;

console.log(`将删除的任务数: ${taskCount.c}`);

// 统计对应的提取结果数
const resultCount = db.prepare(`
  SELECT COUNT(*) as c
  FROM extraction_results er
  WHERE er.task_id IN (
    SELECT t.id FROM extraction_tasks t
    WHERE t.updated_at > ?
      AND NOT EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
  )
`).get(cutoffTime) as any;

console.log(`将删除的提取结果数: ${resultCount.c}`);

// 统计涉及的不同文件数
const fileCount = db.prepare(`
  SELECT COUNT(DISTINCT t.file_id) as c
  FROM extraction_tasks t
  WHERE t.updated_at > ?
    AND NOT EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
`).get(cutoffTime) as any;

console.log(`涉及的不同文件数: ${fileCount.c}\n`);

// 开始事务删除
console.log('开始删除...');
const begin = Date.now();

const tx = db.transaction(() => {
  // 先删除比较结果
  const deleteComparisons = db.prepare(`
    DELETE FROM comparison_results
    WHERE task_id IN (
      SELECT t.id FROM extraction_tasks t
      WHERE t.updated_at > ?
        AND NOT EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
    )
  `);
  const deletedComparisons = deleteComparisons.run(cutoffTime);
  console.log(`已删除比较结果: ${deletedComparisons.changes}`);
  
  // 先删除提取结果
  const deleteResults = db.prepare(`
    DELETE FROM extraction_results
    WHERE task_id IN (
      SELECT t.id FROM extraction_tasks t
      WHERE t.updated_at > ?
        AND NOT EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
    )
  `);
  const deletedResults = deleteResults.run(cutoffTime);
  console.log(`已删除提取结果: ${deletedResults.changes}`);
  
  // 再删除任务
  const deleteTasks = db.prepare(`
    DELETE FROM extraction_tasks
    WHERE updated_at > ?
      AND NOT EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = extraction_tasks.id)
  `);
  const deletedTasks = deleteTasks.run(cutoffTime);
  console.log(`已删除任务: ${deletedTasks.changes}`);
});

tx();

const elapsed = Date.now() - begin;
console.log(`\n删除完成，耗时 ${elapsed}ms`);

// 验证
const remainingDone = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'done'").get() as any;
console.log(`剩余 done 任务数: ${remainingDone.c}`);

// 检查pending任务
const pendingCount = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'pending'").get() as any;
console.log(`剩余 pending 任务数: ${pendingCount.c}`);

db.close();
