/**
 * 添加数据库索引
 * 运行: npx tsx scripts/add-indexes.ts
 */
import { db } from '../src/db';
import { logger } from '../src/utils/logger';

async function addIndexes() {
  const indexes = [
    // material_records 表索引
    'CREATE INDEX IF NOT EXISTS idx_material_records_task_id ON material_records(task_id)',
    'CREATE INDEX IF NOT EXISTS idx_material_records_grade_name ON material_records(grade_name)',
    'CREATE INDEX IF NOT EXISTS idx_material_records_std_no ON material_records(std_no)',
    'CREATE INDEX IF NOT EXISTS idx_material_records_task_grade ON material_records(task_id, grade_name)',
    'CREATE INDEX IF NOT EXISTS idx_material_records_created ON material_records(created_at)',
    
    // extraction_tasks 表索引
    'CREATE INDEX IF NOT EXISTS idx_extraction_tasks_status ON extraction_tasks(status)',
    'CREATE INDEX IF NOT EXISTS idx_extraction_tasks_created ON extraction_tasks(created_at)',
    
    // extraction_results 表索引
    'CREATE INDEX IF NOT EXISTS idx_extraction_results_task_id ON extraction_results(task_id)',
    
    // comparison_results 表索引
    'CREATE INDEX IF NOT EXISTS idx_comparison_results_task_id ON comparison_results(task_id)',
    
    // extraction_blobs 表索引
    'CREATE INDEX IF NOT EXISTS idx_extraction_blobs_record_id ON extraction_blobs(record_id)',
  ];

  let successCount = 0;
  let skipCount = 0;
  let errorCount = 0;

  for (const sql of indexes) {
    try {
      await db.run(sql);
      const indexName = sql.match(/idx_\w+/)?.[0] || 'unknown';
      logger.info(`✓ 索引 ${indexName} 创建成功`);
      successCount++;
    } catch (err: any) {
      if (err.message?.includes('already exists')) {
        const indexName = sql.match(/idx_\w+/)?.[0] || 'unknown';
        logger.info(`- 索引 ${indexName} 已存在，跳过`);
        skipCount++;
      } else {
        logger.error(`✗ 索引创建失败: ${sql}`, err.message);
        errorCount++;
      }
    }
  }

  logger.info(`\n索引创建完成: 成功=${successCount}, 跳过=${skipCount}, 失败=${errorCount}`);
  
  if (errorCount > 0) {
    logger.warn('部分索引创建失败，请检查数据库权限或表是否存在');
  }
}

addIndexes().catch(err => {
  logger.error('索引创建脚本执行失败', err.message);
  process.exit(1);
});
