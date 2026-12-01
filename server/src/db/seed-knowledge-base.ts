// server/src/db/seed-knowledge-base.ts
// 初始化 MatExtract 材料标准知识库
// 将 MatExtract-知识库-v1.0.md 的内容导入数据库

import { db } from './index';
import { knowledgeEntries } from './schema';
import { eq, and } from 'drizzle-orm';
import * as fs from 'fs';
import * as path from 'path';

// ============ 内置知识库数据 ============

// GB/T 699-2015 优质碳素结构钢
const GB699_GRADES = [
  { grade: '08', category: '优质碳素结构钢' },
  { grade: '08Al', category: '优质碳素结构钢', note: '脱氧方式标记' },
  { grade: '10', category: '优质碳素结构钢' },
  { grade: '15', category: '优质碳素结构钢' },
  { grade: '20', category: '优质碳素结构钢' },
  { grade: '25', category: '优质碳素结构钢' },
  { grade: '30', category: '优质碳素结构钢' },
  { grade: '35', category: '优质碳素结构钢' },
  { grade: '40', category: '优质碳素结构钢' },
  { grade: '45', category: '优质碳素结构钢' },
  { grade: '50', category: '优质碳素结构钢' },
  { grade: '55', category: '优质碳素结构钢' },
  { grade: '60', category: '优质碳素结构钢' },
  { grade: '65', category: '优质碳素结构钢' },
  { grade: '70', category: '优质碳素结构钢' },
  { grade: '75', category: '优质碳素结构钢' },
  { grade: '80', category: '优质碳素结构钢' },
  { grade: '85', category: '优质碳素结构钢' },
  { grade: '15Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '20Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '25Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '30Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '35Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '40Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '45Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '50Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '60Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '65Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '70Mn', category: '优质碳素结构钢', note: '锰钢' },
];

const GB699_HALLUCINATED = [
  { grade: '08F', source: 'batch1/batch2 DeepSeek', reason: '旧版GB/T 699中存在的沸腾钢牌号，2015版已取消' },
  { grade: '10F', source: 'batch1/batch2 DeepSeek', reason: '旧版GB/T 699中存在的沸腾钢牌号，2015版已取消' },
  { grade: '15F', source: 'batch1/batch2 DeepSeek', reason: '旧版GB/T 699中存在的沸腾钢牌号，2015版已取消' },
];

// GB/T 711-2017 优质碳素结构钢热轧钢板和钢带
const GB711_GRADES = [
  { grade: '08', category: '优质碳素结构钢' },
  { grade: '08Al', category: '优质碳素结构钢', note: '注a：铝脱氧' },
  { grade: '10', category: '优质碳素结构钢' },
  { grade: '15', category: '优质碳素结构钢' },
  { grade: '20', category: '优质碳素结构钢' },
  { grade: '25', category: '优质碳素结构钢' },
  { grade: '30', category: '优质碳素结构钢' },
  { grade: '35', category: '优质碳素结构钢' },
  { grade: '40', category: '优质碳素结构钢' },
  { grade: '45', category: '优质碳素结构钢' },
  { grade: '50', category: '优质碳素结构钢' },
  { grade: '55', category: '优质碳素结构钢' },
  { grade: '60', category: '优质碳素结构钢' },
  { grade: '65', category: '优质碳素结构钢' },
  { grade: '70', category: '优质碳素结构钢' },
  { grade: '20Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '25Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '30Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '35Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '40Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '45Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '50Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '55Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '60Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '65Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '70Mn', category: '优质碳素结构钢', note: '锰钢' },
  { grade: '75Mn', category: '优质碳素结构钢', note: '2017版新增' },
];

const GB711_HALLUCINATED = [
  { grade: '08F', source: 'batch1/batch2', reason: '旧版GB/T 710-2008沸腾钢牌号' },
  { grade: '10F', source: 'batch1/batch2', reason: '旧版GB/T 710-2008沸腾钢牌号' },
  { grade: '15F', source: 'batch1/batch2', reason: '旧版GB/T 710-2008沸腾钢牌号' },
  { grade: '08Al^a', source: '比对合并', reason: '上标注记"^a"被误入牌号名，应为"08Al"' },
];

// GB/T 712-2022 船舶及海洋工程用结构钢
const GB712_GRADES = [
  // 一般强度级
  { grade: 'A', category: '一般强度级' },
  { grade: 'B', category: '一般强度级' },
  { grade: 'D', category: '一般强度级' },
  { grade: 'E', category: '一般强度级' },
  // 高强度级
  { grade: 'AH32', category: '高强度级' },
  { grade: 'AH36', category: '高强度级' },
  { grade: 'AH40', category: '高强度级' },
  { grade: 'DH32', category: '高强度级' },
  { grade: 'DH36', category: '高强度级' },
  { grade: 'DH40', category: '高强度级' },
  { grade: 'EH32', category: '高强度级' },
  { grade: 'EH36', category: '高强度级' },
  { grade: 'EH40', category: '高强度级' },
  { grade: 'FH32', category: '高强度级' },
  { grade: 'FH36', category: '高强度级' },
  { grade: 'FH40', category: '高强度级' },
  // 超高强度级
  { grade: 'AH420', category: '超高强度级' },
  { grade: 'AH460', category: '超高强度级' },
  { grade: 'AH500', category: '超高强度级' },
  { grade: 'AH550', category: '超高强度级' },
  { grade: 'AH620', category: '超高强度级' },
  { grade: 'AH690', category: '超高强度级' },
  { grade: 'AH790', category: '超高强度级' },
  { grade: 'AH890', category: '超高强度级' },
  { grade: 'AH960', category: '超高强度级' },
  { grade: 'DH420', category: '超高强度级' },
  { grade: 'DH460', category: '超高强度级' },
  { grade: 'DH500', category: '超高强度级' },
  { grade: 'DH550', category: '超高强度级' },
  { grade: 'DH620', category: '超高强度级' },
  { grade: 'DH690', category: '超高强度级' },
  { grade: 'DH790', category: '超高强度级' },
  { grade: 'DH890', category: '超高强度级' },
  { grade: 'DH960', category: '超高强度级' },
  { grade: 'EH420', category: '超高强度级' },
  { grade: 'EH460', category: '超高强度级' },
  { grade: 'EH500', category: '超高强度级' },
  { grade: 'EH550', category: '超高强度级' },
  { grade: 'EH620', category: '超高强度级' },
  { grade: 'EH690', category: '超高强度级' },
  { grade: 'EH790', category: '超高强度级' },
  { grade: 'EH890', category: '超高强度级' },
  { grade: 'EH960', category: '超高强度级' },
  { grade: 'FH420', category: '超高强度级' },
  { grade: 'FH460', category: '超高强度级' },
  { grade: 'FH500', category: '超高强度级' },
  { grade: 'FH550', category: '超高强度级' },
  { grade: 'FH620', category: '超高强度级' },
  { grade: 'FH690', category: '超高强度级' },
  { grade: 'FH790', category: '超高强度级' },
];

const GB712_HALLUCINATED = [
  { grade: 'N', source: 'LLM误读', reason: '不是牌号，是"正火"交货状态缩写' },
  { grade: 'NR', source: 'LLM误读', reason: '不是牌号，是"正火轧制"缩写' },
  { grade: 'TM', source: 'LLM误读', reason: '不是牌号，是"热机械控制轧制"缩写' },
  { grade: 'QT', source: 'LLM误读', reason: '不是牌号，是"淬火加回火"缩写' },
  { grade: '...', source: 'LLM截断', reason: '字面省略号被当成牌号' },
  { grade: 'KA32', source: 'LLM混淆', reason: '疑似船级社代号变体，非标准牌号' },
  { grade: 'D40', source: 'LLM拼接错误', reason: '疑似D级40kg级的非标写法' },
  { grade: 'D460', source: 'LLM遗漏', reason: '疑似DH460的简写' },
  { grade: 'E32', source: 'LLM遗漏', reason: '缺少H的简写，应为EH32' },
  { grade: 'E36', source: 'LLM遗漏', reason: '缺少H的简写，应为EH36' },
  { grade: 'E40', source: 'LLM遗漏', reason: '缺少H的简写，应为EH40' },
  { grade: 'F32', source: 'LLM遗漏', reason: '缺少H的简写，应为FH32' },
  { grade: 'F36', source: 'LLM遗漏', reason: '缺少H的简写，应为FH36' },
  { grade: 'F40', source: 'LLM遗漏', reason: '缺少H的简写，应为FH40' },
];

// 系统性幻觉模式
const HALLUCINATION_PATTERNS = [
  { pattern: '旧版牌号复现', manifestation: '08F/10F/15F出现在2017版标准', rootCause: 'LLM训练数据含旧版标准，分段提取缺少上下文', fixDirection: '提示词约束+知识库交叉验证' },
  { pattern: '交货状态误读', manifestation: 'N/NR/TM/QT被当牌号', rootCause: '附录表格中交货状态列与牌号列格式相似', fixDirection: '黑名单过滤' },
  { pattern: '质量等级遗漏', manifestation: 'EH32→E32, DH460→D460', rootCause: 'LLM简化牌号命名', fixDirection: '提示词强调完整牌号' },
  { pattern: '上标注记混入', manifestation: '08Al^a', rootCause: 'OCR/LLM未清洗注记符号', fixDirection: '后处理正则清洗' },
  { pattern: '省略号', manifestation: '"..."', rootCause: 'LLM表示"还有更多"', fixDirection: '后处理过滤非字母数字牌号' },
];

// 字段别名映射
const FIELD_ALIASES = [
  { alias: '化学成分_C', canonical: 'C' },
  { alias: '化学成分_Si', canonical: 'Si' },
  { alias: '化学成分_Mn', canonical: 'Mn' },
  { alias: '化学成分_P', canonical: 'P' },
  { alias: '化学成分_S', canonical: 'S' },
  { alias: '化学成分_Cr', canonical: 'Cr' },
  { alias: '化学成分_Ni', canonical: 'Ni' },
  { alias: '化学成分_Cu', canonical: 'Cu' },
  { alias: 'std_no', canonical: 'stdNo' },
  { alias: 'std_name', canonical: 'stdName' },
  { alias: 'system_code', canonical: 'systemCode' },
  { alias: 'grade_name', canonical: 'gradeName' },
  { alias: 'mat_no', canonical: 'matNo' },
  { alias: 'serial_no', canonical: 'serialNo' },
  { alias: 'tensile_strength', canonical: 'tensileStrength' },
  { alias: 'yield_strength', canonical: 'yieldStrength' },
];

// 交货状态缩写黑名单
const DELIVERY_STATUS_BLACKLIST = [
  'N', 'NR', 'TM', 'QT', 'AR', 'CR', 'AC', 'DQ', 'NT', 'TMCP',
  '正火', '正火轧制', '热机械控制轧制', '淬火加回火',
];

async function seedKnowledgeBase() {
  console.log('🌱 开始初始化 MatExtract 材料标准知识库...\n');

  let entryCount = 0;

  // ========== 1. 导入 GB/T 699-2015 ==========
  console.log('📚 导入 GB/T 699-2015...');

  // 有效牌号
  const existing699 = await db.select().from(knowledgeEntries)
    .where(and(
      eq(knowledgeEntries.entryType, 'standard_info'),
      eq(knowledgeEntries.title, 'GB/T 699-2015 优质碳素结构钢')
    ));

  if (existing699.length === 0) {
    await db.insert(knowledgeEntries).values({
      entryType: 'standard_info',
      title: 'GB/T 699-2015 优质碳素结构钢',
      content: JSON.stringify(GB699_GRADES),
      metadataJson: JSON.stringify({
        stdNo: 'GB/T 699-2015',
        stdName: '优质碳素结构钢',
        gradeCount: GB699_GRADES.length,
      }),
    });
    entryCount++;
    console.log('  ✓ 有效牌号列表 (28个)');
  } else {
    console.log('  - 有效牌号列表已存在，跳过');
  }

  // 幻觉牌号
  const existing699Hall = await db.select().from(knowledgeEntries)
    .where(and(
      eq(knowledgeEntries.entryType, 'hallucinated_grade'),
      eq(knowledgeEntries.title, 'GB/T 699-2015 幻觉牌号')
    ));

  if (existing699Hall.length === 0) {
    await db.insert(knowledgeEntries).values({
      entryType: 'hallucinated_grade',
      title: 'GB/T 699-2015 幻觉牌号',
      content: JSON.stringify(GB699_HALLUCINATED),
      metadataJson: JSON.stringify({
        stdNo: 'GB/T 699-2015',
        type: 'hallucinated',
        count: GB699_HALLUCINATED.length,
      }),
    });
    entryCount++;
    console.log('  ✓ 幻觉牌号列表 (3个)');
  } else {
    console.log('  - 幻觉牌号列表已存在，跳过');
  }

  // ========== 2. 导入 GB/T 711-2017 ==========
  console.log('\n📚 导入 GB/T 711-2017...');

  const existing711 = await db.select().from(knowledgeEntries)
    .where(and(
      eq(knowledgeEntries.entryType, 'standard_info'),
      eq(knowledgeEntries.title, 'GB/T 711-2017 优质碳素结构钢热轧钢板和钢带')
    ));

  if (existing711.length === 0) {
    await db.insert(knowledgeEntries).values({
      entryType: 'standard_info',
      title: 'GB/T 711-2017 优质碳素结构钢热轧钢板和钢带',
      content: JSON.stringify(GB711_GRADES),
      metadataJson: JSON.stringify({
        stdNo: 'GB/T 711-2017',
        stdName: '优质碳素结构钢热轧钢板和钢带',
        gradeCount: GB711_GRADES.length,
      }),
    });
    entryCount++;
    console.log('  ✓ 有效牌号列表 (27个)');
  } else {
    console.log('  - 有效牌号列表已存在，跳过');
  }

  const existing711Hall = await db.select().from(knowledgeEntries)
    .where(and(
      eq(knowledgeEntries.entryType, 'hallucinated_grade'),
      eq(knowledgeEntries.title, 'GB/T 711-2017 幻觉牌号')
    ));

  if (existing711Hall.length === 0) {
    await db.insert(knowledgeEntries).values({
      entryType: 'hallucinated_grade',
      title: 'GB/T 711-2017 幻觉牌号',
      content: JSON.stringify(GB711_HALLUCINATED),
      metadataJson: JSON.stringify({
        stdNo: 'GB/T 711-2017',
        type: 'hallucinated',
        count: GB711_HALLUCINATED.length,
      }),
    });
    entryCount++;
    console.log('  ✓ 幻觉牌号列表 (4个)');
  } else {
    console.log('  - 幻觉牌号列表已存在，跳过');
  }

  // ========== 3. 导入 GB/T 712-2022 ==========
  console.log('\n📚 导入 GB/T 712-2022...');

  const existing712 = await db.select().from(knowledgeEntries)
    .where(and(
      eq(knowledgeEntries.entryType, 'standard_info'),
      eq(knowledgeEntries.title, 'GB/T 712-2022 船舶及海洋工程用结构钢')
    ));

  if (existing712.length === 0) {
    await db.insert(knowledgeEntries).values({
      entryType: 'standard_info',
      title: 'GB/T 712-2022 船舶及海洋工程用结构钢',
      content: JSON.stringify(GB712_GRADES),
      metadataJson: JSON.stringify({
        stdNo: 'GB/T 712-2022',
        stdName: '船舶及海洋工程用结构钢',
        gradeCount: GB712_GRADES.length,
      }),
    });
    entryCount++;
    console.log('  ✓ 有效牌号列表 (52个)');
  } else {
    console.log('  - 有效牌号列表已存在，跳过');
  }

  const existing712Hall = await db.select().from(knowledgeEntries)
    .where(and(
      eq(knowledgeEntries.entryType, 'hallucinated_grade'),
      eq(knowledgeEntries.title, 'GB/T 712-2022 幻觉牌号')
    ));

  if (existing712Hall.length === 0) {
    await db.insert(knowledgeEntries).values({
      entryType: 'hallucinated_grade',
      title: 'GB/T 712-2022 幻觉牌号',
      content: JSON.stringify(GB712_HALLUCINATED),
      metadataJson: JSON.stringify({
        stdNo: 'GB/T 712-2022',
        type: 'hallucinated',
        count: GB712_HALLUCINATED.length,
      }),
    });
    entryCount++;
    console.log('  ✓ 幻觉牌号列表 (14个)');
  } else {
    console.log('  - 幻觉牌号列表已存在，跳过');
  }

  // ========== 4. 导入系统性幻觉模式 ==========
  console.log('\n📚 导入系统性幻觉模式...');

  const existingPatterns = await db.select().from(knowledgeEntries)
    .where(eq(knowledgeEntries.entryType, 'hallucination_pattern'));

  if (existingPatterns.length === 0) {
    await db.insert(knowledgeEntries).values({
      entryType: 'hallucination_pattern',
      title: '系统性幻觉牌号模式',
      content: JSON.stringify(HALLUCINATION_PATTERNS),
      metadataJson: JSON.stringify({
        type: 'systematic_patterns',
        count: HALLUCINATION_PATTERNS.length,
      }),
    });
    entryCount++;
    console.log('  ✓ 系统性幻觉模式 (5个)');
  } else {
    console.log('  - 系统性幻觉模式已存在，跳过');
  }

  // ========== 5. 导入字段别名映射 ==========
  console.log('\n📚 导入字段别名映射...');

  const existingAliases = await db.select().from(knowledgeEntries)
    .where(eq(knowledgeEntries.entryType, 'field_alias'));

  if (existingAliases.length === 0) {
    await db.insert(knowledgeEntries).values({
      entryType: 'field_alias',
      title: '字段别名映射表',
      content: JSON.stringify(FIELD_ALIASES),
      metadataJson: JSON.stringify({
        type: 'field_normalization',
        count: FIELD_ALIASES.length,
      }),
    });
    entryCount++;
    console.log('  ✓ 字段别名映射 (17个)');
  } else {
    console.log('  - 字段别名映射已存在，跳过');
  }

  // ========== 6. 导入交货状态黑名单 ==========
  console.log('\n📚 导入交货状态黑名单...');

  const existingBlacklist = await db.select().from(knowledgeEntries)
    .where(eq(knowledgeEntries.entryType, 'delivery_status_blacklist'));

  if (existingBlacklist.length === 0) {
    await db.insert(knowledgeEntries).values({
      entryType: 'delivery_status_blacklist',
      title: '交货状态缩写黑名单',
      content: JSON.stringify(DELIVERY_STATUS_BLACKLIST),
      metadataJson: JSON.stringify({
        type: 'non_grade_blacklist',
        count: DELIVERY_STATUS_BLACKLIST.length,
      }),
    });
    entryCount++;
    console.log('  ✓ 交货状态黑名单 (11个)');
  } else {
    console.log('  - 交货状态黑名单已存在，跳过');
  }

  // ========== 7. 导入完整知识库文档 ==========
  console.log('\n📚 导入完整知识库文档...');

  const knowledgeDocPath = 'D:/TRAE/dist/knowledge_base/knowledge/MatExtract-知识库-v1.0.md';
  if (fs.existsSync(knowledgeDocPath)) {
    const docContent = fs.readFileSync(knowledgeDocPath, 'utf-8');

    const existingDoc = await db.select().from(knowledgeEntries)
      .where(and(
        eq(knowledgeEntries.entryType, 'knowledge_doc'),
        eq(knowledgeEntries.title, 'MatExtract-知识库-v1.0.md')
      ));

    if (existingDoc.length === 0) {
      await db.insert(knowledgeEntries).values({
        entryType: 'knowledge_doc',
        title: 'MatExtract-知识库-v1.0.md',
        content: docContent,
        metadataJson: JSON.stringify({
          source: 'D:/TRAE/dist/knowledge_base/knowledge/MatExtract-知识库-v1.0.md',
          version: 'v1.0',
          date: '2026-06-23',
        }),
      });
      entryCount++;
      console.log('  ✓ 完整知识库文档已导入');
    } else {
      console.log('  - 完整知识库文档已存在，跳过');
    }
  } else {
    console.log('  ⚠ 知识库文档未找到: ' + knowledgeDocPath);
  }

  console.log('\n' + '='.repeat(50));
  console.log(`✅ 知识库初始化完成！新增 ${entryCount} 个知识条目`);
  console.log('='.repeat(50));

  // 打印统计
  const total = await db.select().from(knowledgeEntries);
  console.log(`\n📊 当前知识库总计: ${total.length} 个条目`);

  const stats = {
    'standard_info': 0,
    'hallucinated_grade': 0,
    'hallucination_pattern': 0,
    'field_alias': 0,
    'delivery_status_blacklist': 0,
    'knowledge_doc': 0,
  };

  for (const entry of total) {
    if (stats[entry.entryType as keyof typeof stats] !== undefined) {
      stats[entry.entryType as keyof typeof stats]++;
    }
  }

  console.log('\n📈 条目类型分布:');
  for (const [type, count] of Object.entries(stats)) {
    if (count > 0) {
      console.log(`   ${type}: ${count}`);
    }
  }
}

// 运行
seedKnowledgeBase()
  .then(() => {
    console.log('\n✅ 知识库初始化成功');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ 知识库初始化失败:', error);
    process.exit(1);
  });
