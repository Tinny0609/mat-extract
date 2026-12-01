import { db } from './src/db';
import { extractionTasks, uploadedFiles } from './src/db/schema';
import { sql, desc } from 'drizzle-orm';

(async () => {
  // 统计不同文件名的数量
  const fileNameCounts = await db
    .select({
      originalFileName: extractionTasks.originalFileName,
      count: sql<number>`count(*)`,
    })
    .from(extractionTasks)
    .groupBy(extractionTasks.originalFileName)
    .orderBy(sql`count(*) DESC`)
    .limit(20);
  
  console.log('重复最多的文件名（Top 20）:');
  for (const f of fileNameCounts) {
    console.log(`  ${f.count}x - ${f.originalFileName?.substring(0, 60)}`);
  }
  
  // 统计有多少个不同的文件名
  const distinctCount = await db
    .select({ count: sql<number>`count(DISTINCT original_file_name)` })
    .from(extractionTasks);
  
  console.log(`\n不同文件名数量: ${distinctCount[0].count}`);
  
  // 统计总任务数
  const totalCount = await db
    .select({ count: sql<number>`count(*)` })
    .from(extractionTasks);
  
  console.log(`总任务数: ${totalCount[0].count}`);
  console.log(`重复任务数: ${totalCount[0].count - distinctCount[0].count}`);
  
  // 按状态统计不同文件名数量
  const doneDistinct = await db
    .select({ count: sql<number>`count(DISTINCT original_file_name)` })
    .from(extractionTasks)
    .where(sql`status = 'done'`);
  
  console.log(`\n已完成的不同文件名数量: ${doneDistinct[0].count}`);
})();
