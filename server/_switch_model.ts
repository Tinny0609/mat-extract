
import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== 切换模型配置 ===\n');

// 获取当前模型
const models = db.prepare('SELECT * FROM model_configs').all() as any[];
for (const m of models) {
  console.log(`${m.name}: ${m.provider} / ${m.model_id}`);
}

// 找到 Model A (DeepSeek) 和 豆包的配置
const modelA = models.find(m => m.name.includes('Model A') || m.provider === 'deepseek');
const doubaoModel = models.find(m => m.provider === 'doubao');

console.log(`\nModel A ID: ${modelA?.id}`);
console.log(`豆包模型 ID: ${doubaoModel?.id}`);

// 将 Model A 的配置改为豆包的配置（保留 Model A 的 ID，只改内容）
if (modelA && doubaoModel) {
  console.log('\n将 Model A 切换为豆包模型...');
  
  const stmt = db.prepare(`
    UPDATE model_configs 
    SET provider = ?, model_id = ?, api_key = ?, base_url = ?, max_tokens = ?
    WHERE id = ?
  `);
  
  const result = stmt.run(
    doubaoModel.provider,
    doubaoModel.model_id,
    doubaoModel.api_key,
    doubaoModel.base_url,
    doubaoModel.max_tokens,
    modelA.id
  );
  
  console.log(`更新了 ${result.changes} 行`);
  
  // 也更新一下名称，方便识别
  db.prepare('UPDATE model_configs SET name = ? WHERE id = ?').run(
    '豆包 (Model A)',
    modelA.id
  );
}

// 验证
console.log('\n更新后的模型配置:');
const updated = db.prepare('SELECT * FROM model_configs').all() as any[];
for (const m of updated) {
  console.log(`${m.name}: ${m.provider} / ${m.model_id}`);
}

db.close();
