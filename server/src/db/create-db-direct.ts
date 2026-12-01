// server/src/db/create-db-direct.ts
// 直接创建数据库文件

import Database from 'better-sqlite3';

const dbPath = 'D:\\TRAE\\matextract.db';

console.log('创建空数据库文件:', dbPath);
const db = new Database(dbPath);
db.close();

console.log('✅ 空数据库文件创建成功');