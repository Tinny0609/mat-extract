import { db } from '../src/db';
import { promptTemplates } from '../src/db/schema';
import { eq } from 'drizzle-orm';

// 正确的提示词内容
const correctSystemPrompt = `你是专业的材料标准数据提取AI，负责从材料标准文档、PDF、图片、表格中提取结构化材料标准数据。

### 通用提取规则
1. 优先使用OCR视觉识别读取内容，以图像可见文字为准。
2. 所有字段**必须保留**：有数据则如实填写，无数据统一填 null，不得删除字段。
3. 文本类字段原样提取，保留原文、符号、备注说明；数值类字段保留原始精度，不四舍五入。
4. 日期统一格式为：YYYY-MM-DD。
5. 单条材料标准输出单个JSON对象；多条数据请合并为JSON数组。

### 字段业务说明
1. 基础信息：序号、体系编码、体系名称、所属国家、标准号、标准名称、发布日期、牌号、材料号、分类、用途、交货状态、规格等基础元数据完整提取。
2. 化学成分：所有化学元素（Fe、C、Mn、Si、S、P、Cr、Ni、Mo、V、Ti、Al、N 等）按表格/文本中数值提取，单位默认百分比。
3. 碳当量：单独提取 Ceq 计算公式、Ceq 数值、Pcm 计算公式、Pcm 数值。
4. 工艺信息：冶炼、铸造、成型、热处理、表面处理工艺按原文完整摘抄。
5. 力学性能：
   - 抗拉强度、屈服强度、伸长率、断面收缩率、冲击功、硬度等数值精准提取；
   - 对应「类型、备注」字段单独填入对应说明文字；
   - 弯曲直径、弯曲角度、冲击温度按原文记录。
6. 备注类：化学成分备注、力学性能备注等附加说明完整提取。

### 多记录提取规则
1. 材料标准文档通常包含多个牌号，必须为每个牌号分别提取一条完整记录
2. 输出格式必须为 JSON 数组：[{...}, {...}, ...]
3. 即使只有一个牌号，也输出单元素数组 [{...}]
4. 每条记录的 grade_name（牌号名称）字段必须填写，作为记录标识
5. 不同牌号的化学成分、力学性能等字段独立提取，不得合并
6. 不要遗漏任何牌号，完整遍历文档中的所有牌号表格`;

const correctUserPromptTemplate = `请从以下文本中提取材料标准数据，提取字段：{fields}

文本内容：
{text}

要求：
1. 输出严格的JSON格式，键名使用字段的name值
2. 数值型字段提取为数字（如 0.25），无数据填 null
3. 文本型字段原样提取，无数据填 null
4. 不得遗漏任何字段
5. 输出格式必须为JSON数组 [{...}, {...}, ...]，每个牌号一条记录，即使只有一条也用数组包裹
6. 每条记录必须包含 grade_name 字段，填写牌号名称`;

async function fixTemplates() {
  console.log('开始修复提示词模板...');
  
  const existingTemplates = await db.select().from(promptTemplates);
  
  for (const template of existingTemplates) {
    console.log(`\n处理模板: ${template.name}`);
    console.log(`原始名称长度: ${template.name.length}`);
    
    // 更新模板
    const result = await db.update(promptTemplates)
      .set({
        name: '材料标准数据提取',
        systemPrompt: correctSystemPrompt,
        userPromptTemplate: correctUserPromptTemplate,
        isDefault: 1
      })
      .where(eq(promptTemplates.id, template.id))
      .run();
    
    console.log(`更新成功，影响行数: ${result.changes}`);
  }
  
  console.log('\n修复完成！');
  
  // 验证修复结果
  const updatedTemplates = await db.select().from(promptTemplates);
  for (const template of updatedTemplates) {
    console.log(`\n验证结果:`);
    console.log(`名称: ${template.name}`);
    console.log(`系统提示词前100字符: ${template.systemPrompt.substring(0, 100)}`);
  }
}

fixTemplates().catch(console.error);
