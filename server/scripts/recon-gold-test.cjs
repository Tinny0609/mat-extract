const Database = require('better-sqlite3');
const db = new Database('D:/TRAE/mat-extract/server/data/mat-extract.db', { readonly: true });

console.log('=== 模板 {text} 占位符检查 ===');
const tpls = db.prepare('SELECT id, name, system_prompt, user_prompt_template FROM prompt_templates ORDER BY name').all();
for (const t of tpls) {
  const s = t.system_prompt || '';
  const u = t.user_prompt_template || '';
  const inS = /\{text\}/.test(s);
  const inU = /\{text\}/.test(u);
  const inFields = /\{fields\}/.test(s) || /\{fields\}/.test(u);
  console.log(`  ${inS || inU ? 'OK ' : '缺!'} ${t.name}`);
  console.log(`      sys {text}=${inS} user {text}=${inU} {fields}=${inFields}`);
}

console.log('\n=== 「材料标准数据提取」完整内容 ===');
const m = db.prepare("SELECT * FROM prompt_templates WHERE name='材料标准数据提取'").get();
console.log('--- SYSTEM ---');
console.log(m.system_prompt);
console.log('--- USER ---');
console.log(m.user_prompt_template);

db.close();
