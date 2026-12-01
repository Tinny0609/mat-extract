
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 当前模型配置 ===\n');

const models = db.prepare('SELECT id, name, provider, model_id, base_url, api_key, max_tokens FROM model_configs').all() as any[];
for (const m of models) {
  console.log(`  ${m.name}:`);
  console.log(`    id: ${m.id}`);
  console.log(`    provider: ${m.provider}`);
  console.log(`    model_id: ${m.model_id}`);
  console.log(`    base_url: ${m.base_url}`);
  console.log(`    api_key: ${m.api_key?.slice(0, 15)}...`);
  console.log();
}

db.close();
