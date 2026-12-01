/**
 * 阶段2b 结果汇总（不含评分，仅统计与异常排查）
 */
const fs = require('fs');
const path = require('path');

const DIR = 'D:/TRAE/mat-extract/server/data/model-comparison/20261008030606';
const summary = JSON.parse(fs.readFileSync(path.join(DIR, 'summary.json'), 'utf8'));

// ---- 按模型汇总 ----
const byModel = new Map();
for (const s of summary) {
  if (!byModel.has(s.model)) {
    byModel.set(s.model, {
      model: s.model, samples: 0, batches: 0, fails: 0, records: 0,
      ms: 0, inTok: 0, outTok: 0, emptySamples: 0, failedSamples: 0,
    });
  }
  const m = byModel.get(s.model);
  m.samples++;
  m.batches += s.batchCount;
  m.fails += s.failCount;
  m.records += s.totalRecords;
  m.ms += s.elapsedMs;
  m.inTok += s.promptTokens;
  m.outTok += s.completionTokens;
  if (s.totalRecords === 0) m.emptySamples++;
  if (s.failCount > 0) m.failedSamples++;
}

console.log('=== 各模型汇总（12 样本 / 共 %d 批） ===', summary.reduce((a, s) => a + s.batchCount, 0));
console.log(
  '模型'.padEnd(20) + '样本  批数  失败批  记录数  零记录  均耗时  总耗时    inTok    outTok'
);
for (const m of [...byModel.values()].sort((a, b) => b.records - a.records)) {
  console.log(
    m.model.padEnd(20) +
      String(m.samples).padStart(4) +
      String(m.batches).padStart(6) +
      String(m.fails).padStart(7) +
      String(m.records).padStart(8) +
      String(m.emptySamples).padStart(7) +
      ((m.ms / m.samples / 1000).toFixed(1) + 's').padStart(8) +
      ((m.ms / 1000 / 60).toFixed(1) + 'min').padStart(9) +
      String(m.inTok).padStart(9) +
      String(m.outTok).padStart(9)
  );
}

// ---- 异常样本（失败 > 0） ----
console.log('\n=== 失败批次 > 0 的样本 ===');
for (const s of summary.filter((x) => x.failCount > 0).sort((a, b) => b.failCount - a.failCount)) {
  console.log(`  ${s.model.padEnd(20)} ${s.band.padEnd(6)} ${s.taskId.slice(0, 8)}  批=${s.batchCount} 失败=${s.failCount} 记录=${s.totalRecords} 耗时=${(s.elapsedMs / 1000).toFixed(1)}s`);
}

// ---- 零记录样本 ----
console.log('\n=== 零记录样本 ===');
for (const s of summary.filter((x) => x.totalRecords === 0)) {
  console.log(`  ${s.model.padEnd(20)} ${s.band.padEnd(6)} ${s.taskId.slice(0, 8)}  批=${s.batchCount} 失败=${s.failCount} 耗时=${(s.elapsedMs / 1000).toFixed(1)}s`);
}

// ---- 抽样打印失败原因 ----
console.log('\n=== 失败原因抽样 ===');
const rawDir = path.join(DIR, 'raw');
let shown = 0;
for (const f of fs.readdirSync(rawDir)) {
  const p = JSON.parse(fs.readFileSync(path.join(rawDir, f), 'utf8'));
  for (const b of p.batches) {
    if (!b.ok && shown < 8) {
      console.log(`  ${p.model} / ${p.taskId.slice(0, 8)} / 批${b.index}: ${String(b.error).slice(0, 180)}`);
      shown++;
    }
  }
  if (shown >= 8) break;
}