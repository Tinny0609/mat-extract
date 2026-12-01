import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: '../.env' });

// 数据库路径：优先环境变量，缺省指向项目内 data 目录（跨平台兼容）
// 注：drizzle-kit 以当前工作目录解析；默认与 server/src/db/index.ts 保持一致
const defaultDbPath = path.join(process.cwd(), 'data', 'matextract.db');

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle/migrations',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.DB_PATH || defaultDbPath,
  },
});