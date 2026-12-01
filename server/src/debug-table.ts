import * as fs from 'fs';

const content = fs.readFileSync('D:\\TRAE\\铝合金试验标准数据提取\\数据模板\\GB_T 3251-2023\\1_GB_T_3251-2023.md', 'utf-8');

const tableRegex = /<table[^>]*>([\s\S]*?)<\/table>/gi;
let tableMatch;
let tableIndex = 0;

while ((tableMatch = tableRegex.exec(content)) !== null) {
  tableIndex++;
  const tableHtml = tableMatch[1];
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch;
  let rowIndex = 0;
  
  console.log(`\n=== 表${tableIndex} ===`);
  
  while ((rowMatch = rowRegex.exec(tableHtml)) !== null) {
    rowIndex++;
    const rowHtml = rowMatch[1];
    const cellRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let cellMatch;
    const cells: string[] = [];
    
    while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
      let cellText = cellMatch[1]
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim();
      cells.push(cellText);
    }
    
    console.log(`行${rowIndex}:`, JSON.stringify(cells));
  }
  
  if (tableIndex >= 3) break;
}
