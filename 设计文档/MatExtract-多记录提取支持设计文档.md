# MatExtract - 多记录提取支持设计文档

> **版本**：v3.0 | **日期**：2026-06-03 | **优先级**：P1

## 1. 问题描述

当前系统假设"一个提取任务 = 一个 JSON 对象"，但材料标准文档通常包含多个牌号（如 GB/T 699-2015 包含 08F、10、15、20 等 20+ 牌号），每个牌号有独立的化学成分和力学性能数据。

**现状**：LLM 只提取了第一个牌号的数据，其余全部丢失。

**目标**：支持从单个文档中提取多条记录，完整保留所有牌号数据。

## 2. 影响范围

当前数据流假设 `Record<string, any>`（扁平对象），多记录需要改为 `Array<Record<string, any>>`（对象数组），影响以下模块：

| 模块 | 文件 | 当前逻辑 | 需要改造 |
|------|------|---------|---------|
| LLM 提取 | extractor.ts → extractWithProvider | 返回 `Record<string, any>` | 返回 `any`，支持对象或数组 |
| JSON 解析 | extractor.ts → extractJsonFromContent | 解析后直接当对象用 | 识别数组，统一包装 |
| 分批合并 | batch.ts → mergeBatchResults | 扁平对象逐字段合并 | 数组拼接 + 按牌号去重 |
| 比对 | extractor.ts → compareResults | 两个扁平对象逐字段比对 | 按牌号匹配后逐条比对 |
| 任务存储 | DB schema | result_json 存单个对象 JSON | 兼容数组 JSON（TEXT 类型无需改表结构） |
| 前端展示 | TaskDetail.tsx | 显示单个对象的字段列表 | 显示多条记录的表格/卡片 |

## 3. 设计方案

### 3.1 核心约定

1. **统一输出格式为 JSON 数组**：即使只有一条记录，也输出 `[{...}]`
2. **牌号名称 `grade_name` 作为记录主键**：用于跨批次去重和跨模型比对匹配
3. **向后兼容**：LLM 返回单个对象时，自动包装为单元素数组

### 3.2 提示词修改

**系统提示词（system_prompt）末尾追加**：

```
### 多记录提取规则
1. 材料标准文档通常包含多个牌号，必须为每个牌号分别提取一条完整记录
2. 输出格式必须为 JSON 数组：[{...}, {...}, ...]
3. 即使只有一个牌号，也输出单元素数组 [{...}]
4. 每条记录的 grade_name（牌号名称）字段必须填写，作为记录标识
5. 不同牌号的化学成分、力学性能等字段独立提取，不得合并
6. 不要遗漏任何牌号，完整遍历文档中的所有牌号表格
```

**用户提示词模板（user_prompt_template）修改**：

原：
```
5. 如存在多条材料标准数据，输出JSON数组
```

改为：
```
5. 输出格式必须为JSON数组 [{...}, {...}, ...]，每个牌号一条记录，即使只有一条也用数组包裹
6. 每条记录必须包含 grade_name 字段，填写牌号名称
```

### 3.3 extractJsonFromContent 修改

当前逻辑：解析 JSON → 返回 `Record<string, any>`

新增逻辑：解析 JSON → 判断类型 → 统一为数组

```typescript
function extractJsonFromContent(content: string): any {
  // ... 原有的 ```json 提取逻辑不变 ...

  const parsed = JSON.parse(jsonStr);

  // 新增：统一为数组格式
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (typeof parsed === 'object' && parsed !== null) {
    // 单个对象，包装为数组
    return [parsed];
  }

  throw new Error('LLM 返回了非对象非数组的 JSON');
}
```

### 3.4 extractWithProvider 返回类型修改

返回类型从 `Record<string, any>` 改为 `any`，实际值始终是数组。

```typescript
async function extractWithProvider(
  provider: LLMProvider,
  model: string,
  text: string,
  fields: string[],
  template: PromptTemplate
): Promise<any> {
  // ... 调用 LLM 不变 ...

  const parsed = extractJsonFromContent(result.content);
  // parsed 已经保证是数组格式
  return parsed;
}
```

### 3.5 mergeBatchResults 核心改造

当前逻辑：逐字段合并为扁平对象 → `Record<string, any>`

改为：数组拼接 + 按牌号去重

```typescript
function mergeBatchResults(batchResults: any[]): any[] {
  const allRecords: any[] = [];

  for (const result of batchResults) {
    if (Array.isArray(result)) {
      allRecords.push(...result);
    } else if (result && typeof result === 'object') {
      allRecords.push(result);
    }
    // null/undefined 跳过
  }

  // 按 grade_name 去重：后出现的覆盖先出现的
  const seen = new Map<string, any>();
  for (const record of allRecords) {
    const key = String(record.grade_name || record['牌号名称'] || `unknown_${seen.size}`);
    if (seen.has(key)) {
      // 合并：用后出现的记录补充先出现的空值字段
      const existing = seen.get(key);
      for (const [k, v] of Object.entries(record)) {
        if (existing[k] === null || existing[k] === undefined || existing[k] === '') {
          existing[k] = v;
        }
      }
    } else {
      seen.set(key, { ...record });
    }
  }

  return Array.from(seen.values());
}
```

**去重策略说明**：
- 分批提取时，相邻批次有 200 字符重叠，可能导致同一牌号被提取两次
- 以 `grade_name` 为主键去重，保留字段更完整的版本
- 如果某字段在两条重复记录中都有值，保留先出现的（通常更完整）

### 3.6 compareResults 核心改造

当前逻辑：两个扁平对象逐字段比对

改为：按牌号匹配后逐条比对

```typescript
async function compareResults(
  provider: LLMProvider,
  modelC: string,
  resultA: any[],
  resultB: any[],
  fields: string[]
): Promise<{
  diffs: any[];
  finalResult: any[];
}> {
  // 按 grade_name 建立索引
  const mapB = new Map<string, any>();
  for (const rec of resultB) {
    const key = String(rec.grade_name || rec['牌号名称'] || `unknown_${mapB.size}`);
    mapB.set(key, rec);
  }

  const allDiffs: any[] = [];
  const finalRecords: any[] = [];

  // 遍历 Model A 的记录，在 Model B 中找对应记录
  for (const recA of resultA) {
    const key = String(recA.grade_name || recA['牌号名称'] || `unknown_${finalRecords.size}`);
    const recB = mapB.get(key);

    if (!recB) {
      // Model B 没有这条记录，直接采纳 Model A
      finalRecords.push(recA);
      continue;
    }

    // 逐字段比对
    const recordDiffs: any[] = [];
    const finalRec: Record<string, any> = {};

    for (const field of fields) {
      const valA = recA[field];
      const valB = recB[field];

      if (valA === valB || (valA == null && valB == null)) {
        // 一致，直接采纳
        finalRec[field] = valA ?? valB;
      } else if (valA == null || valA === '') {
        finalRec[field] = valB;
      } else if (valB == null || valB === '') {
        finalRec[field] = valA;
      } else if (String(valA) !== String(valB)) {
        // 不一致，需要 Model C 仲裁
        recordDiffs.push({
          grade_name: key,
          field,
          value_a: valA,
          value_b: valB,
        });
        finalRec[field] = valA; // 暂时采纳 A，后续仲裁可能覆盖
      } else {
        finalRec[field] = valA;
      }
    }

    if (recordDiffs.length > 0) {
      // 有差异字段，调用 Model C 仲裁
      try {
        const arbitration = await callModelCArbitration(
          provider, modelC, recA, recB, recordDiffs, key
        );
        // 用仲裁结果覆盖
        for (const diff of arbitration) {
          finalRec[diff.field] = diff.final_value;
        }
      } catch {
        // 仲裁失败，保持 Model A 的结果
      }
    }

    finalRecords.push(finalRec);
    mapB.delete(key); // 标记已处理
  }

  // Model B 有但 Model A 没有的记录，追加到结果
  for (const recB of mapB.values()) {
    finalRecords.push(recB);
  }

  return { diffs: allDiffs, finalResult: finalRecords };
}
```

**Model C 仲裁调用**：

```typescript
async function callModelCArbitration(
  provider: LLMProvider,
  model: string,
  recA: any,
  recB: any,
  diffs: any[],
  gradeName: string
): Promise<Array<{ field: string; final_value: any }>> {
  const diffDescriptions = diffs.map(d =>
    `字段 "${d.field}"：模型A=${JSON.stringify(d.value_a)}，模型B=${JSON.stringify(d.value_b)}`
  ).join('\n');

  const prompt = `牌号"${gradeName}"的提取结果存在以下差异：

${diffDescriptions}

请对每个差异字段判断应该采纳哪个值，输出JSON数组：
[{"field": "字段名", "final_value": 最终值}]

判断规则：
1. 数值类字段：取更精确的值（如 0.05 优于 ≤0.06）
2. 文本类字段：取更完整的描述
3. 不确定时优先采纳模型A的值`;

  const result = await provider.chat({
    model,
    messages: [
      { role: 'system', content: '你是数据比对专家，只输出JSON数组，不要其他内容。' },
      { role: 'user', content: prompt }
    ],
    temperature: 0.1,
  });

  const parsed = JSON.parse(result.content);
  if (Array.isArray(parsed)) return parsed;
  // 兜底：如果返回单个对象
  return [parsed];
}
```

### 3.7 processBatchesWithRetry 改造

返回类型从 `Record<string, any>` 改为 `any[]`。

```typescript
async function processBatchesWithRetry(
  // ... 参数不变 ...
): Promise<any[]> {
  const allResults: any[] = [];

  for (let i = 0; i < batches.length; i++) {
    try {
      const result = await extractWithProvider(...);
      // result 已经是数组格式
      allResults.push(...(Array.isArray(result) ? result : [result]));
    } catch (error) {
      console.error(`批次 ${i + 1} 提取失败:`, error);
      // 继续下一批次，不中断整体
    }

    // 进度更新逻辑不变 ...
  }

  // 去重合并
  return mergeBatchResults(allResults);
}
```

### 3.8 runExtraction 主流程改造

```typescript
async function runExtraction(task: Task) {
  // ... OCR、分批逻辑不变 ...

  // 双模型提取（现在返回数组）
  const resultA: any[] = await processBatchesWithRetry(providerA, modelA, batches, fields, template, taskId);
  const resultB: any[] = await processBatchesWithRetry(providerB, modelB, batches, fields, template, taskId);

  // 比对（现在处理数组）
  const comparison = await compareResults(providerC, modelC, resultA, resultB, fieldNames);

  // 存储：result_json 存的 JSON 字符串现在是数组
  await saveResults(taskId, resultA, resultB, comparison);
}
```

### 3.9 前端 TaskDetail.tsx 改造

**当前**：显示单个对象的字段列表

**改为**：
- 如果结果是数组（多条记录），显示为：
  - 顶部显示记录数量：「共提取 N 条记录（N 个牌号）」
  - 每条记录显示为可展开的卡片，标题为牌号名称
  - 支持全部展开/折叠
  - 比对结果中，差异字段高亮显示

```tsx
// 伪代码示意
function ExtractionResultDisplay({ result }: { result: any }) {
  const records = Array.isArray(result) ? result : [result];

  return (
    <div>
      <div className="text-sm text-muted-foreground mb-2">
        共提取 {records.length} 条记录
      </div>
      <Accordion type="multiple">
        {records.map((record, index) => (
          <AccordionItem key={index} value={`record-${index}`}>
            <AccordionTrigger>
              {record.grade_name || `记录 ${index + 1}`}
            </AccordionTrigger>
            <AccordionContent>
              <RecordFieldsTable record={record} fields={fields} />
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  );
}
```

## 4. 修改文件清单

| # | 文件 | 修改内容 |
|---|------|---------|
| 1 | `server/src/services/extractor.ts` | extractJsonFromContent 统一返回数组；extractWithProvider 返回 any；compareResults 全改造（按牌号匹配+逐条比对+Model C仲裁）；processBatchesWithRetry 返回 any[]；runExtraction 适配 |
| 2 | `server/src/utils/batch.ts` | mergeBatchResults 改为数组拼接+按grade_name去重 |
| 3 | `server/src/db/seed.ts` | 更新默认提示词模板（系统提示词追加多记录规则，用户提示词强调数组输出） |
| 4 | `client/src/pages/TaskDetail.tsx` | 结果展示支持数组：记录数量统计 + Accordion 卡片展开 |

## 5. 实施顺序

1. **seed.ts** — 更新提示词模板（改完后需删库重建）
2. **batch.ts** — mergeBatchResults 改造
3. **extractor.ts** — extractJsonFromContent + extractWithProvider + processBatchesWithRetry + compareResults + runExtraction 全改造
4. **TaskDetail.tsx** — 前端多记录展示
5. **验证** — 上传 GB/T 699-2015.pdf，确认提取出多个牌号

## 6. 验证标准

- [ ] 上传 GB/T 699-2015.pdf，提取结果为 JSON 数组
- [ ] 数组长度 ≥ 文档中实际牌号数量（至少 8+ 条）
- [ ] 每条记录的 grade_name 字段有值且唯一
- [ ] 不同牌号的化学成分数值不同
- [ ] Model A 和 Model B 结果按牌号正确匹配和比对
- [ ] 前端显示多条记录卡片，可展开查看
- [ ] 单条记录的文档也能正常提取（向后兼容）
