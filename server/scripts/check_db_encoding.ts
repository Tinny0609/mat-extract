// 检查数据库中数据的实际编码
import { db } from '../src/db';
import { extractionResults } from '../src/db/schema';
import { eq } from 'drizzle-orm';

async function checkEncoding() {
  const results = await db
    .select()
    .from(extractionResults)
    .where(eq(extractionResults.taskId, 'e2afb69e-2a13-4768-aa61-5ee8fa36de42'));

  if (results.length === 0) {
    console.log('未找到任务结果');
    return;
  }

  const resultJson = results[0].resultJson;
  console.log('=== 数据库中原始数据 ===');
  console.log('前500字符:', resultJson.substring(0, 500));
  
  try {
    const parsed = JSON.parse(resultJson);
    console.log('\n=== 解析后的JSON ===');
    console.log('记录数量:', parsed.length);
    console.log('第一条记录的中文字段:');
    const firstRecord = parsed[0];
    console.log('  system_country:', firstRecord.system_country);
    console.log('  std_name:', firstRecord.std_name);
    console.log('  grade_name:', firstRecord.grade_name);
  } catch (err) {
    console.error('JSON解析失败:', err);
  }

  // 检查编码
  console.log('\n=== 编码分析 ===');
  const buffer = Buffer.from(resultJson, 'utf8');
  console.log('UTF-8字节长度:', buffer.length);
  
  // 检测是否包含乱码特征
  const hasMojibake = /[\u{100}-\u{2FF}\u{3400}-\u{4DBF}\u{E000}-\u{F8FF}]/gu.test(resultJson);
  console.log('是否包含乱码字符:', hasMojibake);
  
  // 统计中文字符
  const chineseCount = (resultJson.match(/[\u4e00-\u9fff]/g) || []).length;
  console.log('中文字符数量:', chineseCount);
}

checkEncoding().catch(console.error);
