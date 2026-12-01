import { db } from './src/db';
import { extractionTasks } from './src/db/schema';
import { eq, and, sql } from 'drizzle-orm';

async function main() {
  const count = await db.select({ count: sql<number>`count(*)` })
    .from(extractionTasks)
    .where(and(
      eq(extractionTasks.status, 'done'),
      eq(extractionTasks.progressStage, 'comparing')
    ));
  
  const needFix = count[0]?.count || 0;
  console.log(`需要修复的任务数: ${needFix}`);
  
  if (needFix > 0) {
    const result = await db.update(extractionTasks)
      .set({ progressStage: 'completed' })
      .where(and(
        eq(extractionTasks.status, 'done'),
        eq(extractionTasks.progressStage, 'comparing')
      ));
    console.log(`修复完成: ${result} 条记录`);
  } else {
    console.log('没有需要修复的记录');
  }
}

main().catch(console.error);
