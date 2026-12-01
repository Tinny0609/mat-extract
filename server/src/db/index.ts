import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';
import * as path from 'path';
import * as fs from 'fs';
import * as dotenv from 'dotenv';

// ===== 数据库路径解析 =====
// 核心原则：绝不使用系统环境变量中的 DB_PATH（可能被其他应用污染，导致 SQLITE_IOERR_SHMMAP）
// 1. 从 server 目录下的 .env 文件手动读取 DB_PATH（直接解析文件）
// 2. 默认路径：server/data/mat-extract.db
const serverRoot = path.join(__dirname, '..', '..'); // server/src/db -> server
const projectEnvPath = path.join(serverRoot, '.env');
let dbPathFromEnv: string | undefined;

try {
  if (fs.existsSync(projectEnvPath)) {
    const envContent = fs.readFileSync(projectEnvPath, 'utf-8');
    const parsed = dotenv.parse(envContent);
    if (parsed.DB_PATH) {
      dbPathFromEnv = parsed.DB_PATH;
    }
  }
} catch {
  // 读取 .env 失败时忽略
}

const defaultDbPath = path.join(serverRoot, 'data', 'mat-extract.db');
const dbPath = dbPathFromEnv || defaultDbPath;
const dbDir = path.dirname(dbPath);

if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const sqlite = new Database(dbPath);

// ===== 优化 PRAGMA（带 Windows 兼容降级）=====
try {
  sqlite.pragma('journal_mode = WAL');
  const actualMode = sqlite.pragma('journal_mode', { simple: true });
  if (actualMode !== 'wal') {
    throw new Error('WAL mode not supported');
  }
} catch (err) {
  sqlite.pragma('journal_mode = DELETE');
}

sqlite.pragma('synchronous = NORMAL');
sqlite.pragma('cache_size = -64000');   // 64MB
sqlite.pragma('temp_store = MEMORY');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('encoding = "UTF-8"');

export const db = drizzle(sqlite, { schema });

export * from './schema';