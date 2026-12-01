
import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

const DEEPSEEK_CONFIG = {
  provider: 'deepseek',
  model_id: 'deepseek-chat',
  api_key: process.env.DEEPSEEK_API_KEY || '',
  base_url: 'https://api.deepseek.com/v1',
  max_tokens: 8192,
};

console.log('=== 1. 切换所有模型为 DeepSeek-flash ===\n');

// 更新所有模型配置
const models = db.prepare('SELECT id, name FROM model_configs').all() as any[];
for (const m of models) {
  db.prepare(`
    UPDATE model_configs SET provider = ?, model_id = ?, api_key = ?, base_url = ?, max_tokens = ?, name = ?
    WHERE id = ?
  `).run(
    DEEPSEEK_CONFIG.provider,
    DEEPSEEK_CONFIG.model_id,
    DEEPSEEK_CONFIG.api_key,
    DEEPSEEK_CONFIG.base_url,
    DEEPSEEK_CONFIG.max_tokens,
    m.name.replace('豆包', 'DeepSeek').replace('文心一言', 'DeepSeek'),
    m.id
  );
  console.log(`  已更新: ${m.name} -> DeepSeek-flash`);
}

// 验证
console.log('\n当前配置:');
const updated = db.prepare('SELECT name, provider, model_id FROM model_configs').all() as any[];
for (const m of updated) {
  console.log(`  ${m.name}: ${m.provider} / ${m.model_id}`);
}

// DeepSeek 模型ID
const MODEL_A_ID = models[0]?.id || '';
const MODEL_B_ID = models[1]?.id || '';
const MODEL_C_ID = models[2]?.id || '';

// 模板配置
const TEMPLATE_STAINLESS = {
  prompt_template_id: "ee79454f-167b-4f2d-accc-b7b496caad6d",
  field_config_id: "2f7a1b8b-7c02-4ed5-8c2a-eb1bad1ae720",
  std_type: "material",
};
const TEMPLATE_PRESSURE = {
  prompt_template_id: "76b8f9fe-49da-4642-b67d-ce5bee4d1720",
  field_config_id: "425287e9-2e98-4a2d-851e-cb9bceff8d9e",
  std_type: "literature",
};

console.log('\n=== 2. 为未提取文件创建任务 ===\n');

// 用临时表加速
db.exec("DROP TABLE IF EXISTS temp.task_file_ids");
db.exec("CREATE TEMP TABLE task_file_ids AS SELECT DISTINCT file_id FROM extraction_tasks WHERE file_id IS NOT NULL");
db.exec("CREATE INDEX idx_tmp_tf ON task_file_ids(file_id)");

// 找出未提取的文件（去重，每个文件名取最新一条）
const missingFiles = db.prepare(`
  SELECT f.id, f.file_name, f.file_path, f.file_size
  FROM uploaded_files f
  WHERE f.id NOT IN (SELECT file_id FROM task_file_ids)
    AND f.file_name IS NOT NULL AND f.file_name != ''
  ORDER BY f.created_at DESC
`).all() as any[];

console.log(`未提取文件(原始): ${missingFiles.length} 条`);

// 去重
const seenNames = new Set<string>();
const uniqueMissing: any[] = [];
for (const f of missingFiles) {
  if (!seenNames.has(f.file_name)) {
    seenNames.add(f.file_name);
    uniqueMissing.push(f);
  }
}
console.log(`未提取文件(去重): ${uniqueMissing.length} 个`);

// 批量创建任务
const insertStmt = db.prepare(`
  INSERT INTO extraction_tasks (
    id, title, input_text, status, model_a, model_b, model_c,
    prompt_template_id, field_config_id, source_type, file_id,
    std_type, progress_stage, progress_current, progress_total,
    created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

let created = 0;
let errors = 0;
const startTime = Date.now();

const insertMany = db.transaction((files: any[]) => {
  for (const f of files) {
    try {
      const taskId = uuidv4();
      const now = new Date().toISOString();
      const pathStr = (f.file_path || '') + f.file_name;
      const isStainless = pathStr.includes('不锈钢') || pathStr.toLowerCase().includes('stainless');
      const template = isStainless ? TEMPLATE_STAINLESS : TEMPLATE_PRESSURE;
      const title = `${f.file_name} - ${f.file_name}`;

      insertStmt.run(
        taskId, title, '', 'pending',
        MODEL_A_ID, MODEL_B_ID, MODEL_C_ID,
        template.prompt_template_id, template.field_config_id,
        'file', f.id,
        template.std_type,
        'pending', 0, 0,
        now, now
      );
      created++;
    } catch (e: any) {
      errors++;
      if (errors <= 5) console.log(`  ❌ ${f.file_name?.slice(0, 40)}: ${e.message}`);
    }
  }
});

insertMany(uniqueMissing);

const elapsed = (Date.now() - startTime) / 1000;
console.log(`\n创建完成: ${created} 个任务, ${errors} 个失败, 耗时 ${elapsed.toFixed(1)}s`);

// 最终统计
const pending = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'pending'").get() as any;
const done = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'done'").get() as any;
const total = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks").get() as any;

console.log(`\n=== 最终统计 ===`);
console.log(`  pending: ${pending.c}`);
console.log(`  done: ${done.c}`);
console.log(`  总任务: ${total.c}`);

db.close();
