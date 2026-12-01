
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

// 找一个有文本内容的文件（不要太大）
const file = db.prepare(`
  SELECT f.id, f.original_name, f.file_size, length(t.ocr_text) as ocr_len
  FROM uploaded_files f
  INNER JOIN extraction_tasks t ON t.file_id = f.id
  WHERE t.status = 'done' AND length(t.ocr_text) > 1000 AND length(t.ocr_text) < 20000
  LIMIT 1
`).get() as any;

if (file) {
  console.log('找到测试文件:');
  console.log(`  ID: ${file.id}`);
  console.log(`  名称: ${file.original_name}`);
  console.log(`  OCR长度: ${file.ocr_len}`);
} else {
  console.log('未找到合适的文件');
}

db.close();
