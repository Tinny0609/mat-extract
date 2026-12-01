// 测试编码修复
const testCases = [
  '涓崕浜烘皯鍏卞拰鍥?',  // 应为"中华人民共和"
  '浼樿川纰崇礌缁撴瀯閽?',  // 应为"优质碳素结构钢"
  '鐑涧閽㈡澘鍜岄挗甯?',  // 应为"热轧钢板和钢带"
];

console.log('=== 测试各种编码转换 ===\n');

for (const testText of testCases) {
  console.log(`原始文本: ${testText}`);
  
  // 1. UTF-8 → Latin1 → UTF-8（标准方案）
  const latin1Buf = Buffer.from(testText, 'latin1');
  const latin1ToUtf8 = latin1Buf.toString('utf8');
  const latin1ChineseCount = (latin1ToUtf8.match(/[\u4e00-\u9fff]/g) || []).length;
  console.log(`UTF-8→Latin1→UTF-8: ${latin1ToUtf8}`);
  console.log(`  汉字数: ${latin1ChineseCount}`);
  
  // 2. 尝试检测是否是某种双字节编码问题
  const utf8Bytes = Buffer.from(testText, 'utf8');
  console.log(`UTF-8字节长度: ${utf8Bytes.length}`);
  
  // 3. 尝试反转字节顺序
  const reversed = Buffer.from([...utf8Bytes].reverse());
  const reversedUtf8 = reversed.toString('utf8');
  console.log(`字节反转后: ${reversedUtf8}`);
  
  // 4. 尝试每两个字节组合
  let twoByteCombined = '';
  for (let i = 0; i < utf8Bytes.length - 1; i += 2) {
    const combined = utf8Bytes[i] << 8 | utf8Bytes[i + 1];
    if (combined >= 0x4e00 && combined <= 0x9fff) {
      twoByteCombined += String.fromCharCode(combined);
    } else {
      twoByteCombined += '?';
    }
  }
  console.log(`双字节重组: ${twoByteCombined}`);
  
  // 5. 检查字节值范围
  console.log(`字节值: [${utf8Bytes.join(', ')}]`);
  
  console.log('---');
}

// 特殊测试：检查是否是 UTF-8 被错误解码
console.log('\n=== 特殊编码测试 ===\n');

const knownChinese = '中华人民共和国';
const knownUtf8 = Buffer.from(knownChinese, 'utf8');
console.log(`"${knownChinese}" 的 UTF-8 字节: [${knownUtf8.join(', ')}]`);

// 模拟错误解码
const wrongDecoded = knownUtf8.toString('latin1');
console.log(`错误解码为 Latin1: ${wrongDecoded}`);

// 再转换回来
const fixed = Buffer.from(wrongDecoded, 'latin1').toString('utf8');
console.log(`再转换回 UTF-8: ${fixed}`);
