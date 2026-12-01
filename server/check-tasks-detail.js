const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, 'data', 'mat-extract.db');
const db = new Database(dbPath);

// 检查包含 PDF 的任务（通常有更多内容）
console.log('=== 所有已完成任务的提取统计 ===');
const tasks = db.prepare(`
  SELECT id, title, status, 
    (SELECT COUNT(*) FROM extraction_results WHERE task_id = extraction_tasks.id) as result_count,
    (SELECT result_json FROM extraction_results WHERE task_id = extraction_tasks.id ORDER BY batch_index LIMIT 1) as first_result
  FROM extraction_tasks 
  WHERE status = 'done' 
  ORDER BY created_at DESC
`).all();

tasks.forEach((t, i) => {
  let recordCount = 0;
  if (t.first_result) {
    try {
      const parsed = JSON.parse(t.first_result);
      recordCount = Array.isArray(parsed) ? parsed.length : 1;
    } catch {}
  }
  console.log(`${i+1}. ${t.title.substring(0, 40)} | 结果数: ${t.result_count}批次 | 首条结果: ${recordCount}条`);
});

// 检查一个完整任务的详情
console.log('\n=== 详细检查一个 PDF 任务 ===');
const pdfTask = db.prepare("SELECT * FROM extraction_tasks WHERE title LIKE '%GB_T%' AND status = 'done' ORDER BY created_at DESC LIMIT 1").get();
if (pdfTask) {
  console.log('任务ID:', pdfTask.id);
  console.log('输入文本长度:', (pdfTask.input_text || '').length);
  console.log('输入文本前500字:');
  console.log((pdfTask.input_text || '').substring(0, 500));
  
  console.log('\n--- 提取结果 ---');
  const results = db.prepare("SELECT * FROM extraction_results WHERE task_id = ? ORDER BY batch_index").all(pdfTask.id);
  results.forEach((r, i) => {
    const parsed = JSON.parse(r.result_json);
    console.log(`\n批次${i+1} (${r.model}): ${parsed.length} 条`);
    parsed.slice(0, 2).forEach((rec, j) => {
      console.log(`  ${j+1}:`, JSON.stringify(rec).substring(0, 300));
    });
  });
  
  // 比对结果
  console.log('\n--- 最终结果 ---');
  const comparison = db.prepare("SELECT * FROM comparison_results WHERE task_id = ?").get(pdfTask.id);
  if (comparison) {
    const parsed = JSON.parse(comparison.final_json);
    console.log('最终记录数:', parsed.length);
    parsed.slice(0, 5).forEach((rec, i) => {
      console.log(`  ${i+1}:`, JSON.stringify(rec).substring(0, 200));
    });
  }
} else {
  console.log('没有找到 PDF 任务');
}
