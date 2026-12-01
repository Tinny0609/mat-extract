/**
 * 阶段1收尾：打印金标准样本的成分表区域原文，供人工整理金标准
 * 用法: node scripts/stage1-gold-context.cjs <taskId> [窗口半径]
 */
const Database = require('better-sqlite3');
const db = new Database('D:/TRAE/mat-extract/server/data/mat-extract.db', { readonly: true });

const taskId = process.argv[2];
const radius = parseInt(process.argv[3] || '3000');

if (!taskId) {
  console.error('用法: node scripts/stage1-gold-context.cjs <taskId> [窗口半径]');
  process.exit(1);
}

const row = db.prepare('SELECT id, title, input_text, LENGTH(input_text) AS len FROM extraction_tasks WHERE id=?').get(taskId);
if (!row) {
  console.error('任务不存在: ' + taskId);
  process.exit(1);
}

const t = row.input_text;
console.log(`标题: ${row.title}`);
console.log(`长度: ${row.len}`);
console.log('='.repeat(100));

// 定位所有成分相关关键词
const re = /化学成分|质量分数|chemical composition/gi;
const spans = [];
let m;
while ((m = re.exec(t)) !== null) {
  spans.push([Math.max(0, m.index - 300), Math.min(t.length, m.index + radius)]);
}
if (spans.length === 0) {
  console.log('未找到成分关键词');
  process.exit(0);
}
// 合并
spans.sort((a, b) => a[0] - b[0]);
const merged = [spans[0]];
for (let i = 1; i < spans.length; i++) {
  const last = merged[merged.length - 1];
  if (spans[i][0] <= last[1]) last[1] = Math.max(last[1], spans[i][1]);
  else merged.push(spans[i]);
}

merged.forEach(([s, e], i) => {
  console.log(`\n########## 区域 ${i + 1}  (${s} - ${e}) ##########\n`);
  console.log(t.slice(s, e));
});