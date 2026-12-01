import * as fs from 'fs';

const content = fs.readFileSync('D:\\TRAE\\铝合金试验标准数据提取\\数据模板\\GB_T 3251-2023\\1_GB_T_3251-2023.md', 'utf-8');

for (let no = 1; no <= 11; no++) {
  const pattern = `（${no}）`;
  const idx = content.indexOf(pattern);
  console.log(`\n=== 公式${no} ===`);
  console.log('位置:', idx);

  if (idx !== -1) {
    const beforeText = content.substring(Math.max(0, idx - 300), idx);
    console.log('前面的文本:');
    console.log('---');
    console.log(beforeText);
    console.log('---');
    
    const doubleDollarMatch = beforeText.match(/\$\$([\s\S]*?)\$\$\s*$/);
    console.log('双$$匹配:', doubleDollarMatch ? doubleDollarMatch[1].substring(0, 50) : '无');
    
    const tagMatch = beforeText.match(/\$\$([\s\S]*?)\\tag\{/);
    console.log('tag匹配:', tagMatch ? tagMatch[1].substring(0, 50) : '无');
    
    const singleDollarMatch = beforeText.match(/\$([^$\n]+)\$\s*$/);
    console.log('单$匹配:', singleDollarMatch ? singleDollarMatch[1].substring(0, 50) : '无');
    
    const dotsMatch = beforeText.match(/([^\n]+?)\s*[·・⋯.…]+\s*$/);
    console.log('点号匹配:', dotsMatch ? dotsMatch[1].substring(0, 50) : '无');
  }
}
