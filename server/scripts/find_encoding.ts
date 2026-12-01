// 分析正确中文和乱码之间的关系
const correctChinese = '中华人民共和国国家标准';
const garbled = '涓崕浜烘皯鍏卞拰鍥藉浗瀹舵爣鍑?';

console.log('=== 分析正确中文与乱码的关系 ===\n');
console.log(`正确中文: ${correctChinese}`);
console.log(`乱码文本: ${garbled}`);

const correctBytes = Buffer.from(correctChinese, 'utf8');
const garbledBytes = Buffer.from(garbled, 'utf8');

console.log(`\n正确中文字节: [${correctBytes.join(', ')}]`);
console.log(`乱码文本字节: [${garbledBytes.join(', ')}]`);

// 计算字节差异
console.log('\n=== 字节差异分析 ===');
const minLen = Math.min(correctBytes.length, garbledBytes.length);
for (let i = 0; i < minLen; i++) {
  const diff = garbledBytes[i] - correctBytes[i];
  if (diff !== 0) {
    console.log(`位置${i}: 正确=0x${correctBytes[i].toString(16)}, 乱码=0x${garbledBytes[i].toString(16)}, 差异=${diff}`);
  }
}

// 尝试各种位操作
console.log('\n=== 尝试位操作 ===');
for (const byte of [0x80, 0x40, 0x20, 0x10]) {
  let result = '';
  for (const b of garbledBytes) {
    const modified = b ^ byte;
    if (modified >= 0xE4 && modified <= 0xEF && 
        garbledBytes[i+1] && garbledBytes[i+1] >= 0x80 && garbledBytes[i+1] <= 0xBF) {
      // 这是一个3字节UTF-8字符
      const next1 = garbledBytes[i+1] ^ byte;
      const next2 = garbledBytes[i+2] ^ byte;
      result += Buffer.from([modified, next1, next2]).toString('utf8');
      i += 2;
    } else {
      result += String.fromCharCode(modified);
    }
  }
  console.log(`异或0x${byte.toString(16)}: ${result}`);
}

// 尝试简单的字符替换
console.log('\n=== 尝试字符映射 ===');
const charMap: {[key: string]: string} = {
  '涓': '中', '': '华', '崕': '人', '浜': '民',
  '烘': '共', '皯': '和', '鍏': '国', '卞': '?',
  '拰': '?', '鍥': '?', '藉': '?', '浗': '?',
  '瀹': '?', '舵': '?', '爣': '?', '鍑': '?'
};

let replaced = garbled;
for (const [from, to] of Object.entries(charMap)) {
  replaced = replaced.replace(new RegExp(from, 'g'), to);
}
console.log(`字符替换后: ${replaced}`);

// 尝试分析是否是字形相似导致的OCR错误
console.log('\n=== 字形相似分析 ===');
const similarChars: {[key: string]: string[]} = {
  '中': ['涓', '申', '由', '甲'],
  '华': ['', '哗', '骅', '烨'],
  '人': ['崕', '亻', '入', '八'],
  '民': ['浜', '泯', '珉', '岷'],
  '共': ['烘', '拱', '珙', '蛩'],
  '和': ['皯', '咊', '龢'],
  '国': ['鍏', '囯', '圀'],
};

console.log('可能的字形相似错误:');
for (const char of garbled) {
  for (const [correct, similars] of Object.entries(similarChars)) {
    if (similars.includes(char)) {
      console.log(`  "${char}" -> "${correct}"`);
    }
  }
}
