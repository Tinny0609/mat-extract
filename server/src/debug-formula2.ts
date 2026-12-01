import * as fs from 'fs';

const content = fs.readFileSync('D:\\TRAE\\铝合金试验标准数据提取\\数据模板\\GB_T 3251-2023\\1_GB_T_3251-2023.md', 'utf-8');

// 测试公式1、8、11
for (const no of [1, 8, 11]) {
  const refPattern = `按公式（${no}）计算`;
  const refIdx = content.indexOf(refPattern);
  console.log(`\n=== 公式${no} ===`);
  console.log('引用位置:', refIdx);

  if (refIdx !== -1) {
    const searchStart = refIdx + refPattern.length;
    const searchEnd = Math.min(searchStart + 800, content.length);
    const searchText = content.substring(searchStart, searchEnd);
    
    const noPattern = new RegExp(`[（(]\\s*${no}\\s*[）)]`);
    const noMatch = searchText.match(noPattern);
    console.log('编号匹配位置:', noMatch ? noMatch.index : '无');
    
    if (noMatch) {
      const formulaEndPos = searchStart + (noMatch.index || 0) + (noMatch[0] || '').length;
      const formulaStartPos = Math.max(searchStart, formulaEndPos - 300);
      const formulaArea = content.substring(formulaStartPos, formulaEndPos);
      
      console.log('公式区域:');
      console.log('---');
      console.log(formulaArea);
      console.log('---');
      
      const doubleDollarMatch = formulaArea.match(/\$\$([\s\S]*?)\$\$/);
      console.log('双$$匹配:', doubleDollarMatch ? doubleDollarMatch[1].substring(0, 80) : '无');
      
      const tagMatch = formulaArea.match(/\$\$([\s\S]*?)\\tag\{/);
      console.log('tag匹配:', tagMatch ? tagMatch[1].substring(0, 80) : '无');
    }
  }
}
