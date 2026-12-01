// server/tmp-collect-pages.ts
// S3 验证准备：为真实任务采集块级数据 + 页图落盘，并重算锚点
import fs from 'fs';
import axios from 'axios';
import FormData from 'form-data';
import Database from 'better-sqlite3';
import 'dotenv/config';
import { parsePaddleBlocks, saveOcrBlocks, saveOcrPages } from './src/services/ocrBlocks';
import { anchorTaskRecords } from './src/services/fieldTrace';

const baseUrl = 'https://paddleocr.aistudio-app.com/api/v2/ocr';
const token = process.env.PADDLEOCR_CLOUD_TOKEN || '';
const model = process.env.PADDLEOCR_CLOUD_MODEL || 'PaddleOCR-VL-1.6';
const db = new Database('data/mat-extract.db');

async function fetchRaw(filePath: string, fileName: string): Promise<any> {
  const fd = new FormData();
  fd.append('file', fs.readFileSync(filePath), { filename: fileName });
  fd.append('model', model);
  const create = await axios.post(`${baseUrl}/jobs`, fd, {
    headers: { ...fd.getHeaders(), Authorization: `Bearer ${token}` },
    timeout: 180000,
    maxBodyLength: Infinity,
  });
  const d = create.data?.data ?? create.data;
  const jobId = d?.job_id || d?.jobId || d?.id;
  let state = 'pending';
  let jobResult: any = null;
  let n = 0;
  while (state !== 'done' && state !== 'failed' && n < 90) {
    await new Promise((r) => setTimeout(r, 2000));
    n++;
    const st = await axios.get(`${baseUrl}/jobs/${jobId}`, { headers: { Authorization: `Bearer ${token}` } });
    jobResult = st.data;
    state = jobResult.data?.state || jobResult.state || 'pending';
    process.stdout.write(`\r  轮询: ${state} (${n})   `);
  }
  process.stdout.write('\n');
  if (state !== 'done') throw new Error('任务未完成: ' + state);
  const res = await axios.get(jobResult.data?.resultUrl?.jsonUrl, { responseType: 'arraybuffer' });
  return Buffer.from(res.data).toString('utf8');
}

(async () => {
  const tasks: [string, string][] = [
    ['3ba9bc51-d27e-4ab4-b586-fecc1abffbe2', 'w:\\数据\\文献\\低密度钢_交付文件\\文献\\902.pdf'],
    ['03317d26-ce30-4064-8ca4-ba1b15f20e78', 'w:\\数据\\文献\\低密度钢_交付文件\\文献\\1611.pdf'],
  ];

  for (const [taskId, filePath] of tasks) {
    const fileName = filePath.split(/[\\/]/).pop()!;
    const fileRow: any = db.prepare('select id from uploaded_files where file_path = ? limit 1').get(filePath);
    console.log(`\n########## ${fileName} taskId=${taskId} fileId=${fileRow?.id}`);

    const raw: any = await fetchRaw(filePath, fileName);
    const pages = parsePaddleBlocks(raw);
    console.log(`  解析：${pages.length} 页，含 imageUrl 的页数 ${pages.filter((p) => p.imageUrl).length}`);
    console.log(`  imageUrl 样例：${String(pages[0]?.imageUrl).slice(0, 100)}`);

    await saveOcrBlocks({ taskId, fileId: fileRow?.id, pages });
    const stat = await saveOcrPages({ taskId, fileId: fileRow?.id, pages });
    console.log(`  页图：${JSON.stringify(stat)}`);

    const rows: any[] = db
      .prepare('select page_num, width, height, image_path from ocr_pages where task_id = ? order by page_num limit 3')
      .all(taskId);
    rows.forEach((r) => console.log(`    p${r.page_num} ${r.width}x${r.height} ${r.image_path}`));

    const anchored = await anchorTaskRecords(taskId);
    console.log(`  锚定：${JSON.stringify(anchored.byMethod)}`);
  }
  db.close();
})().catch((e) => {
  console.error('FAIL:', e?.message || e);
  process.exit(1);
});