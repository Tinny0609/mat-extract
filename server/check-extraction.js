const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, 'data', 'mat-extract.db');
const db = new Database(dbPath);

// 检查最近的提取任务和结果
console.log('=== 最近5个提取任务 ===');
const tasks = db.prepare("SELECT id, title, status, created_at FROM extraction_tasks ORDER BY created_at DESC LIMIT 5").all();
tasks.forEach(t => console.log(t.id.substring(0, 8), '|', t.status, '|', t.title.substring(0, 50)));

// 检查实际列名
console.log('\n=== extraction_results 实际列 ===');
const cols = db.prepare("PRAGMA table_info(extraction_results)").all();
cols.forEach(c => console.log('  ', c.name));

if (tasks.length > 0) {
  const taskId = tasks[0].id;
  console.log('\n=== 任务', taskId.substring(0, 8), '的提取结果 ===');
  const results = db.prepare("SELECT * FROM extraction_results WHERE task_id = ?").all(taskId);
  console.log('结果数量:', results.length);
  results.forEach((r, i) => {
    try {
      const parsed = JSON.parse(r.result_json);
      console.log(`\n批次${i+1} (${r.model}): ${parsed.length} 条记录`);
      parsed.slice(0, 3).forEach((rec, j) => {
        console.log(`  记录${j+1}:`, JSON.stringify(rec).substring(0, 300));
      });
    } catch(e) {
      console.log('解析失败');
    }
  });

  // 检查比对结果
  console.log('\n=== 比对结果 ===');
  const comparison = db.prepare("SELECT * FROM comparison_results WHERE task_id = ?").all(taskId);
  if (comparison.length > 0) {
    try {
      const parsed = JSON.parse(comparison[0].final_json);
      console.log('最终结果数量:', parsed.length);
      if (parsed.length > 0) {
        console.log('第一条:', JSON.stringify(parsed[0]).substring(0, 300));
      }
    } catch(e) {
      console.log('解析失败');
    }
  } else {
    console.log('无比对结果');
  }
}
