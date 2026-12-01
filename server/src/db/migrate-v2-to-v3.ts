// server/src/db/migrate-v2-to-v3.ts
// 数据库迁移脚本: v2.x -> v3.0
// 使用方法: npx tsx src/db/migrate-v2-to-v3.ts

import 'dotenv/config';
import Database from 'better-sqlite3';
import * as path from 'path';

const oldDbPath = path.join(__dirname, '../data/mat-extract.db');
const newDbPath = 'D:\\TRAE\\matextract.db';

async function migrate() {
  console.log('=== 数据库迁移 v2.x -> v3.0 ===');
  
  // 检查旧数据库是否存在
  const fs = await import('fs');
  if (!fs.default.existsSync(oldDbPath)) {
    console.log(`警告: 旧数据库文件不存在 ${oldDbPath}`);
    console.log('将创建新数据库');
    process.exit(0);
  }
  
  console.log(`源数据库: ${oldDbPath}`);
  console.log(`目标数据库: ${newDbPath}`);
  
  // 打开旧数据库
  const oldDb = new Database(oldDbPath);
  
  try {
    // ========== 1. 迁移 extraction_tasks ==========
    console.log('\n[1/6] 迁移 extraction_tasks...');
    const oldTasks = oldDb.prepare('SELECT * FROM extraction_tasks').all();
    console.log(`  - 找到 ${oldTasks.length} 条任务记录`);
    
    // ========== 2. 迁移 extraction_results ==========
    console.log('\n[2/6] 迁移 extraction_results...');
    const oldResults = oldDb.prepare('SELECT * FROM extraction_results').all();
    console.log(`  - 找到 ${oldResults.length} 条提取结果记录`);
    
    // ========== 3. 迁移 comparison_results ==========
    console.log('\n[3/6] 迁移 comparison_results...');
    const oldComparisons = oldDb.prepare('SELECT * FROM comparison_results').all();
    console.log(`  - 找到 ${oldComparisons.length} 条比对结果记录`);
    
    // ========== 4. 迁移 prompt_templates ==========
    console.log('\n[4/6] 迁移 prompt_templates...');
    const oldTemplates = oldDb.prepare('SELECT * FROM prompt_templates').all();
    console.log(`  - 找到 ${oldTemplates.length} 条提示词模板`);
    
    // ========== 5. 迁移 field_configs ==========
    console.log('\n[5/6] 迁移 field_configs...');
    const oldFields = oldDb.prepare('SELECT * FROM field_configs').all();
    console.log(`  - 找到 ${oldFields.length} 条字段配置`);
    
    // ========== 6. 迁移 model_configs ==========
    console.log('\n[6/6] 迁移 model_configs...');
    const oldModels = oldDb.prepare('SELECT * FROM model_configs').all();
    console.log(`  - 找到 ${oldModels.length} 条模型配置`);
    
    // 生成迁移数据文件
    const migrationData = {
      extraction_tasks: oldTasks,
      extraction_results: oldResults,
      comparison_results: oldComparisons,
      prompt_templates: oldTemplates,
      field_configs: oldFields,
      model_configs: oldModels,
      migrated_at: new Date().toISOString(),
    };
    
    const migrationDir = path.join(__dirname, '../data');
    if (!fs.default.existsSync(migrationDir)) {
      fs.default.mkdirSync(migrationDir, { recursive: true });
    }
    
    const migrationFile = path.join(migrationDir, 'migration-backup.json');
    fs.default.writeFileSync(migrationFile, JSON.stringify(migrationData, null, 2));
    console.log(`\n✅ 迁移备份已保存到: ${migrationFile}`);
    
    // 提示用户下一步操作
    console.log('\n⚠️  迁移说明:');
    console.log('1. 备份文件已生成，包含所有旧数据');
    console.log('2. 新数据库将使用 Drizzle ORM 自动创建表结构');
    console.log('3. 运行 seed.ts 将初始化默认配置');
    console.log('4. 如果需要迁移历史数据，请手动导入 migration-backup.json');
    
  } finally {
    oldDb.close();
  }
  
  console.log('\n=== 迁移检查完成 ===');
  process.exit(0);
}

migrate().catch((err) => {
  console.error('迁移失败:', err);
  process.exit(1);
});