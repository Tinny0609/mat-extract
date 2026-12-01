/**
 * 修复图片导入 — description是对象需要JSON.stringify
 */
import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import * as fs from 'fs';
import * as path from 'path';

const DB_PATH = path.join(__dirname, '..', 'data', 'mat-extract.db');
const EXTRACTED_DATA_DIR = 'w:\\数据\\文献\\低密度钢_交付文件\\output\\full_extraction\\extracted_data';
const IMAGES_DIR = 'w:\\数据\\文献\\低密度钢_交付文件\\output\\full_extraction\\images';

function safeStr(s: any, max: number): string {
  if (s === undefined || s === null) return '';
  if (typeof s === 'object') return JSON.stringify(s).substring(0, max);
  return String(s).substring(0, max);
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');

// 获取已导入的低密度钢任务 (project_id匹配)
const tasks = db.prepare(`SELECT id, file_id, original_file_name FROM extraction_tasks WHERE original_file_name LIKE '%.pdf' AND project_id IS NOT NULL`).all() as any[];
console.log('已导入任务数:', tasks.length);

// 获取已有图片数
const existingImgCount = db.prepare(`SELECT count(*) as cnt FROM extracted_images`).get() as any;
console.log('已有图片数:', existingImgCount.cnt);

// 构建pdfId -> taskId/fileId 映射
const taskMap = new Map<string, { taskId: string; fileId: string }>();
for (const t of tasks) {
  const pdfId = (t.original_file_name || '').replace('.pdf', '');
  taskMap.set(pdfId, { taskId: t.id, fileId: t.file_id });
}

const insertImage = db.prepare(`INSERT INTO extracted_images (id, task_id, record_id, source_file_id, image_name, image_path, image_caption, image_description, page_number, image_index, mime_type, file_size, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

const jsonFiles = fs.readdirSync(EXTRACTED_DATA_DIR).filter(f => f.endsWith('.json'));
let imageCount = 0;
let errorCount = 0;
let skipped = 0;

// 分批事务
const BATCH = 200;
for (let batchStart = 0; batchStart < jsonFiles.length; batchStart += BATCH) {
  const batchEnd = Math.min(batchStart + BATCH, jsonFiles.length);
  const batchFiles = jsonFiles.slice(batchStart, batchEnd);

  const tx = db.transaction(() => {
    for (const jsonFile of batchFiles) {
      const pdfId = jsonFile.replace('.json', '');
      const taskInfo = taskMap.get(pdfId);
      if (!taskInfo) { skipped++; continue; }

      try {
        const data = JSON.parse(fs.readFileSync(path.join(EXTRACTED_DATA_DIR, jsonFile), 'utf-8'));
        const images = data.images || [];
        const ts = new Date().toISOString();

        for (let imgIdx = 0; imgIdx < images.length; imgIdx++) {
          const img = images[imgIdx];
          const imgId = uuidv4();
          const imgPath = img.file_path || path.join(IMAGES_DIR, pdfId, img.image_id || `img_${imgIdx}`);
          let imgSize = 0;
          try { if (fs.existsSync(imgPath)) imgSize = fs.statSync(imgPath).size; } catch {}

          insertImage.run(
            imgId, taskInfo.taskId, null, taskInfo.fileId,
            img.image_id || `img_${imgIdx}`, imgPath,
            safeStr(img.caption, 500),
            safeStr(img.description, 1000),
            img.page_number || null, imgIdx, 'image/png', imgSize, ts
          );
          imageCount++;
        }
      } catch (err) {
        errorCount++;
        if (errorCount <= 3) console.error('  错误', jsonFile, (err as Error).message);
      }
    }
  });

  tx();
  if (batchEnd % 400 === 0 || batchEnd === jsonFiles.length) {
    console.log(`  进度: ${batchEnd}/${jsonFiles.length} 图片:${imageCount} 错误:${errorCount} 跳过:${skipped}`);
  }
}

// 更新项目统计
const projectId = db.prepare(`SELECT id FROM projects WHERE name = '低密度钢文献数据提取'`).get() as any;
if (projectId) {
  const imgCnt = db.prepare(`SELECT count(*) as cnt FROM extracted_images WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?)`).get(projectId.id) as any;
  console.log('\n低密度钢图片总数:', imgCnt.cnt);
}

const totalImg = db.prepare(`SELECT count(*) as cnt FROM extracted_images`).get() as any;
console.log('数据库图片总数:', totalImg.cnt);

db.close();
console.log('\n=== 图片修复完成 ===');
