import Database from 'better-sqlite3';

const db = new Database('D:\\TRAE\\mat-extract\\server\\data\\mat-extract.db');

const taskId = 'c171aa05-ede4-4069-b53d-9d8c2f076ee8';

// 1. 任务状态
console.log('=== 任务状态 ===');
const task = db.prepare(`
  SELECT id, title, status, progress_stage, progress_current, progress_total, error_message, created_at, updated_at
  FROM extraction_tasks WHERE id = ?
`).get(taskId);
console.log(task);

// 2. Model B 各批次结果
console.log('\n=== Model B (qwen-plus) 各批次提取结果 ===');
const modelBResults = db.prepare(`
  SELECT batch_index, LENGTH(result_json) as len, result_json
  FROM extraction_results
  WHERE task_id = ? AND model = 'model_b'
  ORDER BY batch_index
`).all(taskId);

let allGrades: string[] = [];
for (const r of modelBResults as any[]) {
  try {
    const parsed = JSON.parse(r.result_json);
    if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].grade_name) {
      console.log(`批次 ${r.batch_index}: ${parsed.length}条记录, 牌号: ${parsed.map((p: any) => p.grade_name).join(', ')}`);
      allGrades = allGrades.concat(parsed.map((p: any) => p.grade_name));
    } else {
      console.log(`批次 ${r.batch_index}: 空 (${r.len}字节)`);
    }
  } catch (e) {
    console.log(`批次 ${r.batch_index}: 解析失败 (${r.len}字节)`);
  }
}

console.log('\n=== Model B 总计 ===');
console.log(`去重前: ${allGrades.length} 条`);
const unique = [...new Set(allGrades)];
console.log(`去重后: ${unique.length} 条`);
console.log(`牌号列表: ${unique.join(', ')}`);

// 3. Model A 结果
console.log('\n=== Model A (deepseek) 提取结果 ===');
const modelAResults = db.prepare(`
  SELECT batch_index, LENGTH(result_json) as len, result_json
  FROM extraction_results
  WHERE task_id = ? AND model = 'model_a'
  ORDER BY batch_index
`).all(taskId);

let allGradesA: string[] = [];
for (const r of modelAResults as any[]) {
  try {
    const parsed = JSON.parse(r.result_json);
    if (Array.isArray(parsed) && parsed.length > 0) {
      console.log(`批次 ${r.batch_index}: ${parsed.length}条记录`);
      allGradesA = allGradesA.concat(parsed.map((p: any) => p.grade_name));
    }
  } catch (e) {}
}
console.log(`Model A 牌号: ${[...new Set(allGradesA)].join(', ')}`);

db.close();
