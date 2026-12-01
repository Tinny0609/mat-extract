const Database = require('better-sqlite3');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const dbPath = path.join(__dirname, 'data', 'mat-extract.db');
const db = new Database(dbPath);

// 检查 prompt_templates 表
try {
  const count = db.prepare('SELECT COUNT(*) as cnt FROM prompt_templates').get();
  console.log('prompt_templates 数量:', count.cnt);
  
  if (count.cnt === 0) {
    console.log('添加默认 prompt 模板...');
    const defaultPrompt = `你是一名专业的材料标准数据提取助手。请从以下文档内容中提取结构化数据，按要求提取材料标准信息。`;
    const defaultUserPrompt = `请分析以下材料标准文档内容，提取关键信息并以 JSON 数组格式返回。每个材料牌号为一条记录。

文档内容:
{input_text}

请按以下 JSON 数组格式返回:
[
  {
    "牌号": "...",
    "材料号": "...",
    ...
  }
]`;
    const now = new Date().toISOString();
    const stmt = db.prepare('INSERT INTO prompt_templates (id, name, system_prompt, user_prompt_template, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    stmt.run(uuidv4(), '默认材料标准提取模板', defaultPrompt, defaultUserPrompt, 1, now, now);
    console.log('已添加默认 prompt 模板');
  } else {
    console.log('prompt_templates 已存在数据，无需添加');
  }
} catch(e) {
  console.log('Error:', e.message);
}
