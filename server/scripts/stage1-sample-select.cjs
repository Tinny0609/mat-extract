/**
 * 阶段1：样本筛选 v6（定稿）—— 成分表区域局部密度
 * 只在「化学成分」关键词 ±1500 字符窗口内统计元素-数值对
 */
const Database = require('better-sqlite3');
const db = new Database('D:/TRAE/mat-extract/server/data/mat-extract.db', { readonly: true });

const TPL_ID = 'abbbebe6-a8cb-4706-a015-944ce7460bf4';

// 元素 + 小数（如 C 0.02 / Cr 18.28），要求小数以降低误匹配
const ELEM_RE = /\b(C|Si|Mn|P|S|Cr|Ni|Mo|Cu|Ti|Nb|V|Al|W|Co|B|N|Zr|Sn|Sb|As|Mg|Ca)\s{0,4}[:：]?\s{0,4}(\d+\.\d+)/g;

const SQL = `
  SELECT t.id AS task_id, t.title, t.input_text, LENGTH(t.input_text) AS text_len
  FROM extraction_tasks t
  WHERE t.prompt_template_id = ?
    AND LENGTH(t.input_text) >= 8000
    AND LENGTH(t.input_text) <= 60000
    AND (
      t.input_text LIKE '%化学成分%' OR
      t.input_text LIKE '%质量分数%' OR
      LOWER(t.input_text) LIKE '%chemical composition%'
    )
`;
const rows = db.prepare(SQL).all(TPL_ID);
console.log('候选池: ' + rows.length);

/** 提取成分表窗口内元素对数 */
function compositionWindowScore(text) {
  const WINDOW = 1500;
  const spans = [];
  const reKw = /化学成分|质量分数|chemical composition/gi;
  let m;
  while ((m = reKw.exec(text)) !== null) {
    spans.push([Math.max(0, m.index - 200), Math.min(text.length, m.index + WINDOW)]);
  }
  if (spans.length === 0) return { pairs: 0, uniq: 0, windows: 0, sample: '' };
  // 合并重叠窗口
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [spans[0]];
  for (let i = 1; i < spans.length; i++) {
    const last = merged[merged.length - 1];
    if (spans[i][0] <= last[1]) last[1] = Math.max(last[1], spans[i][1]);
    else merged.push(spans[i]);
  }
  const chunks = merged.map(([s, e]) => text.slice(s, e));
  const joined = chunks.join('\n');
  ELEM_RE.lastIndex = 0;
  const all = joined.match(ELEM_RE) || [];
  const uniq = new Set();
  ELEM_RE.lastIndex = 0;
  let mm;
  while ((mm = ELEM_RE.exec(joined)) !== null) uniq.add(mm[1]);
  return { pairs: all.length, uniq: uniq.size, windows: merged.length, sample: joined.slice(0, 900) };
}

const seen = new Set();
const scored = [];
for (const r of rows) {
  const key = (r.title || '').replace(/ - .*$/, '').trim();
  if (seen.has(key)) continue;
  seen.add(key);
  const s = compositionWindowScore(r.input_text);
  scored.push({ ...r, key, ...s, score: s.pairs + s.uniq * 3 });
}
scored.sort((a, b) => b.score - a.score);

const bands = [
  ['短 8k-15k', (l) => l >= 8000 && l < 15000],
  ['中 15k-35k', (l) => l >= 15000 && l < 35000],
  ['长 35k-60k', (l) => l >= 35000 && l < 60000],
];
for (const [label, fn] of bands) {
  const inBand = scored.filter((c) => fn(c.text_len));
  console.log(`\n--- ${label}  (池 ${inBand.length} 篇) ---`);
  for (const c of inBand.slice(0, 8)) {
    console.log(
      `  分=${String(c.score).padStart(4)} 表内元素对=${String(c.pairs).padStart(3)} 唯一元素=${String(c.uniq).padStart(2)} 窗口=${c.windows} 长=${String(c.text_len).padStart(6)} ${c.task_id}`
    );
    console.log(`      ${c.key.slice(0, 74)}`);
  }
}

// 输出 Top1 的窗口原文以便确认
const top = scored.filter((c) => c.pairs >= 8)[0];
if (top) {
  console.log(`\n\n===== 最高分样本窗口原文: ${top.key.slice(0, 60)} =====`);
  console.log(top.sample);
}
db.close();