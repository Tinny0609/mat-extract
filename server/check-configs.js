const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, 'data', 'mat-extract.db');
const db = new Database(dbPath);

console.log('=== model_configs ===');
const models = db.prepare("SELECT id, name, provider FROM model_configs").all();
models.forEach(m => console.log('  ', m.id, '|', m.name, '|', m.provider));

console.log('\n=== prompt_templates ===');
const prompts = db.prepare("SELECT id, name FROM prompt_templates").all();
prompts.forEach(p => console.log('  ', p.id, '|', p.name));

console.log('\n=== field_configs ===');
const fields = db.prepare("SELECT id, name, fields FROM field_configs").all();
fields.forEach(f => console.log('  ', f.id, '|', f.name, '| fields JSON len:', (f.fields || '').length));
