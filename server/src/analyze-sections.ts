import * as fs from 'fs';

const content = fs.readFileSync(
  'D:\\TRAE\\铝合金试验标准数据提取\\数据模板\\GB_T 3251-2023\\1_GB_T_3251-2023.md',
  'utf-8'
);

// 分析引用文件章节
console.log('=== 2 规范性引用文件 ===');
const refMatch = content.match(/##\s*2\s+规范性引用文件\s*\n([\s\S]*?)(?=\n##\s*3\s+)/);
if (refMatch) {
  console.log(refMatch[1].substring(0, 1500));
}

console.log('\n\n=== 6 仪器设备 ===');
const instMatch = content.match(/##\s*6\s+仪器设备\s*\n([\s\S]*?)(?=\n##\s*7\s+)/);
if (instMatch) {
  console.log(instMatch[1].substring(0, 2000));
}

console.log('\n\n=== 9 试验步骤 ===');
const stepMatch = content.match(/##\s*9\s+试验步骤\s*\n([\s\S]*?)(?=\n##\s*10\s+)/);
if (stepMatch) {
  console.log(stepMatch[1].substring(0, 3000));
}
