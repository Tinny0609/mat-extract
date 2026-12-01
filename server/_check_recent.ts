import { db } from './src/db';
import { extractionTasks } from './src/db/schema';
import { desc, sql } from 'drizzle-orm';

(async () => {
  const recentDone = await db
    .select({
      id: extractionTasks.id,
      title: extractionTasks.title,
      status: extractionTasks.status,
      createdAt: extractionTasks.createdAt,
      updatedAt: extractionTasks.updatedAt,
    })
    .from(extractionTasks)
    .where(sql`status = 'done'`)
    .orderBy(desc(extractionTasks.updatedAt))
    .limit(5);
  
  console.log('最近完成的5个任务:');
  for (const t of recentDone) {
    console.log(`  ${t.id} | ${t.status} | ${t.title?.substring(0, 40)} | created: ${t.createdAt} | updated: ${t.updatedAt}`);
  }
  
  const recentPending = await db
    .select({
      id: extractionTasks.id,
      title: extractionTasks.title,
      status: extractionTasks.status,
      createdAt: extractionTasks.createdAt,
      ocrStatus: extractionTasks.ocrStatus,
    })
    .from(extractionTasks)
    .where(sql`status = 'pending'`)
    .orderBy(desc(extractionTasks.createdAt))
    .limit(5);
  
  console.log('\n最近创建的5个pending任务:');
  for (const t of recentPending) {
    console.log(`  ${t.id} | ${t.status} | ocr: ${t.ocrStatus} | ${t.title?.substring(0, 40)} | created: ${t.createdAt}`);
  }
})();
