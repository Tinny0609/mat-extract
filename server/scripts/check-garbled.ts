import Database from 'better-sqlite3';

const db = new Database('data/mat-extract.db');
const proj_id = 'a1d20a97-95a9-4a9a-91de-8161c2304cc4';

// 检查 extraction_results 中的乱码
const results = db.prepare(
  'SELECT id, task_id, result_json FROM extraction_results WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?) LIMIT 50'
).all(proj_id) as any[];

console.log(`检查 ${results.length} 条 extraction_results 中的乱码:`);
let garbledCount = 0;

for (const r of results) {
  const json = r.result_json;
  
  // 检测 Unicode 替换字符 U+FFFD
  const replacementCount = (json.match(/\uFFFD/g) || []).length;
  
  // 检测 Mojibake 模式（UTF-8 被误读为 Latin-1 的常见模式）
  const mojibakePatterns = [
    /Ã¥/g, /Ã¤/g, /Ã¶/g, /Ã¼/g, /ÃŸ/g, /Ã©/g, /Ã¨/g, /Ãª/g,
    /Ã«/g, /Ã®/g, /Ã¯/g, /Ã´/g, /Ã¹/g, /Ã»/g, /Ã¼/g, /Ã§/g,
    /â/g, /â/g, /â/g, /â/g, /â/g, /â/g, /â¬/g
  ];
  let mojibakeCount = 0;
  for (const pat of mojibakePatterns) {
    mojibakeCount += (json.match(pat) || []).length;
  }
  
  if (replacementCount > 0 || mojibakeCount > 0) {
    garbledCount++;
    console.log(`  ${r.id.substring(0, 8)}: U+FFFD=${replacementCount}, Mojibake=${mojibakeCount}`);
  }
}
console.log(`有乱码迹象: ${garbledCount} / ${results.length}\n`);

// 检查 ocr_text 中的乱码
const ocrSamples = db.prepare(
  "SELECT id, title, ocr_text FROM extraction_tasks WHERE project_id = ? AND ocr_text IS NOT NULL LIMIT 20"
).all(proj_id) as any[];

console.log(`检查 ${ocrSamples.length} 条 ocr_text 中的乱码:`);
let ocrGarbled = 0;
for (const t of ocrSamples) {
  const text = t.ocr_text;
  const replacementCount = (text.match(/\uFFFD/g) || []).length;
  const nullCount = (text.match(/\u0000/g) || []).length;
  
  if (replacementCount > 0 || nullCount > 0) {
    ocrGarbled++;
    console.log(`  ${t.title}: U+FFFD=${replacementCount}, null=${nullCount}`);
  }
}
console.log(`OCR有乱码迹象: ${ocrGarbled} / ${ocrSamples.length}\n`);

// 检查 material_records 中的乱码
const recordSamples = db.prepare(
  "SELECT id, grade_name, microstructure, chem_remark, mech_remark FROM material_records WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?) LIMIT 50"
).all(proj_id) as any[];

console.log(`检查 ${recordSamples.length} 条 material_records 中的乱码:`);
let recGarbled = 0;
for (const r of recordSamples) {
  const allText = [r.grade_name, r.microstructure, r.chem_remark, r.mech_remark].join(' ');
  const replacementCount = (allText.match(/\uFFFD/g) || []).length;
  if (replacementCount > 0) {
    recGarbled++;
    console.log(`  ${r.id.substring(0, 8)} (${r.grade_name}): U+FFFD=${replacementCount}`);
  }
}
console.log(`记录有乱码迹象: ${recGarbled} / ${recordSamples.length}`);
