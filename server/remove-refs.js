const fs = require('fs');
const path = require('path');

const schemaPath = path.join(__dirname, 'src', 'db', 'schema.ts');
let content = fs.readFileSync(schemaPath, 'utf8');

// 移除所有 .references(...) 调用 - 贪婪匹配但限制范围
// 格式1: .references(() => xxx.id, { onDelete: 'cascade' })
// 格式2: .references(() => xxx.id, { onDelete: 'set null' })
// 用正则匹配并移除
content = content.replace(/\.references\(\(\) => \w+\.id(?:, \{[^}]+\})?\)/g, '');

fs.writeFileSync(schemaPath, content);
console.log('Done removing .references() calls');
