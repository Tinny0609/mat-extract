import { db } from './src/db';
import { extractionTasks, uploadedFiles } from './src/db/schema';
import { sql } from 'drizzle-orm';
import * as fs from 'fs';
import * as path from 'path';

/**
 * 导出数据库中所有文件名，用于与待处理文件对比
 */
async function exportSubmittedFileNames() {
  const allFileNames = await db
    .select({
      originalFileName: extractionTasks.originalFileName,
    })
    .from(extractionTasks);

  const uniqueNames = new Set(allFileNames.map(t => t.originalFileName).filter(Boolean));
  
  const outputFile = 'W:/数据/导出结果/_已提交文件名列表.json';
  const outputDir = path.dirname(outputFile);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  
  fs.writeFileSync(outputFile, JSON.stringify(Array.from(uniqueNames), null, 2), 'utf-8');
  
  console.log(`已提交的不同文件名: ${uniqueNames.size} 个`);
  console.log(`已保存到: ${outputFile}`);
}

exportSubmittedFileNames().catch(console.error);
