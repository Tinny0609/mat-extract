// 添加缺失的数据库列
import { db } from './src/db';
import { sql } from 'drizzle-orm';

async function migrate() {
  console.log('开始数据库迁移...');
  
  const migrations = [
    // extraction_tasks 表添加 project_id 列
    'ALTER TABLE extraction_tasks ADD COLUMN project_id TEXT',
    // model_configs 表添加 is_enabled 和 current_version 列
    'ALTER TABLE model_configs ADD COLUMN is_enabled INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE model_configs ADD COLUMN current_version TEXT DEFAULT "1.0.0"',
    // prompt_templates 表添加 current_version 列
    'ALTER TABLE prompt_templates ADD COLUMN current_version TEXT DEFAULT "1.0.0"',
    // field_configs 表添加缺失列
    'ALTER TABLE field_configs ADD COLUMN fields_json TEXT',
    'ALTER TABLE field_configs ADD COLUMN categories_json TEXT',
    'ALTER TABLE field_configs ADD COLUMN current_version TEXT DEFAULT "1.0.0"',
  ];
  
  for (const stmt of migrations) {
    try {
      await db.run(sql.raw(stmt));
      console.log(`✓ 执行成功: ${stmt.substring(0, 50)}...`);
    } catch (e: any) {
      if (e.message?.includes('duplicate column') || e.message?.includes('already exists')) {
        console.log(`- 列已存在，跳过: ${stmt.substring(0, 50)}...`);
      } else {
        console.log(`✗ 执行失败: ${stmt.substring(0, 50)}...`);
        console.log(`  错误: ${e.message}`);
      }
    }
  }
  
  console.log('数据库迁移完成');
  process.exit(0);
}

migrate().catch(e => {
  console.error('迁移失败:', e);
  process.exit(1);
});
