// server/src/db/create-tables.ts
// 简单的表创建脚本

import 'dotenv/config';
import { db } from './index';
import { sql } from 'drizzle-orm';

async function createTables() {
  console.log('=== 创建数据库表 ===');
  
  // Drizzle ORM 会自动创建表结构
  // 我们只需要运行一次 seed.ts，它会自动触发表创建
  
  console.log('提示: 表结构将在首次运行 seed.ts 时自动创建');
  console.log('请运行: npx tsx src/db/seed.ts');
  
  process.exit(0);
}

createTables();