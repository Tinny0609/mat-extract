
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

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

// 检查当前各表状态
const taskCount = db.prepare(`
  SELECT COUNT(*) as c
  FROM extraction_tasks t
  WHERE t.updated_at > ?
    AND NOT EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
`).get(cutoffTime) as any;

const resultCount = db.prepare(`
  SELECT COUNT(*) as c
  FROM extraction_results er
  WHERE er.task_id IN (
    SELECT t.id FROM extraction_tasks t
    WHERE t.updated_at > ?
      AND NOT EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
  )
`).get(cutoffTime) as any;

const compCount = db.prepare(`
  SELECT COUNT(*) as c
  FROM comparison_results cr
  WHERE cr.task_id IN (
    SELECT t.id FROM extraction_tasks t
    WHERE t.updated_at > ?
      AND NOT EXISTS (SELECT 1 FROM material_records r WHERE r.task_id = t.id)
  )
`).get(cutoffTime) as any;

console.log(`待删除任务数: ${taskCount.c}`);
console.log(`待删除提取结果数: ${resultCount.c}`);
console.log(`待删除比较结果数: ${compCount.c}`);

// 总任务数
const totalDone = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'done'").get() as any;
console.log(`\n总 done 任务数: ${totalDone.c}`);

db.close();
