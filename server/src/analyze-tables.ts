import * as fs from 'fs';

const content = fs.readFileSync(
  'D:\\TRAE\\铝合金试验标准数据提取\\数据模板\\GB_T 3251-2023\\1_GB_T_3251-2023.md',
  'utf-8'
);

// 提取所有表格
const tableRegex = /<table[^>]*>([\s\S]*?)<\/table>/gi;
let match;
let tableIndex = 0;

while ((match = tableRegex.exec(content)) !== null) {
  tableIndex++;
  const tableHtml = match[1];
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  const rows: string[][] = [];
  let rowMatch;

  while ((rowMatch = rowRegex.exec(tableHtml)) !== null) {
    const cellRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    const cells: string[] = [];
    let cellMatch;

    while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
      let cellText = cellMatch[1]
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .trim();
      cells.push(cellText);
    }
    rows.push(cells);
  }

  console.log(`=== 表格 ${tableIndex} === 行数: ${rows.length}`);
  if (rows.length > 0) {
    console.log('行1:', JSON.stringify(rows[0]));
    if (rows.length > 1) console.log('行2:', JSON.stringify(rows[1]));
    if (rows.length > 2) console.log('行3:', JSON.stringify(rows[2]));
    if (rows.length > 3) console.log('行4:', JSON.stringify(rows[3]));
  }
  console.log('');
}

// 分析图片
console.log('\n=== 图片统计 ===');
const imgRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
let imgMatch;
let imgCount = 0;
while ((imgMatch = imgRegex.exec(content)) !== null) {
  imgCount++;
  console.log(`图片${imgCount}: ${imgMatch[2]}`);
}
