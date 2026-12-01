
import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';

const dbPath = path.join(process.cwd(), 'data', 'mat-extract.db');
const db = new Database(dbPath);

// 模型和模板配置
const MODEL_A_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b";
const MODEL_B_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b";
const MODEL_C_ID = "7ee3f7b1-98b2-41b8-b2ed-560ae79c815b";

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

console.log('=== 批量提交遗漏文件（去重） ===\n');

// 步骤1：找出所有有任务的文件名
console.log('步骤1: 查找已提交的文件名...');
const submittedNames = db.prepare(`
  SELECT DISTINCT f.file_name
  FROM uploaded_files f
  INNER JOIN extraction_tasks t ON t.file_id = f.id
  WHERE f.file_name IS NOT NULL AND f.file_name != ''
`).all() as { file_name: string }[];

const submittedSet = new Set(submittedNames.map(r => r.file_name));
console.log(`  已提交文件名数: ${submittedSet.size}`);

// 步骤2：找出所有上传文件，每个文件名取最新的一个
console.log('\n步骤2: 获取去重后的上传文件...');
const allFiles = db.prepare(`
  SELECT f.id, f.file_name, f.file_path, f.file_size, f.created_at
  FROM uploaded_files f
  WHERE f.file_name IS NOT NULL AND f.file_name != ''
  ORDER BY f.created_at DESC
`).all() as any[];

console.log(`  上传文件总数: ${allFiles.length}`);

// 去重：每个文件名保留最新的一个
const seenNames = new Set<string>();
const uniqueFiles: any[] = [];
for (const f of allFiles) {
  if (!seenNames.has(f.file_name)) {
    seenNames.add(f.file_name);
    uniqueFiles.push(f);
  }
}

console.log(`  去重后文件数: ${uniqueFiles.length}`);

// 步骤3：筛选遗漏文件
console.log('\n步骤3: 筛选遗漏文件...');
const missingFiles = uniqueFiles.filter(f => !submittedSet.has(f.file_name));
console.log(`  遗漏文件数: ${missingFiles.length}`);

// 按类型分类
let stainlessCount = 0;
let pressureCount = 0;
for (const f of missingFiles) {
  const path = (f.file_path || '') + f.file_name;
  if (path.includes('不锈钢') || path.toLowerCase().includes('stainless')) {
    stainlessCount++;
  } else {
    pressureCount++;
  }
}

console.log(`\n按类型估计:`);
console.log(`  不锈钢类: ${stainlessCount}`);
console.log(`  压力容器类: ${pressureCount}`);

// 显示前30个
console.log('\n前30个遗漏文件:');
for (let i = 0; i < Math.min(30, missingFiles.length); i++) {
  const f = missingFiles[i];
  const size = (f.file_size || 0) / (1024 * 1024);
  const isStainless = (f.file_path || '') + f.file_name.includes('不锈钢');
  const type = isStainless ? '不锈钢' : '压力容器';
  console.log(`  ${i + 1}. [${type}] ${f.file_name.slice(0, 55)} (${size.toFixed(1)}MB)`);
}

// 步骤4：创建任务（需要确认）
const createCount = Math.min(missingFiles.length, 5000); // 最多5000个

console.log(`\n⚠️  准备创建 ${createCount} 个提取任务`);
console.log(`   模型: 豆包 (Model A + Model B)`);
console.log(`   预计耗时: 约 ${(createCount * 15 / 60).toFixed(0)} 小时 (按每个文件15分钟估算)`);

// 直接创建（因为是脚本，不需要交互）
console.log('\n🚀 开始创建任务...');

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
      if (errors <= 5) {
        console.log(`  ❌ ${f.file_name?.slice(0, 40)}: ${e.message}`);
      }
    }
    
    if (created > 0 && created % 500 === 0) {
      const elapsed = (Date.now() - startTime) / 1000;
      const speed = created / elapsed;
      console.log(`  已创建 ${created} 个任务 (${speed.toFixed(0)}个/秒)`);
    }
  }
});

insertMany(missingFiles.slice(0, createCount));

const elapsed = (Date.now() - startTime) / 1000;
console.log(`\n✅ 完成！`);
console.log(`  成功创建: ${created} 个任务`);
console.log(`  失败: ${errors} 个`);
console.log(`  耗时: ${elapsed.toFixed(1)} 秒`);

// 最终统计
const pending = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'pending'").get() as any;
const total = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks").get() as any;
const done = db.prepare("SELECT COUNT(*) as c FROM extraction_tasks WHERE status = 'done'").get() as any;

console.log(`\n📊 当前任务统计:`);
console.log(`  待处理 (pending): ${pending.c}`);
console.log(`  已完成 (done): ${done.c}`);
console.log(`  总任务数: ${total.c}`);

db.close();
