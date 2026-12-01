/**
 * 失败批次错误类型分布统计
 */
const fs = require('fs');
const path = require('path');

const DIR = 'D:/TRAE/mat-extract/server/data/model-comparison/20261008030606';
const rawDir = path.join(DIR, 'raw');

const errTypes = new Map();
const detail = [];

for (const f of fs.readdirSync(rawDir)) {
  const p = JSON.parse(fs.readFileSync(path.join(rawDir, f), 'utf8'));
  for (const b of p.batches) {
    if (b.ok) continue;
    const key = String(b.error).slice(0, 90);
    const k = `${p.model} :: ${key}`;
    errTypes.set(k, (errTypes.get(k) || 0) + 1);
    detail.push({ model: p.model, taskId: p.taskId.slice(0, 8), batch: b.index, attempts: b.attempts, error: String(b.error).slice(0, 160) });
  }
}

console.log('=== 失败错误类型分布 ===');
for (const [k, n] of [...errTypes.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${n}×  ${k}`);
}

console.log('\n=== 全部失败明细 ===');
for (const d of detail) {
  console.log(`  ${d.model.padEnd(20)} ${d.taskId} 批${d.batch} 尝试${d.attempts}次: ${d.error}`);
}