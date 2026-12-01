
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== OCR 状态统计 ===\n');

const byOcrStatus = db.prepare("SELECT ocr_status, status, COUNT(*) as c FROM extraction_tasks GROUP BY ocr_status, status ORDER BY c DESC").all() as any[];
for (const row of byOcrStatus) {
  console.log(`  ocr=${row.ocr_status}, task=${row.status}: ${row.c}`);
}

console.log('\n=== 待OCR任务(ocr=pending/processing且task=pending) ===');
const pendingOcr = db.prepare(`
  SELECT COUNT(*) as c FROM extraction_tasks 
  WHERE ocr_status IN ('pending', 'processing') AND status = 'pending'
`).get() as any;
console.log(`  数量: ${pendingOcr.c}`);

console.log('\n=== 最新更新时间(最近的20个pending OCR任务) ===');
const recent = db.prepare(`
  SELECT id, title, ocr_status, status, updated_at FROM extraction_tasks 
  WHERE ocr_status IN ('pending', 'processing') AND status = 'pending'
  ORDER BY updated_at DESC LIMIT 20
`).all() as any[];
for (const r of recent) {
  console.log(`  ${r.updated_at} | ${r.ocr_status}/${r.status} | ${r.title?.substring(0, 60)}`);
}

db.close();
