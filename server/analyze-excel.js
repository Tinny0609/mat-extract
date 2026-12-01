const XLSX = require('xlsx');
const path = require('path');

const excelPath = 'W:\\Trae\\抗氢钢\\2026527 文献数据挖掘示例-天然气掺氢对X52M管材和焊缝力学性能指标影响研究\\2026527 文献数据挖掘示例-天然气掺氢对X52M管材和焊缝力学性能指标影响研究.xlsx';

try {
  const workbook = XLSX.readFile(excelPath);
  
  console.log('=== Excel 工作表列表 ===');
  console.log('工作表数量:', workbook.SheetNames.length);
  workbook.SheetNames.forEach((name, index) => {
    console.log(`  ${index + 1}. ${name}`);
  });
  
  console.log('\n=== 各工作表详细信息 ===\n');
  
  workbook.SheetNames.forEach(sheetName => {
    const worksheet = workbook.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
    
    console.log(`【工作表: ${sheetName}】`);
    console.log(`行数: ${jsonData.length}`);
    
    if (jsonData.length > 0) {
      console.log(`列数: ${jsonData[0].length}`);
      console.log('\n表头行:');
      jsonData[0].forEach((col, idx) => {
        console.log(`  列${idx + 1}: ${col || '(空)'}`);
      });
      
      if (jsonData.length > 1) {
        console.log('\n示例数据行 (第2行):');
        jsonData[1].forEach((cell, idx) => {
          console.log(`  列${idx + 1}: ${cell !== undefined && cell !== null ? cell : '(空)'}`);
        });
      }
      
      if (jsonData.length > 2) {
        console.log('\n示例数据行 (第3行):');
        jsonData[2].forEach((cell, idx) => {
          console.log(`  列${idx + 1}: ${cell !== undefined && cell !== null ? cell : '(空)'}`);
        });
      }
    }
    
    console.log('\n' + '='.repeat(60) + '\n');
  });
  
} catch (error) {
  console.error('读取Excel文件失败:', error.message);
}
