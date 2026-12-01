/**
 * 一次性脚本：将 glm-5.3 写入 model_configs（模型对比实验需要的第 7 个模型）
 * 复用百炼（dashscope）现有 api_key
 */
const Database = require('better-sqlite3');
const { randomUUID } = require('crypto');

const db = new Database('D:/TRAE/mat-extract/server/data/mat-extract.db');
db.pragma('busy_timeout = 10000');

const qwen = db.prepare("SELECT api_key FROM model_configs WHERE provider='dashscope' AND model_id='qwen3.8-max'").get();
if (!qwen) {
  console.error('未找到 dashscope 配置，无法复用 api_key');
  process.exit(1);
}

const exist = db.prepare("SELECT id, name FROM model_configs WHERE provider='dashscope' AND model_id='glm-5.3'").get();
if (exist) {
  console.log(`已存在，跳过: ${exist.id} ${exist.name}`);
  process.exit(0);
}

const id = randomUUID();
db.prepare(
  `INSERT INTO model_configs (id, name, provider, api_key, secret_key, base_url, model_id, max_tokens, temperature, created_at, is_enabled, current_version)
   VALUES (@id, @name, @provider, @api_key, NULL, @base_url, @model_id, @max_tokens, 0.1, @created_at, 1, 1)`
).run({
  id,
  name: 'GLM-5.3 (智谱·经百炼)',
  provider: 'dashscope',
  api_key: qwen.api_key,
  base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  model_id: 'glm-5.3',
  max_tokens: 32768,
  created_at: new Date().toISOString(),
});

console.log(`已写入: id=${id}  provider=dashscope  model=glm-5.3  max=32768`);
console.log('当前 dashscope 配置:');
for (const r of db.prepare("SELECT model_id, name, max_tokens FROM model_configs WHERE provider='dashscope' AND is_enabled=1").all()) {
  console.log(`  ${r.model_id.padEnd(16)} ${r.name}`);
}
db.close();