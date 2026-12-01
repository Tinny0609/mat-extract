// 分析乱码模式
const testText = '涓崕浜烘皯鍏卞拰鍥?';
const utf8Bytes = Buffer.from(testText, 'utf8');

console.log('=== 乱码分析 ===');
console.log(`原始文本: ${testText}`);
console.log(`字节长度: ${utf8Bytes.length}`);
console.log(`字节值: [${utf8Bytes.join(', ')}]`);

// 尝试找出规律
console.log('\n=== 尝试各种解码方式 ===\n');

// 方法1: 假设是 UTF-8 字节被错误解释为 UTF-16
console.log('方法1: UTF-8字节作为UTF-16解码');
const uint16Array = new Uint16Array(utf8Bytes.buffer, 0, Math.floor(utf8Bytes.length / 2));
let utf16Decoded = '';
for (let i = 0; i < uint16Array.length; i++) {
  utf16Decoded += String.fromCharCode(uint16Array[i]);
}
console.log(`结果: ${utf16Decoded}`);

// 方法2: 尝试 BOM 相关的问题
console.log('\n方法2: 检查是否有BOM');
const hasBom = utf8Bytes[0] === 0xEF && utf8Bytes[1] === 0xBB && utf8Bytes[2] === 0xBF;
console.log(`是否有UTF-8 BOM: ${hasBom}`);

// 方法3: 尝试移除某些字节
console.log('\n方法3: 尝试移除首字节');
for (let offset = 0; offset < 3; offset++) {
  const sliced = utf8Bytes.slice(offset);
  try {
    const decoded = sliced.toString('utf8');
    const chineseCount = (decoded.match(/[\u4e00-\u9fff]/g) || []).length;
    console.log(`偏移${offset}: ${decoded} (汉字数: ${chineseCount})`);
  } catch {
    console.log(`偏移${offset}: 解码失败`);
  }
}

// 方法4: 尝试查找有效的中文序列
console.log('\n方法4: 查找有效的UTF-8中文序列');
let validChinese = '';
for (let i = 0; i < utf8Bytes.length - 2; i++) {
  // 检查是否是有效的3字节UTF-8中文序列
  if (utf8Bytes[i] >= 0xE4 && utf8Bytes[i] <= 0xE9 &&
      utf8Bytes[i+1] >= 0x80 && utf8Bytes[i+1] <= 0xBF &&
      utf8Bytes[i+2] >= 0x80 && utf8Bytes[i+2] <= 0xBF) {
    const char = Buffer.from([utf8Bytes[i], utf8Bytes[i+1], utf8Bytes[i+2]]).toString('utf8');
    validChinese += char;
    i += 2;
  } else {
    validChinese += '?';
  }
}
console.log(`有效中文: ${validChinese}`);

// 方法5: 分析字节模式
console.log('\n方法5: 分析字节模式');
const bytePatterns: {start: number; end: number; desc: string}[] = [
  {start: 0xE4, end: 0xE9, desc: '中文常用区'},
  {start: 0xEA, end: 0xEB, desc: '中文扩展区A'},
  {start: 0xEC, end: 0xED, desc: '中文扩展区B'},
  {start: 0xEE, end: 0xEF, desc: '中文扩展区C-D'},
];

for (const pattern of bytePatterns) {
  const matches = utf8Bytes.filter(b => b >= pattern.start && b <= pattern.end);
  console.log(`${pattern.desc} (0x${pattern.start.toString(16)}-0x${pattern.end.toString(16)}): ${matches.length}个字节`);
}
