// server/src/db/create-empty-db.ts
// 创建空数据库文件

import 'dotenv/config';
import * as path from 'path';
import Database from 'better-sqlite3';

// 加载 .env 文件
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const dbPath = process.env.DB_PATH || 'D:\\TRAE\\mat-extract\\server\\data\\mat-extract.db';

console.log('创建空数据库文件:', dbPath);
const db = new Database(dbPath);
db.close();

console.log('✅ 空数据库文件创建成功');