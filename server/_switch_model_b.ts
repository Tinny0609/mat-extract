
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 将 Model B 也切换为豆包 ===\n');

// 找到 Model B
const modelB = db.prepare("SELECT * FROM model_configs WHERE name LIKE '%Model B%'").get() as any;
const doubaoC = db.prepare("SELECT * FROM model_configs WHERE name LIKE '%Model C%'").get() as any;

if (modelB && doubaoC) {
  console.log(`Model B 当前: ${modelB.provider} / ${modelB.model_id}`);
  console.log(`豆包 Model C: ${doubaoC.provider} / ${doubaoC.model_id}`);
  
  // 更新 Model B 为豆包配置
  const result = db.prepare(`
    UPDATE model_configs 
    SET provider = ?, model_id = ?, api_key = ?, base_url = ?, max_tokens = ?, name = ?
    WHERE id = ?
  `).run(
    doubaoC.provider,
    doubaoC.model_id,
    doubaoC.api_key,
    doubaoC.base_url,
    doubaoC.max_tokens,
    '豆包 (Model B)',
    modelB.id
  );
  
  console.log(`\n已更新 Model B，影响行数: ${result.changes}`);
}

// 验证
console.log('\n当前模型配置:');
const all = db.prepare('SELECT name, provider, model_id FROM model_configs').all() as any[];
for (const m of all) {
  console.log(`  ${m.name}: ${m.provider} / ${m.model_id}`);
}

db.close();
