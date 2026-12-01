import { db } from '../db';
import { extractionTasks, extractionResults, comparisonResults, materialRecords } from '../db/schema';
import { anchorTaskRecords } from './fieldTrace';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { createProvider, ModelConfig } from './llm';
import { splitText, mergeBatchResults, BatchConfig } from '../utils/batch';
import { logger } from '../utils/logger';
import { CHEMICAL_ELEMENTS, extractChemicalComposition } from '../utils/chemistry';
import { mergeAllResults, MergedResult } from './merger';
import { knowledgeBase, normalizeRecordFields } from './knowledgeBase';
import { normalizeRecords } from '../utils/fieldNormalization';
import { sanitizeRecords } from '../utils/recordSanitize';

// ===== 模块顶层常量（与seed.ts保持一致） =====
const CHINESE_REG = /[\u4e00-\u9fff]/g;
const MOJIBAKE_REG = /[ÃÂÃ§Ã¨Ã±]/;

// ===== 链路完整性校验相关常量 =====
const REQUIRED_LINKAGE_FIELDS = [
  { key: 'gradeName', label: '牌号', camelKey: 'gradeName', snakeKey: 'grade_name' },
  { key: 'processState', label: '工艺状态', camelKey: 'processState', snakeKey: 'process_state' },
  { key: 'samplingPosition', label: '取样位置', camelKey: 'samplingPosition', snakeKey: 'sampling_position' },
  { key: 'testType', label: '试验类型', camelKey: 'testType', snakeKey: 'test_type' },
  { key: 'testGroupId', label: '实验组ID', camelKey: 'testGroupId', snakeKey: 'test_group_id' },
];

interface LinkageIssue {
  type: 'missing_linkage' | 'orphan_performance' | 'missing_group_id';
  recordIndex: number;
  missingFields?: string[];
  suggestedGroupId?: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  message?: string;
}

function getFieldValue(record: any, field: { camelKey: string; snakeKey: string }): any {
  return record[field.camelKey] ?? record[field.snakeKey];
}

function validateLinkageIntegrity(records: any[]): { issues: LinkageIssue[]; validCount: number } {
  const issues: LinkageIssue[] = [];
  let validCount = 0;

  for (const [idx, record] of records.entries()) {
    const missingFields: string[] = [];
    
    for (const field of REQUIRED_LINKAGE_FIELDS) {
      const value = getFieldValue(record, field);
      if (!value || value === null || (typeof value === 'string' && value.trim() === '')) {
        missingFields.push(field.label);
      }
    }

    if (missingFields.length === 0) {
      validCount++;
      continue;
    }

    issues.push({
      type: 'missing_linkage',
      recordIndex: idx,
      missingFields,
      severity: missingFields.includes('牌号') ? 'critical' : 
                (missingFields.length >= 3 ? 'high' : 'medium'),
      message: `记录 ${idx + 1} 缺少链路字段: ${missingFields.join(', ')}`,
    });

    const performanceFields = [
      'tensileStrength', 'yieldStrength', 'elongation', 'reductionArea',
      'impactEnergy', 'hardnessHv', 'fractureToughnessKIC',
      'creepRuptureLife', 'fatigueLife',
    ];
    const hasPerformanceData = performanceFields.some(f => {
      const v = record[f];
      return v !== null && v !== undefined && v !== '';
    });

    const hasGrade = getFieldValue(record, REQUIRED_LINKAGE_FIELDS[0]);
    if (hasPerformanceData && !hasGrade) {
      issues.push({
        type: 'orphan_performance',
        recordIndex: idx,
        severity: 'critical',
        message: `记录 ${idx + 1} 有性能数据但缺少牌号，无法溯源`,
      });
    }

    const hasGroupId = getFieldValue(record, REQUIRED_LINKAGE_FIELDS[4]);
    if (!hasGroupId) {
      const grade = getFieldValue(record, REQUIRED_LINKAGE_FIELDS[0]) || 'unknown';
      const process = getFieldValue(record, REQUIRED_LINKAGE_FIELDS[1]) || 'unknown';
      const sampling = getFieldValue(record, REQUIRED_LINKAGE_FIELDS[2]) || 'unknown';
      const test = getFieldValue(record, REQUIRED_LINKAGE_FIELDS[3]) || 'unknown';
      const suggestedGroupId = `${grade}_${process}_${sampling}_${test}`.toLowerCase().replace(/\s+/g, '_');
      
      record.testGroupId = suggestedGroupId;
      
      issues.push({
        type: 'missing_group_id',
        recordIndex: idx,
        suggestedGroupId,
        severity: 'medium',
        message: `记录 ${idx + 1} 缺少实验组ID，已自动生成: ${suggestedGroupId}`,
      });
    }
  }

  return { issues, validCount };
}

export interface ExtractionTask {
  id: string;
  title: string;
  inputText: string;
  taskType?: string; // 'standard' | 'literature' | 'material'
  // 兼容字段命名：同时支持 modelAId/modelBId/modelCId（接口类型）和 modelA/modelB/modelC（数据库表）
  modelAId?: string;
  modelBId?: string;
  modelCId?: string;
  modelA?: string | null;
  modelB?: string | null;
  modelC?: string | null;
  promptTemplateId?: string | null;
  fieldConfigId?: string | null;
  batchSize?: number | null;
  status?: string;
  sourceType?: string;
  ocrText?: string | null;
  ocrStatus?: string;
  errorMessage?: string | null;
  progressStage?: string | null;
  progressCurrent?: number;
  progressTotal?: number;
  createdAt?: string;
  updatedAt?: string;
  fileId?: string | null;
  originalFileName?: string | null;
  ocrProvider?: string | null;
}

export interface PromptTemplate {
  systemPrompt: string;
  userPromptTemplate: string;
}

export interface FieldConfig {
  fields: any[];
}

const defaultBatchConfig: BatchConfig = {
  maxBatchSize: 15000,
  overlapSize: 200,
  splitByParagraph: true,
};

// 默认并发数配置（可根据模型类型调整）
const DEFAULT_CONCURRENCY = 3;
const DASHSCOPE_CONCURRENCY = 2; // dashscope 模型较慢，降低并发

function htmlTableToMarkdown(html: string): string {
  const rows: string[][] = [];

  // 提取所有 <tr>...</tr>
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch;

  while ((trMatch = trRegex.exec(html)) !== null) {
    const trContent = trMatch[1];
    const cells: string[] = [];

    // 提取所有 <td> 和 <th>
    const cellRegex = /<(td|th)[^>]*>([\s\S]*?)<\/\1>/gi;
    let cellMatch;

    while ((cellMatch = cellRegex.exec(trContent)) !== null) {
      let cellText = cellMatch[2];

      // 移除单元格内的 HTML 标签
      cellText = cellText.replace(/<[^>]+>/g, '');
      // 解码 HTML 实体
      cellText = cellText.replace(/&amp;/g, '&');
      cellText = cellText.replace(/&lt;/g, '<');
      cellText = cellText.replace(/&gt;/g, '>');
      cellText = cellText.replace(/&nbsp;/g, ' ');
      // 清理 LaTeX 残留
      cellText = cellText.replace(/\$\s*/g, '');
      cellText = cellText.replace(/\^{{([^}]*)}}/g, '^$1');
      // 清理首尾空白
      cellText = cellText.trim();

      cells.push(cellText);
    }

    if (cells.length > 0) {
      rows.push(cells);
    }
  }

  if (rows.length === 0) return '';

  // 统一列数为最大列数
  const maxCols = Math.max(...rows.map(r => r.length));
  for (const row of rows) {
    while (row.length < maxCols) {
      row.push('');
    }
  }

  // 构建 Markdown 表格
  const lines: string[] = [];

  // 表头行（第一行）
  lines.push('| ' + rows[0].join(' | ') + ' |');

  // 分隔行
  lines.push('| ' + rows[0].map(() => '---').join(' | ') + ' |');

  // 数据行（从第二行开始）
  for (let i = 1; i < rows.length; i++) {
    lines.push('| ' + rows[i].join(' | ') + ' |');
  }

  return '\n' + lines.join('\n') + '\n';
}

/**
 * OCR文本 latin1错误编码utf8乱码修复
 * 改进判定逻辑：支持多种乱码模式
 */
function fixEncoding(text?: string): string {
  if (!text || typeof text !== 'string') return text ?? '';

  const originTrim = text.trim();
  if (originTrim.length === 0) return text;

  try {
    const rawBuf = Buffer.from(text, 'latin1');
    const decoded = rawBuf.toString('utf8');

    let countOrigin: number;
    let countDecode: number;

    if (text.length > 10000) {
      const sampleOrigin = text.slice(0, 200) + text.slice(-200);
      const sampleDecode = decoded.slice(0, 200) + decoded.slice(-200);
      countOrigin = (sampleOrigin.match(CHINESE_REG) || []).length;
      countDecode = (sampleDecode.match(CHINESE_REG) || []).length;
    } else {
      CHINESE_REG.lastIndex = 0;
      countOrigin = (text.match(CHINESE_REG) || []).length;
      CHINESE_REG.lastIndex = 0;
      countDecode = (decoded.match(CHINESE_REG) || []).length;
    }

    const hasMojibakeChar = MOJIBAKE_REG.test(text);
    
    // 改进判定逻辑：
    // 1. 如果原始文本汉字很少但解码后汉字大幅增加 → 修复（可能是纯乱码）
    // 2. 如果原始文本已有一定汉字，但存在典型乱码特征 → 修复（混合乱码）
    // 3. 如果解码后汉字数是原始的2倍以上 → 修复（明显的编码错误）
    const needFix = 
      (countOrigin === 0 && countDecode > 10) ||  // 纯乱码情况
      (countDecode > countOrigin * 2) ||          // 汉字大幅增加
      (countDecode > countOrigin && hasMojibakeChar); // 有乱码特征

    if (needFix) {
      logger.info(`OCR文本编码已修复，中文字符：${countOrigin} → ${countDecode}`);
      logger.debug(`原文片段: ${text.slice(0, 50)}...`);
      logger.debug(`修复后: ${decoded.slice(0, 50)}...`);
      return decoded;
    }

    return text;
  } catch (err) {
    logger.warn('Buffer转码失败', (err as Error).message);
    return text;
  }
}

// ===== OCR 文本清洗模块 =====
// OCR 常见噪声字符：控制字符、特殊符号、不可见字符
const OCR_NOISE_PATTERN = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

// 空行模式：连续多个换行或仅含空白的行
const EMPTY_LINE_PATTERN = /\n\s*\n\s*\n+/g;

// 表格分隔符：纯重复符号行（如 --------------- 或 =========== 或 ········）
const TABLE_SEPARATOR_PATTERN = /^[\s\-=·•*\.#]{2,}$/gm;

// 页码/页眉页脚特征：包含 "第 X 页 / 共 X 页"、"Page X of X"、仅数字短行
const PAGE_NOISE_PATTERNS = [
  /^第\s*\d+\s*页.*$/gm,
  /^共\s*\d+\s*页.*$/gm,
  /^Page\s+\d+.*$/gim,
  /^\d+\s*\/\s*\d+\s*$/gm,
];

export function sanitizeOcrText(text: string): string {
  if (!text) return '';

  // 0. 移除控制字符和不可见字符（BOM、NUL 等）
  text = text.replace(OCR_NOISE_PATTERN, '');

  // 1. 统一换行符，兼容 Windows \r\n 以及老版 \r
  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // 2. 编码修复：修复 UTF-8 → Latin1 双重编码问题
  text = fixEncoding(text);

  // 3. 过滤页眉页脚/页码噪声
  for (const pattern of PAGE_NOISE_PATTERNS) {
    text = text.replace(pattern, '');
  }

  // 4. 检测并过滤乱码行（包含大量 Unicode 私用区或异常字符的行）
  const lines = text.split('\n');
  const cleanLines = lines.filter(line => {
    // 空行保留
    if (line.trim() === '') return true;
    const badCharCount = (line.match(/[\u{100}-\u{2FF}\u{3400}-\u{4DBF}\u{E000}-\u{F8FF}]/gu) || []).length;
    // 如果一行中乱码字符占比超过 30%，视为乱码行并过滤
    return badCharCount / Math.max(line.length, 1) < 0.3;
  });
  text = cleanLines.join('\n');

  // 5. 移除纯重复符号行（如"-------------"）但保留 Markdown 表格分隔行（| --- |）
  text = text.replace(TABLE_SEPARATOR_PATTERN, (match) => {
    return match.includes('|') ? match : '';
  });

  // 6. 提取所有 <table>...</table> 块，逐个转为 Markdown 表格
  let result = text;
  const tableRegex = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  const tablesFound = result.match(tableRegex);
  if (tablesFound && tablesFound.length > 0) {
    logger.debug(`检测到 ${tablesFound.length} 个 HTML 表格，转换为 Markdown`);
  }
  result = result.replace(tableRegex, (match) => {
    return htmlTableToMarkdown(match);
  });

  // 7. 移除所有剩余 HTML 标签
  result = result.replace(/<div[^>]*>([\s\S]*?)<\/div>/gi, '$1\n');
  result = result.replace(/<[^>]+>/g, '');

  // 8. 解码常见 HTML 实体
  result = result.replace(/&amp;/g, '&');
  result = result.replace(/&lt;/g, '<');
  result = result.replace(/&gt;/g, '>');
  result = result.replace(/&nbsp;/g, ' ');
  result = result.replace(/&#39;/g, "'");
  result = result.replace(/&quot;/g, '"');

  // 9. 清理多余空行（最多保留 2 个连续换行）
  result = result.replace(EMPTY_LINE_PATTERN, '\n\n');

  // 10. 清理 LaTeX 残留符号
  result = result.replace(/\$\s*/g, '');
  result = result.replace(/\^{{([^}]*)}}/g, '^$1');

  const cleaned = result.trim();
  const diff = text.length - cleaned.length;
  if (diff > 1000) {
    logger.info(`OCR清洗完成：${text.length} → ${cleaned.length} 字符，清洗比例 ${((diff / text.length) * 100).toFixed(1)}%`);
  }
  return cleaned;
}

export function truncateText(text: string, maxLength: number = 80000): string {
  if (text.length <= maxLength) return text;
  logger.info(`文本已截断: ${text.length} -> ${maxLength} 字符`);
  return text.substring(0, maxLength) + '\n\n--- 文本已截断，以上为前 ' + maxLength + ' 字符 ---';
}

/**
 * 从模型输出中提取 JSON 数组
 * 容错策略：
 *   1. Markdown 代码块提取
 *   2. 直接 JSON.parse 解析
 *   3. 数组/对象正则提取
 *   4. 尾逗号修复 + 截断修复
 *   5. 逐字符解析
 *   6. 逐字符查找 JSON 片段
 */
export function extractJsonFromContent(content: string): any[] {
  if (!content || typeof content !== 'string') {
    return [];
  }

  logger.debug(`JSON 解析输入长度=${content.length}`);
  const trimmed = content.trim();

  // === 步骤 1：提取 markdown 代码块中的内容
  let jsonStr = trimmed;
  const codeBlockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) {
    jsonStr = codeBlockMatch[1].trim();
    logger.debug(`检测到 Markdown 代码块，已提取 ${jsonStr.length} 字符`);
  }

  // === 步骤 2：优先直接解析完整文本
  try {
    const parsed = JSON.parse(jsonStr);
    if (Array.isArray(parsed)) {
      logger.debug(`直接解析为数组，${parsed.length} 条记录`);
      return parsed;
    }
    if (typeof parsed === 'object' && parsed !== null) {
      const keys = Object.keys(parsed);
      // 自动解包：json_object 模式下模型可能输出 {"data":[...]} 而非 [...]
      if (keys.length === 1 && Array.isArray(parsed[keys[0]])) {
        logger.debug(`自动解包：对象key="${keys[0]}"，包含${parsed[keys[0]].length}条记录`);
        return parsed[keys[0]];
      }
      // 多 key 时尝试找第一个数组值
      for (const key of keys) {
        if (Array.isArray(parsed[key]) && parsed[key].length > 0) {
          logger.debug(`自动解包：从key="${key}"提取${parsed[key].length}条记录`);
          return parsed[key];
        }
      }
      return [parsed];
    }
  } catch {
    // 直接解析失败，继续尝试其他方式
  }

  // === 步骤 3：JSON 预清理（移除无效前缀/尾缀、尾逗号等）
  function cleanJsonString(str: string): string {
    // 3.1 移除尾逗号（如 `[{...},{...},]`）
    let cleaned = str;
    let prevCleaned: string | null = null;
    while (prevCleaned !== cleaned && prevCleaned !== null) {
      prevCleaned = cleaned;
      cleaned = cleaned.replace(/,\s*([\]}])/g, '$1');
    }
    return cleaned;
  }

  // === 步骤 4：数组/对象正则提取 + 尝试解析
  function tryParseArray(source: string): any[] | null {
    const arrayMatch = source.match(/\[[\s\S]*\]/);
    if (!arrayMatch) return null;

    let candidate = arrayMatch[0];
    try {
      const parsed = JSON.parse(candidate);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // 尝试修复尾逗号后再次解析
      const fixed = cleanJsonString(candidate);
      if (fixed !== candidate) {
        try {
          const reparsed = JSON.parse(fixed);
          if (Array.isArray(reparsed)) return reparsed;
        } catch {}
      }
    }
    return null;
  }

  // === 步骤 4a：尝试直接在 jsonStr 中找到第一个完整的 JSON 数组
  const arrayResult = tryParseArray(jsonStr);
  if (arrayResult && arrayResult.length > 0) {
    return arrayResult;
  }

  // === 步骤 5：尝试匹配单个对象 {...}（当输出不是数组而是单个对象）
  const objMatch = jsonStr.match(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/);
  if (objMatch) {
    try {
      const parsed = JSON.parse(objMatch[0]);
      if (typeof parsed === 'object' && parsed !== null) {
        return [parsed];
      }
    } catch {}
  }

  // === 步骤 6：截断 JSON 数组修复 - 当输出被截断导致 JSON 不完整
  const truncatedArrayMatch = jsonStr.match(/\[\s*\{/);
  if (truncatedArrayMatch) {
    const arrayStart = jsonStr.indexOf('[');
    const arrayContent = jsonStr.substring(arrayStart + 1);
    const objects: any[] = [];
    let depth = 0;
    let objStart = -1;
    let inString = false;
    let escapeNext = false;

    for (let i = 0; i < arrayContent.length; i++) {
      const char = arrayContent[i];

      // 处理转义字符
      if (escapeNext) {
        escapeNext = false;
        continue;
      }
      if (char === '\\') {
        escapeNext = true;
        continue;
      }
      if (char === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;

      if (char === '{' && depth === 0) {
        objStart = i;
      }
      if (char === '{') depth++;
      if (char === '}') {
        depth--;
        if (depth === 0 && objStart >= 0) {
          try {
            const objStr = arrayContent.substring(objStart, i + 1);
            const obj = JSON.parse(objStr);
            if (typeof obj === 'object' && obj !== null) {
              objects.push(obj);
            }
          } catch {
            // 单个对象解析失败，跳过
          }
          objStart = -1;
        }
      }
    }
    if (objects.length > 0) {
      logger.info(`截断JSON修复：提取到 ${objects.length} 个完整对象`);
      return objects;
    }
  }

  // === 步骤 7：多代码块提取（当输出有多个 ```json ... ``` 块）
  const multiCodeBlocks = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/gi);
  if (multiCodeBlocks && multiCodeBlocks.length > 1) {
    const allRecords: any[] = [];
    for (const block of multiCodeBlocks) {
      const innerMatch = block.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (!innerMatch) continue;
      try {
        const parsed = JSON.parse(innerMatch[1].trim());
        if (Array.isArray(parsed)) {
          allRecords.push(...parsed);
        } else if (typeof parsed === 'object' && parsed !== null) {
          allRecords.push(parsed);
        }
      } catch {
        // 单块失败，不影响整体
      }
    }
    if (allRecords.length > 0) {
      logger.info(`多代码块JSON修复：提取到 ${allRecords.length} 条记录`);
      return allRecords;
    }
  }

  logger.warn('JSON解析失败，原始内容前200字符: ' + trimmed.substring(0, 200));
  return [];
}

// 优化2: 并发处理批次，限制并发数
async function processBatchesConcurrently(
  batches: string[],
  modelConfig: ModelConfig,
  fields: string[],
  template: PromptTemplate,
  modelName: string = 'Model',
  taskId: string = '',
  concurrency: number = 3
): Promise<{ batchIndex: number; result: any[] }[]> {
  const batchResults: { batchIndex: number; result: any[] }[] = new Array(batches.length);
  let batchIndex = 0;
  const totalBatches = batches.length;

  // 工作线程：不断取下一个批次处理
  async function worker(workerId: number): Promise<void> {
    while (true) {
      const currentBatch = batchIndex++;
      if (currentBatch >= batches.length) break;
      
      try {
        const result = await extractWithProvider(modelConfig, batches[currentBatch], fields, template);
        const recordCount = Array.isArray(result) ? result.length : 1;
        const resultArray = Array.isArray(result) ? result : (result ? [result] : []);
        
        logger.info(`${modelName} 批次 ${currentBatch + 1}/${totalBatches} 完成, 记录数: ${recordCount} (worker-${workerId})`);
        
        // 按批次顺序保存结果
        batchResults[currentBatch] = { batchIndex: currentBatch, result: resultArray };
        
        if (taskId) {
          await db.update(extractionTasks).set({ progressCurrent: batchIndex, updatedAt: new Date().toISOString() }).where(eq(extractionTasks.id, taskId));
        }
      } catch (error) {
        logger.error(`${modelName} 批次 ${currentBatch + 1}/${totalBatches} 失败`, (error as Error).message);
        batchResults[currentBatch] = { batchIndex: currentBatch, result: [] };
        
        if (taskId) {
          await db.update(extractionTasks).set({ progressCurrent: batchIndex, updatedAt: new Date().toISOString() }).where(eq(extractionTasks.id, taskId));
        }
      }
    }
  }

  // 启动 N 个并发 worker
  const workerCount = Math.min(concurrency, batches.length);
  await Promise.all(Array.from({ length: workerCount }, (_, i) => worker(i)));

  return batchResults.filter(Boolean);
}

async function processBatchesWithRetry(
  batches: string[],
  modelConfig: ModelConfig,
  fields: string[],
  template: PromptTemplate,
  modelName: string = 'Model',
  taskId: string = ''
): Promise<{ batchIndex: number; result: any[] }[]> {
  // 根据模型提供商选择并发数
  const isDashscope = modelConfig.provider === 'dashscope';
  const concurrency = isDashscope ? DASHSCOPE_CONCURRENCY : DEFAULT_CONCURRENCY;
  logger.debug(`[${modelName}] 使用并发数=${concurrency} (provider=${modelConfig.provider})`);
  
  return processBatchesConcurrently(batches, modelConfig, fields, template, modelName, taskId, concurrency);
}

/**
 * 构建提取请求的消息体：
 * system = 字段设置提示词的 system + 「强提醒」后缀；user = 模板占位符替换（{fields}/{input_text}/{text}）
 */
export function buildExtractionMessages(
  fields: any[],
  template: PromptTemplate,
  text: string
): Array<{ role: 'system'; content: string } | { role: 'user'; content: string }> {
  const fieldNames = fields.map((f: any) => typeof f === 'string' ? f : (f.name || f.label || String(f)));

  let systemPrompt = template.systemPrompt;
  systemPrompt += '\n\n重要提醒：\n1. 你必须提取当前文本中出现的每一个牌号的完整数据，输出JSON数组。\n2. 当前文本可能是完整文档的一部分，只包含部分牌号，请提取文本中所有能识别的牌号。\n3. 不要只输出第一条记录，必须遍历所有牌号。\n4. 如果文本中有化学成分表，每行对应一个牌号，每行都要提取。\n5. 确保输出的JSON格式正确，不要包含任何额外的解释文字。\n6. 如果文本中的表格只有数据行没有表头，请参考上方或上下文中的表格表头来理解每列含义。每行数据对应一个牌号，都要提取。\n7. 严格从给定文本提取，不要根据常识或训练知识添加原文中没有的牌号。\n8. 如果某行数据明显不是牌号（如表格标题、注释、汇总行等），请跳过。';

  const userPromptContent = template.userPromptTemplate
    .replace('{fields}', fieldNames.join('、'))
    .replace('{input_text}', text)
    .replace('{text}', text); // 兼容两种占位符

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPromptContent },
  ];
}

export async function extractWithProvider(
  providerConfig: ModelConfig,
  text: string,
  fields: string[],
  template: PromptTemplate
): Promise<any> {
  const provider = createProvider(providerConfig);

  const messages = buildExtractionMessages(fields, template, text);

  // 诊断日志：打印替换后的 prompt 前500字
  logger.debug(`[诊断-Prompt] 替换后user prompt前500字: ${(messages[1] as any).content.substring(0, 500)}`);

  const result = await provider.chat({
    model: providerConfig.modelId,
    messages,
    temperature: 0.1,
    responseFormat: 'json',
    maxTokens: providerConfig.maxTokens,
  });

  logger.debug(`${providerConfig.modelId} 原始响应长度: ${result.content.length} 字符, tokens: ${result.usage.completionTokens}`);
  if (result.content.length > 0 && result.content.length < 500) {
    logger.debug(`${providerConfig.modelId} 原始响应内容: ${result.content}`);
  }
  logger.debug(`模型=${providerConfig.provider}, 响应长度=${result.content?.length ?? 0}`);
  logger.debug(`响应前2000字: ${result.content?.substring(0, 2000)}`);
  if (result.content && result.content.length > 2500) {
    logger.debug(`响应后500字: ${result.content.substring(result.content.length - 500)}`);
  }

  try {
    return extractJsonFromContent(result.content);
  } catch {
    return {};
  }
}

/**
 * 标准化牌号字符串 - 去除空格/特殊字符/常见噪声词，统一小写
 * 用于 A/B 模型牌号比较
 */
function normalizeGradeName(input: any): string {
  if (!input) return '';
  const str = typeof input === 'string' ? input : String(input);
  return str
    .replace(/[\s\-_()（）\[\]【】]/g, '')
    .replace(/[钢牌号材质种等型号编号材料$]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * 从记录中提取牌号键（用于匹配）
 */
function extractGradeKey(record: any): string {
  if (!record || typeof record !== 'object') return '';
  const candidates = [
    'gradeName', 'grade_name', 'grade', '牌号', '牌号名称',
    'materialName', 'material_name', '材料牌号',
    'steelGrade', 'steel_grade', 'name',
  ];
  for (const field of candidates) {
    const val = record[field];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return normalizeGradeName(val);
    }
  }
  return '';
}

/**
 * 从记录中提取牌号显示值（用于日志/展示，保留原始格式）
 */
function extractGradeDisplay(record: any, fallback: string = ''): string {
  if (!record || typeof record !== 'object') return fallback;
  const candidates = [
    'gradeName', 'grade_name', 'grade', '牌号', '牌号名称',
    'materialName', 'material_name', 'material', 'name',
  ];
  for (const field of candidates) {
    const val = record[field];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return fallback;
}

/**
 * 宽松比较两个值是否相等：
 *  - null/undefined/空字符串视为等价
 *  - 数字/字符串数字忽略格式差异
 *  - 字符串忽略前后空格和大小写
 */
function valuesEqual(valA: any, valB: any): boolean {
  if (valA === valB) return true;
  const isEmpty = (v: any) => v === null || v === undefined ||
    (typeof v === 'string' && (v.trim() === '' || v.trim() === '-' || v.trim().toLowerCase() === 'null' || v.trim().toLowerCase() === 'n/a'));
  if (isEmpty(valA) && isEmpty(valB)) return true;

  const strA = String(valA ?? '').trim().toLowerCase();
  const strB = String(valB ?? '').trim().toLowerCase();
  if (strA === strB) return true;

  // 数值比较（忽略百分号等单位）
  const numA = parseFloat(strA.replace(/[%％°℃℉MPa]/g, ''));
  const numB = parseFloat(strB.replace(/[%％°℃℉MPa]/g, ''));
  if (!isNaN(numA) && !isNaN(numB) && Math.abs(numA - numB) < 1e-9) {
    return true;
  }

  return false;
}

/**
 * 从记录中提取唯一键（用于文献数据模式的匹配）
 * 使用「牌号 + 取样位置 + 试验类型 + 环境条件」的组合作为唯一标识
 */
function extractLiteratureRecordKey(record: any): string {
  if (!record || typeof record !== 'object') return '';
  
  // 1. 优先使用 testGroupId（统一命名的试验组别ID）
  const testGroupIdCandidates = [
    'testGroupId', 'test_group_id', '试验组别ID', '试验组ID', 'groupID', 'group_id',
  ];
  for (const key of testGroupIdCandidates) {
    const val = record[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return `tgid:${String(val).trim().toLowerCase()}`;
    }
  }
  
  // 2. 降级到条件维度组合键
  const getVal = (keys: string[]): string => {
    for (const key of keys) {
      const snakeKey = key.replace(/[A-Z]/g, m => '_' + m.toLowerCase());
      const val = record[key] ?? record[snakeKey];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim().toLowerCase();
      }
    }
    return '';
  };
  
  const grade = getVal(['gradeName', 'grade_name', 'grade', '牌号', '牌号名称', 'materialName', 'material_name']);
  const samplingPos = getVal(['samplingPosition', 'sampling_position', '取样位置', 'sampleLocation', 'sample_location']);
  const testType = getVal(['testType', 'test_type', 'testConditionType', 'test_condition_type', '试验类型', '试验方法']);
  const hydrogenEnv = getVal(['hydrogenEnvironment', 'hydrogen_environment', 'testEnvironment', 'test_environment', '环境条件', '充氢条件', 'hydrogenChargingMethod', 'hydrogen_charging_method']);
  const hydrogenPressure = getVal(['hydrogenPressure', 'hydrogen_pressure', '氢气压力', '充氢压力']);
  const temperature = getVal(['testTemperature', 'test_temperature', '试验温度', '温度']);
  
  const parts = [grade, samplingPos, testType, hydrogenEnv, hydrogenPressure, temperature].filter(Boolean);
  return parts.length > 0 ? parts.join('|') : '';
}

/** 仲裁证据片段：命中位置前后各取的字符数 */
const EVIDENCE_RADIUS = 2000;
/** 未命中牌号时的回退片段长度 */
const EVIDENCE_FALLBACK_LEN = 4000;

/**
 * 从原文中定位与牌号相关的证据片段，供仲裁模型回原文核对。
 * 命中牌号时取该处前后 EVIDENCE_RADIUS 字符；未命中则回退为原文头部片段。
 */
function extractEvidence(sourceText: string, gradeKey: string): string {
  if (!sourceText) return '';
  const anchor = (gradeKey || '').trim();
  // 排除 "记录N" 这类占位标识
  if (anchor.length >= 2 && !/^记录\d+$/.test(anchor)) {
    const idx = sourceText.indexOf(anchor);
    if (idx >= 0) {
      const start = Math.max(0, idx - EVIDENCE_RADIUS);
      const end = Math.min(sourceText.length, idx + EVIDENCE_RADIUS);
      return sourceText.slice(start, end);
    }
  }
  return sourceText.slice(0, EVIDENCE_FALLBACK_LEN);
}

export async function compareResults(
  providerConfig: ModelConfig,
  resultA: any[],
  resultB: any[],
  mergeStrategy: 'by_grade' | 'by_condition' = 'by_grade',
  sourceText?: string
): Promise<{ diffs: any[]; finalResult: any[]; linkageIssues?: any[]; fallbackCount: number }> {
  const provider = createProvider(providerConfig);
  const allDiffs: any[] = [];
  const finalResult: any[] = [];
  /** 因仲裁降级（结果不明确 / 调用失败）而默认采纳A的字段数 */
  let fallbackCount = 0;

  // 字段名归一化（snake_case→camelCase，化学成分_X→X，中文字段名→英文）
  // 使用知识库统一映射，避免 std_no/stdNo 被当成两个字段
  const normalizedA = resultA.map(r => normalizeRecordFields(r));
  const normalizedB = resultB.map(r => normalizeRecordFields(r));

  logger.info(`[比对] 开始比对, Model A 记录数=${normalizedA.length}, Model B 记录数=${normalizedB.length}, 合并策略=${mergeStrategy}`);

  const extractKey = mergeStrategy === 'by_condition'
    ? (r: any) => extractLiteratureRecordKey(r) || extractGradeKey(r)
    : (r: any) => extractGradeKey(r);

  // 构建 Model B 的索引 - 使用标准化后的键，记录原始索引
  interface BIndexEntry { record: any; index: number; used: boolean; }
  const bIndex = new Map<string, BIndexEntry>();
  const bEntries: BIndexEntry[] = [];
  
  for (let i = 0; i < normalizedB.length; i++) {
    const record = normalizedB[i];
    const key = extractKey(record) || `b_unknown_${i}`;
    const entry: BIndexEntry = { record, index: i, used: false };
    bEntries.push(entry);
    if (!bIndex.has(key)) {
      bIndex.set(key, entry);
    }
  }

  logger.debug(`[比对] Model B 索引构建完成, 共 ${bEntries.length} 条记录`);

  // 工具函数：查找 Model B 中的匹配记录
  function findMatchingB(aKey: string, aRecord: any): any | null {
    if (!aKey) return null;

    // 1. 精确匹配
    if (bIndex.has(aKey)) {
      const entry = bIndex.get(aKey)!;
      if (!entry.used) {
        entry.used = true;
        return entry.record;
      }
    }

    // 2. 前缀/包含匹配（仅按牌号合并模式使用；按条件区分模式只用精确匹配）
    if (mergeStrategy === 'by_grade') {
      for (const entry of bEntries) {
        if (entry.used) continue;
        const bKey = extractKey(entry.record) || `b_unknown_${entry.index}`;
        if (bKey !== '' && (bKey === aKey || bKey.startsWith(aKey) || aKey.startsWith(bKey))) {
          entry.used = true;
          return entry.record;
        }
      }
    }
    return null;
  }

  // ======= 处理 Model A 的每条记录 =======
  for (let i = 0; i < normalizedA.length; i++) {
    const recordA = normalizedA[i];
    const keyA = extractKey(recordA) || `a_unknown_${i}`;
    const displayKey = extractGradeDisplay(recordA, `记录${i + 1}`);
    const recordB = findMatchingB(keyA, recordA);

    logger.debug(`[比对] 处理牌号 ${i + 1}/${normalizedA.length}: ${displayKey}, 有匹配B记录=${!!recordB}`);

    const finalRec = { ...recordA };
    const recordDiffs: any[] = [];

    if (recordB) {
      const allFields = new Set<string>([...Object.keys(recordA), ...Object.keys(recordB)]);

      for (const field of allFields) {
        const valA = recordA[field];
        const valB = recordB[field];

        if (valuesEqual(valA, valB)) {
          finalRec[field] = valA;
        } else if (valA === null || valA === undefined || (typeof valA === 'string' && valA.trim() === '')) {
          finalRec[field] = valB;
        } else if (valB === null || valB === undefined || (typeof valB === 'string' && valB.trim() === '')) {
          finalRec[field] = valA;
        } else {
          recordDiffs.push({
            field,
            valueA: valA,
            valueB: valB,
            gradeName: displayKey,
          });
        }
      }

      // 批量仲裁
      if (recordDiffs.length > 0) {
        try {
          const diffList = recordDiffs.map((d, i) =>
            `${i + 1}. 字段 "${d.field}": 模型A="${d.valueA}", 模型B="${d.valueB}"`
          ).join('\n');

          // 回原文核对：定位该牌号的证据片段
          const evidence = extractEvidence(sourceText || '', displayKey);

          const buildArbitrationPrompt = (withEvidence: boolean) => {
            if (withEvidence && evidence) {
              return `你是一个材料科学数据专家。以下是对牌号"${displayKey}"的提取结果分歧，请依据下方原文片段逐一判断哪个模型的值更准确。

分歧列表：
${diffList}

原文片段（供核对，可能不完整）：
${evidence}

要求：
1. 优先依据原文片段中的证据判断；若原文未提及该字段，再依据材料学常识判断
2. reason 中简要引用原文依据（若结论来自原文）

请以 JSON 数组格式返回仲裁结果，每个元素包含：
- "index": 差异序号
- "chosen": "A" 或 "B"
- "reason": 简短理由

仅返回 JSON 数组。`;
            }
            return `你是一个材料科学数据专家。以下是对牌号"${displayKey}"的提取结果差异，请逐一判断哪个模型的值更准确。

差异列表：
${diffList}

请以 JSON 数组格式返回仲裁结果，每个元素包含：
- "index": 差异序号
- "chosen": "A" 或 "B"
- "reason": 简短理由

仅返回 JSON 数组。`;
          };

          const arbitrationMessages = (withEvidence: boolean): Array<{ role: 'system' | 'user'; content: string }> => [
            { role: 'system', content: '你是数据比对专家，只输出JSON数组，不要其他内容。' },
            { role: 'user', content: buildArbitrationPrompt(withEvidence) },
          ];

          // L4 双档重试：先回原文核对，失败则降级为纯差异列表
          // reasoningEffort=low：实测三档准确率相同，low 输出token与延迟最低（仅对支持该参数的 provider 生效）
          let arbitrationResult;
          try {
            arbitrationResult = await provider.chat({
              model: providerConfig.modelId,
              messages: arbitrationMessages(true),
              temperature: 0.1,
              maxTokens: providerConfig.maxTokens,
              reasoningEffort: 'low',
            });
          } catch (evidenceErr: any) {
            if (!evidence) throw evidenceErr;
            logger.warn(`[比对] 牌号"${displayKey}"回原文仲裁失败，降级为纯差异列表重试: ${(evidenceErr as Error)?.message || evidenceErr}`);
            arbitrationResult = await provider.chat({
              model: providerConfig.modelId,
              messages: arbitrationMessages(false),
              temperature: 0.1,
              maxTokens: providerConfig.maxTokens,
              reasoningEffort: 'low',
            });
          }

          logger.debug(`[比对] 牌号="${displayKey}" 仲裁结果长度: ${arbitrationResult.content?.length ?? 0}`);

          if (!arbitrationResult.content || arbitrationResult.content.trim() === '') {
            logger.error(`[比对] 牌号="${displayKey}" 仲裁结果为空`);
            throw new Error('仲裁结果为空');
          }

          let arbitrations: any[] = [];
          try {
            const parsed = JSON.parse(arbitrationResult.content);
            if (Array.isArray(parsed)) {
              arbitrations = parsed;
            } else if (parsed && typeof parsed === 'object') {
              // 兼容模型输出的多种包裹形式：{"result":[...]} / {"results":[...]} / {"arbitration_results":[...]}
              const wrapperKey = ['result', 'results', 'arbitration_results', 'data', 'items']
                .find((k) => Array.isArray((parsed as any)[k]));
              arbitrations = wrapperKey ? (parsed as any)[wrapperKey] : [parsed];
            }
          } catch (_parseErr) {
            const fallback = extractJsonFromContent(arbitrationResult.content);
            if (Array.isArray(fallback) && fallback.length > 0) {
              arbitrations = fallback;
            }
          }

          let unclearCount = 0;
          for (let i = 0; i < recordDiffs.length; i++) {
            const diff = recordDiffs[i];
            const arb = arbitrations.find((a: any) => a.index === i + 1) || arbitrations[i];

            // 模型输出的大小写/空白可能不稳定，统一归一化后再判定
            const chosenRaw = String(arb?.chosen ?? '').trim().toUpperCase();

            if (arb && (chosenRaw === 'A' || chosenRaw === 'B')) {
              const chosen = chosenRaw;
              const chosenValue = chosen === 'A' ? diff.valueA : diff.valueB;
              finalRec[diff.field] = chosenValue;

              allDiffs.push({
                ...diff,
                gradeName: displayKey,
                resolution: chosen === 'A' ? '采纳A' : '采纳B',
                reason: arb.reason || `模型C判定采纳${chosen}`,
                fallback: null,
              });
            } else {
              fallbackCount++;
              unclearCount++;
              allDiffs.push({
                ...diff,
                gradeName: displayKey,
                resolution: '采纳A',
                reason: '仲裁结果不明确，默认采纳模型A',
                fallback: 'unclear',
              });
            }
          }
          if (unclearCount > 0) {
            logger.warn(`[比对] 牌号"${displayKey}"有 ${unclearCount}/${recordDiffs.length} 个字段仲裁结果不明确（未识别模型输出形状），已降级采纳A`);
          }
        } catch (error) {
          logger.error(`[比对] 牌号${displayKey}批量仲裁失败`, (error as Error).message);
          for (const diff of recordDiffs) {
            fallbackCount++;
            allDiffs.push({
              ...diff,
              gradeName: displayKey,
              resolution: '采纳A',
              reason: '仲裁失败，默认采纳模型A',
              fallback: 'error',
            });
          }
        }
      }
    }

    finalResult.push(finalRec);
  }

  // ======= 处理 Model B 中剩余未匹配记录 =======
  for (const entry of bEntries) {
    if (entry.used) continue;
    const recordB = entry.record;

    finalResult.push({ ...recordB });
  }

  logger.info(`[比对] 比对完成, 最终结果数=${finalResult.length}, 差异数=${allDiffs.length}, 降级数=${fallbackCount}`);
  if (fallbackCount > 0 && allDiffs.length > 0) {
    logger.warn(`[比对] 本次共 ${fallbackCount}/${allDiffs.length} 个差异字段仲裁降级（${((fallbackCount / allDiffs.length) * 100).toFixed(1)}%），这些字段未真正经过模型C仲裁`);
  }

  return { diffs: allDiffs, finalResult, fallbackCount };
}

export async function runExtraction(task: ExtractionTask, modelConfigs: { a: ModelConfig; b: ModelConfig; c: ModelConfig }, template: PromptTemplate, fieldConfig: FieldConfig, stdType?: string): Promise<void> {
  await db.update(extractionTasks).set({ status: 'extracting', updatedAt: new Date().toISOString() }).where(eq(extractionTasks.id, task.id));

  // Model B (qwen-plus) 使用更小的批次大小强制多段提取
  // 修改后：DeepSeek 也使用较小的批次大小，确保每批次输出不超过 maxTokens
  const batchConfigA: BatchConfig = {
    ...defaultBatchConfig,
    maxBatchSize: task.batchSize || 8000,
    overlapSize: 500,
  };
  
  const batchConfigB: BatchConfig = {
    ...defaultBatchConfig,
    maxBatchSize: modelConfigs.b.provider === 'dashscope' ? 3000 : (task.batchSize || 15000),
    overlapSize: modelConfigs.b.provider === 'dashscope' ? 500 : defaultBatchConfig.overlapSize,
  };

  // 先清洗整文（HTML表格→Markdown），再截断，再分批
  const cleanedText = sanitizeOcrText(task.inputText || '');
  const truncatedText = truncateText(cleanedText);
  
  logger.info(`[提取] 任务ID=${task.id}, 原始文本长度=${cleanedText.length}, 截断后=${truncatedText.length}`);
  logger.info(`[提取] Model A 批次配置: maxBatchSize=${batchConfigA.maxBatchSize}, overlapSize=${batchConfigA.overlapSize}`);
  logger.info(`[提取] Model B 批次配置: maxBatchSize=${batchConfigB.maxBatchSize}, overlapSize=${batchConfigB.overlapSize}`);

  // 根据 stdType 决定合并策略：文献类型(literature/test_method)按条件区分，材料标准按牌号合并
  const mergeStrategy: 'by_grade' | 'by_condition' = 
    (stdType === 'literature' || stdType === 'test_method') ? 'by_condition' : 'by_grade';
  
  logger.info(`[提取] 任务ID=${task.id}, stdType=${stdType}, 合并策略=${mergeStrategy}`);

  // Model A 使用正常批次大小
  let batchesA = splitText(truncatedText, batchConfigA);

  // Model B 使用差异化批次大小（dashscope 使用更小批次）
  let batchesB = splitText(truncatedText, batchConfigB);

  logger.info(`[提取] Model A 分成 ${batchesA.length} 个批次, Model B 分成 ${batchesB.length} 个批次`);
  
  // 强制最小批次数：即使文本较短，也分成至少2个批次，确保多牌号能被正确识别
  const minBatches = 2;
  if (batchesA.length < minBatches && truncatedText.length > 2000) {
    const forcedBatchSize = Math.floor(truncatedText.length / minBatches) + 1;
    const forcedConfigA = { ...batchConfigA, maxBatchSize: forcedBatchSize };
    const forcedBatchesA = splitText(truncatedText, forcedConfigA);
    logger.info(`[提取] Model A 强制分批: 原 ${batchesA.length} 批 → 强制 ${forcedBatchesA.length} 批 (每批 ${forcedBatchSize} 字符)`);
    batchesA = forcedBatchesA;
  }
  
  if (batchesB.length < minBatches && truncatedText.length > 2000) {
    const forcedBatchSize = Math.floor(truncatedText.length / minBatches) + 1;
    const forcedConfigB = { ...batchConfigB, maxBatchSize: forcedBatchSize };
    const forcedBatchesB = splitText(truncatedText, forcedConfigB);
    logger.info(`[提取] Model B 强制分批: 原 ${batchesB.length} 批 → 强制 ${forcedBatchesB.length} 批 (每批 ${forcedBatchSize} 字符)`);
    batchesB = forcedBatchesB;
  }

  // 提取字段名称，处理对象数组情况
  const fieldNames = fieldConfig.fields.map((f: any) => typeof f === 'string' ? f : (f.name || f.label || String(f)));

  // 优化后：Model A 和 Model B 并行提取
  await db.update(extractionTasks).set({ 
    progressStage: 'extracting', 
    progressTotal: batchesA.length + batchesB.length, 
    progressCurrent: 0, 
    updatedAt: new Date().toISOString() 
  }).where(eq(extractionTasks.id, task.id));

  const [resultsA, resultsB] = await Promise.all([
    processBatchesWithRetry(batchesA, modelConfigs.a, fieldNames, template, 'Model A', task.id).catch(err => {
      logger.error('[提取] Model A 并行提取失败', err.message);
      return []; // A 失败不阻塞 B
    }),
    processBatchesWithRetry(batchesB, modelConfigs.b, fieldNames, template, 'Model B', task.id).catch(err => {
      logger.error('[提取] Model B 并行提取失败', err.message);
      return []; // B 失败不阻塞 A
    }),
  ]);

  // 检查是否至少有一个模型返回了结果
  if (resultsA.length === 0 && resultsB.length === 0) {
    throw new Error('两个模型提取均失败');
  }

  // 调试日志：查看每个批次的结果数量
  logger.info('[提取] === Model A 各批次结果统计 ===');
  let totalA = 0;
  for (let i = 0; i < resultsA.length; i++) {
    const count = resultsA[i]?.result?.length || 0;
    totalA += count;
    logger.info(`[提取] Model A 批次 ${i+1}: ${count} 条记录`);
  }
  logger.info(`[提取] Model A 总计: ${totalA} 条记录`);

  logger.info('[提取] === Model B 各批次结果统计 ===');
  let totalB = 0;
  for (let i = 0; i < resultsB.length; i++) {
    const count = resultsB[i]?.result?.length || 0;
    totalB += count;
    logger.info(`[提取] Model B 批次 ${i+1}: ${count} 条记录`);
  }
  logger.info(`[提取] Model B 总计: ${totalB} 条记录`);

  const allResultsA = resultsA.flatMap(r => r.result);
  const allResultsB = resultsB.flatMap(r => r.result);
  
  const mergedA = mergeBatchResults(allResultsA, mergeStrategy);
  const mergedB = mergeBatchResults(allResultsB, mergeStrategy);
  
  logger.info(`[提取] Model A 合并后去重: ${mergedA.length} 条记录`);
  logger.info(`[提取] Model B 合并后去重: ${mergedB.length} 条记录`);

  for (const { batchIndex, result } of resultsA) {
    await db.insert(extractionResults).values({
      id: uuidv4(),
      taskId: task.id,
      sourceModel: 'model_a',
      batchIndex,
      resultJson: JSON.stringify(result ?? []),
    });
  }

  for (const { batchIndex, result } of resultsB) {
    await db.insert(extractionResults).values({
      id: uuidv4(),
      taskId: task.id,
      sourceModel: 'model_b',
      batchIndex,
      resultJson: JSON.stringify(result ?? []),
    });
  }

  await db.update(extractionTasks).set({ status: 'comparing', progressStage: 'comparing', progressCurrent: 0, progressTotal: 0, updatedAt: new Date().toISOString() }).where(eq(extractionTasks.id, task.id));

  // 传入清洗后的原文，供仲裁模型回原文核对（方案B）
  const comparison = await compareResults(modelConfigs.c, mergedA, mergedB, mergeStrategy, truncatedText);
  logger.info(`[提取] 比对完成, 合并策略: ${mergeStrategy}`);
  if (comparison.fallbackCount > 0) {
    logger.warn(`[提取] 仲裁降级 ${comparison.fallbackCount} 处，这些字段三模型仲裁退化为单模型（直接采纳A），未真正经过模型C判定`);
  }

  // ========== 字段归一化：合并中英文同义字段，去重 ==========
  // 必须在最终合并之前进行，确保 extractLiteratureRecordKey 能正确匹配字段
  if (comparison.finalResult && comparison.finalResult.length > 0) {
    const beforeCount = new Set<string>();
    comparison.finalResult.forEach(r => Object.keys(r).forEach(k => beforeCount.add(k)));
    
    comparison.finalResult = normalizeRecords(comparison.finalResult, { mergeCustomFields: true });
    
    const afterCount = new Set<string>();
    comparison.finalResult.forEach(r => Object.keys(r).forEach(k => afterCount.add(k)));
    
    if (beforeCount.size !== afterCount.size) {
      logger.info(`[提取] 字段归一化: ${beforeCount.size} → ${afterCount.size} 个字段（合并中英文同义字段）`);
    }
  }

  // ========== 最终合并：同一 testGroupId 的多条记录互补合并 ==========
  // 比对后，同一试验条件可能仍有多条记录（如A/B模型中条件命名不同导致匹配失败，但testGroupId相同）
  // 必须在字段归一化之后进行，确保字段名一致
  if (mergeStrategy === 'by_condition' && comparison.finalResult && comparison.finalResult.length > 0) {
    const mergedByTgid = new Map<string, any>();
    let mergeCount = 0;
    
    for (const record of comparison.finalResult) {
      const key = extractLiteratureRecordKey(record);
      if (!key) {
        // 没有 testGroupId 和条件字段的记录，直接保留
        mergedByTgid.set(`orphan_${mergeCount++}`, { ...record });
        continue;
      }
      
      if (mergedByTgid.has(key)) {
        const existing = mergedByTgid.get(key)!;
        // 互补合并：保留已有非空值，新值只补填空字段
        for (const [k, v] of Object.entries(record)) {
          if (
            existing[k] === null ||
            existing[k] === undefined ||
            (typeof existing[k] === 'string' && existing[k].trim() === '')
          ) {
            existing[k] = v;
          }
        }
      } else {
        mergedByTgid.set(key, { ...record });
      }
    }
    
    const beforeCount = comparison.finalResult.length;
    comparison.finalResult = Array.from(mergedByTgid.values());
    const afterCount = comparison.finalResult.length;
    if (beforeCount !== afterCount) {
      logger.info(`[提取] 最终合并: ${beforeCount} → ${afterCount} 条记录（按testGroupId/条件合并）`);
    }
  }

  // ========== 链路完整性校验 ==========
  if (comparison.finalResult && comparison.finalResult.length > 0) {
    const linkageResult = validateLinkageIntegrity(comparison.finalResult);
    logger.info(`[提取] 链路完整性校验: ${linkageResult.validCount}/${comparison.finalResult.length} 条记录完整`);
    
    if (linkageResult.issues.length > 0) {
      logger.warn(`[提取] 发现 ${linkageResult.issues.length} 个链路问题:`);
      for (const issue of linkageResult.issues.slice(0, 10)) {
        const severityMap = { critical: '严重', high: '高', medium: '中', low: '低' };
        logger.warn(`  - [${severityMap[issue.severity]}] 记录${issue.recordIndex + 1}: ${issue.message}`);
        if (issue.suggestedGroupId) {
          logger.warn(`    建议实验组ID: ${issue.suggestedGroupId}`);
        }
      }
      if (linkageResult.issues.length > 10) {
        logger.warn(`  - ... 还有 ${linkageResult.issues.length - 10} 个问题未显示`);
      }
      
      // 将链路问题保存到 comparisonResults 的 extraData 字段
      comparison.linkageIssues = linkageResult.issues;
    }
  }

  // ========== 记录清理：剔除模型包字段与「无有效数据」记录 ==========
  {
    const sanitized = sanitizeRecords(comparison.finalResult);
    if (sanitized.droppedNoData > 0 || Object.keys(sanitized.strippedKeys).length > 0) {
      logger.warn(
        `[提取] 记录清理: 剔除无有效数据记录 ${sanitized.droppedNoData} 条; 剔除模型包字段 ${JSON.stringify(
          sanitized.strippedKeys
        )}`
      );
    }
    comparison.finalResult = sanitized.records;
  }

  // ========== 知识库自动学习：从提取结果中发现新字段别名 ==========
  try {
    if (comparison.finalResult && comparison.finalResult.length > 0) {
      const learnResult = await knowledgeBase.learnFieldAliases(comparison.finalResult, {
        taskId: task.id,
        source: task.taskType === 'literature' ? 'literature_extraction' : 'standard_extraction',
        category: task.taskType === 'literature' ? '文献提取' : '标准提取',
      });
      
      // 将新学习到的别名同步到 fieldNormalization
      if (learnResult.learned > 0) {
        const { setFieldAliases } = await import('../utils/fieldNormalization');
        setFieldAliases(learnResult.newAliases);
        logger.info(`[知识库] 字段别名已同步到归一化模块: ${learnResult.learned} 个`);
      }
    }
  } catch (learnError) {
    logger.warn('[知识库] 字段别名学习失败（不影响主流程）', learnError);
  }

  // ========== 为每条记录注入文件元数据 ==========
  const finalResultWithMetadata = (comparison.finalResult || []).map((record: any) => {
    const result: any = { ...record };
    // 文件元数据（溯源信息）
    result.sourceTaskId = task.id;
    result.sourceFileName = task.originalFileName || '';
    result.sourceFileId = task.fileId || '';
    result.sourceTaskTitle = task.title || '';
    result.sourceStdType = stdType || 'material';
    // 如果模型输出的 fileName 为空，用真实文件名填充
    if (!result.fileName && task.originalFileName) {
      result.fileName = task.originalFileName;
    }
    return result;
  });

  await db.insert(comparisonResults).values({
    id: uuidv4(),
    taskId: task.id,
    resultJson: JSON.stringify(comparison ?? {}),
    finalJson: JSON.stringify(finalResultWithMetadata),
  });

  // ========== 执行合并服务（含幻觉检测） ==========
  logger.info('[合并] 开始执行合并服务...');
  const merged: MergedResult = mergeAllResults(
    resultsA.map(r => ({ batchIndex: r.batchIndex, result: r.result })),
    resultsB.map(r => ({ batchIndex: r.batchIndex, result: r.result })),
    task.inputText || task.ocrText || '',
    mergeStrategy
  );
  logger.info(`[合并] 完成: Model A ${merged.model_a.length} 条, Model B ${merged.model_b.length} 条`);
  const hallucinatedA = merged.model_a.filter(r => r.isHallucinated).length;
  const hallucinatedB = merged.model_b.filter(r => r.isHallucinated).length;
  logger.info(`[合并] 幻觉检测: Model A ${hallucinatedA} 条, Model B ${hallucinatedB} 条`);

  // ========== 自动同步到知识库 ==========
  try {
    const fileName = task.originalFileName || '';
    const stdNoMatch = fileName.match(/GB\/T\s*\d+[.-]?\d*/i) || fileName.match(/GB\s*\d+/i);
    const stdNo = stdNoMatch ? stdNoMatch[0].replace(/\s+/g, ' ').toUpperCase() : 'UNKNOWN';

    const recordsForKnowledge = [
      ...merged.model_a.map(r => ({ gradeName: r.牌号, ...r.fields })),
      ...merged.model_b.map(r => ({ gradeName: r.牌号, ...r.fields })),
    ];

    const { synced, newGrades } = await knowledgeBase.syncExtractionResult(
      task.id,
      task.fileId || '',
      stdNo,
      recordsForKnowledge
    );
    logger.info(`[知识库] 自动同步完成: stdNo=${stdNo}, synced=${synced}, newGrades=${newGrades.length}`);
  } catch (kbErr) {
    logger.error('[知识库] 自动同步失败，不影响主流程', (kbErr as Error).message);
  }

  // 保存合并结果到 task
  await db.update(extractionTasks).set({
    mergedResult: JSON.stringify(merged),
  }).where(eq(extractionTasks.id, task.id));

  // ========== 自动创建 material_records ==========
  logger.info('[提取] 开始创建材料记录...');
  const finalRecords = finalResultWithMetadata; // 使用带元数据的结果
  
  // 辅助函数：同时兼容 camelCase 和 snake_case
  function getField(record: any, camelKey: string): any {
    const snakeKey = camelKey.replace(/[A-Z]/g, m => '_' + m.toLowerCase());
    return record[camelKey] ?? record[snakeKey] ?? null;
  }
  
  let insertedCount = 0;
  let failedCount = 0;
  
  for (let recordIndex = 0; recordIndex < finalRecords.length; recordIndex++) {
    const record = finalRecords[recordIndex];
    
    try {
      // 构建材料记录对象
      const materialRecord = {
        id: uuidv4(),
        taskId: task.id,
        gradeName: getField(record, 'gradeName') || '',
        
        // 文件元数据（溯源信息）
        sourceFileId: task.fileId || null,
        sourceFileName: task.originalFileName || null,
        sourceTaskTitle: task.title || null,
        
        // 基础信息
        serialNo: getField(record, 'serialNo'),
        systemCode: getField(record, 'systemCode'),
        systemName: getField(record, 'systemName'),
        systemCountry: getField(record, 'systemCountry'),
        stdNo: getField(record, 'stdNo'),
        stdName: getField(record, 'stdName'),
        stdRemark: getField(record, 'stdRemark'),
        publishDate: getField(record, 'publishDate'),
        matNoType: getField(record, 'matNoType'),
        matNo: getField(record, 'matNo'),
        baseElement: getField(record, 'baseElement'),
        gradeDesc: getField(record, 'gradeDesc'),
        matCategoryTech: getField(record, 'matCategoryTech'),
        matCategoryIndustry: getField(record, 'matCategoryIndustry'),
        productCategory: getField(record, 'productCategory'),
        shape: getField(record, 'shape'),
        usage: getField(record, 'usage'),
        deliveryCondition: getField(record, 'deliveryCondition'),
        
        // 化学成分（使用常量配置）
        ...Object.fromEntries(
          CHEMICAL_ELEMENTS.map(element => [element, record[element]?.toString()])
        ),
        
        // 碳当量
        ceqFormula: getField(record, 'ceqFormula'),
        ceqValue: getField(record, 'ceqValue')?.toString(),
        pcmFormula: getField(record, 'pcmFormula'),
        pcmValue: getField(record, 'pcmValue')?.toString(),
        
        // 工艺信息
        smeltingProcess: getField(record, 'smeltingProcess'),
        castingProcess: getField(record, 'castingProcess'),
        formingProcess: getField(record, 'formingProcess'),
        heatTreatment: getField(record, 'heatTreatment'),
        surfaceTreatment: getField(record, 'surfaceTreatment'),
        solutionTemp: getField(record, 'solutionTemp')?.toString(),
        solutionTime: getField(record, 'solutionTime')?.toString(),
        quenchingTemp: getField(record, 'quenchingTemp')?.toString(),
        quenchingMedium: getField(record, 'quenchingMedium'),
        temperingTemp: getField(record, 'temperingTemp')?.toString(),
        temperingTime: getField(record, 'temperingTime')?.toString(),
        agingTemp: getField(record, 'agingTemp')?.toString(),
        agingTime: getField(record, 'agingTime')?.toString(),
        annealingTemp: getField(record, 'annealingTemp')?.toString(),
        annealingTime: getField(record, 'annealingTime')?.toString(),
        normalizingTemp: getField(record, 'normalizingTemp')?.toString(),
        normalizingTime: getField(record, 'normalizingTime')?.toString(),
        coolingRate: getField(record, 'coolingRate')?.toString(),
        warmWorkingTemp: getField(record, 'warmWorkingTemp')?.toString(),
        coldWorkingRate: getField(record, 'coldWorkingRate')?.toString(),
        
        // 力学性能
        tensileStrength: getField(record, 'tensileStrength')?.toString(),
        yieldStrength: getField(record, 'yieldStrength')?.toString(),
        elongation: getField(record, 'elongation')?.toString(),
        reductionArea: getField(record, 'reductionArea')?.toString(),
        impactEnergy: getField(record, 'impactEnergy')?.toString(),
        hardnessHb: getField(record, 'hardnessHb')?.toString(),
        hardnessHrc: getField(record, 'hardnessHrc')?.toString(),
        hardnessHv: getField(record, 'hardnessHv')?.toString(),
        bendDiameter: getField(record, 'bendDiameter')?.toString(),
        bendAngle: getField(record, 'bendAngle')?.toString(),
        impactTemp: getField(record, 'impactTemp')?.toString(),
        fractureToughnessKic: getField(record, 'fractureToughnessKic')?.toString(),
        fractureToughnessJic: getField(record, 'fractureToughnessJic')?.toString(),
        ctod: getField(record, 'ctod')?.toString(),
        fatigueLimit: getField(record, 'fatigueLimit')?.toString(),
        fatigueRatio: getField(record, 'fatigueRatio')?.toString(),
        creepStrength: getField(record, 'creepStrength')?.toString(),
        creepRuptureStrength: getField(record, 'creepRuptureStrength')?.toString(),
        creepRate: getField(record, 'creepRate')?.toString(),
        fatigueCrackGrowthRate: getField(record, 'fatigueCrackGrowthRate')?.toString(),
        shearStrength: getField(record, 'shearStrength')?.toString(),
        compressiveStrength: getField(record, 'compressiveStrength')?.toString(),
        poissonRatio: getField(record, 'poissonRatio')?.toString(),
        elasticModulus: getField(record, 'elasticModulus')?.toString(),
        shearModulus: getField(record, 'shearModulus')?.toString(),

        // 试验条件
        testType: getField(record, 'testType'),
        testStandard: getField(record, 'testStandard'),
        testTemperature: getField(record, 'testTemperature')?.toString(),
        testEnvironment: getField(record, 'testEnvironment'),
        samplingPosition: getField(record, 'samplingPosition'),
        sampleOrientation: getField(record, 'sampleOrientation'),
        sampleThickness: getField(record, 'sampleThickness')?.toString(),
        hydrogenPressure: getField(record, 'hydrogenPressure')?.toString(),
        hydrogenConcentration: getField(record, 'hydrogenConcentration')?.toString(),
        chargingMethod: getField(record, 'chargingMethod') ?? getField(record, 'hydrogenChargingMethod'),
        chargingTime: (getField(record, 'chargingTime') ?? getField(record, 'hydrogenChargingTime'))?.toString(),
        strainRate: getField(record, 'strainRate')?.toString(),
        stressRatio: getField(record, 'stressRatio')?.toString(),
        testDirection: getField(record, 'testDirection'),
        notchType: getField(record, 'notchType'),

        // 微观组织
        microstructure: getField(record, 'microstructure'),
        grainSize: getField(record, 'grainSize')?.toString(),
        austeniteGrainSize: getField(record, 'austeniteGrainSize')?.toString(),
        ferriteContent: getField(record, 'ferriteContent')?.toString(),
        austeniteContent: getField(record, 'austeniteContent')?.toString(),
        martensiteContent: getField(record, 'martensiteContent')?.toString(),
        pearliteContent: getField(record, 'pearliteContent')?.toString(),
        bainiteContent: getField(record, 'bainiteContent')?.toString(),
        precipitatedPhase: getField(record, 'precipitatedPhase'),
        inclusionRating: getField(record, 'inclusionRating'),

        // 物理性能
        density: getField(record, 'density')?.toString(),
        thermalConductivity: getField(record, 'thermalConductivity')?.toString(),
        thermalExpansionCoeff: getField(record, 'thermalExpansionCoeff')?.toString(),
        specificHeat: getField(record, 'specificHeat')?.toString(),
        electricalResistivity: getField(record, 'electricalResistivity')?.toString(),
        meltingPoint: getField(record, 'meltingPoint')?.toString(),
        curieTemperature: getField(record, 'curieTemperature')?.toString(),
        magneticPermeability: getField(record, 'magneticPermeability')?.toString(),

        // 腐蚀性能
        corrosionRate: getField(record, 'corrosionRate')?.toString(),
        corrosionType: getField(record, 'corrosionType'),
        intergranularCorrosion: getField(record, 'intergranularCorrosion'),
        pittingCorrosionResistance: getField(record, 'pittingCorrosionResistance'),
        stressCorrosionCracking: getField(record, 'stressCorrosionCracking'),
        creviceCorrosion: getField(record, 'creviceCorrosion'),
        corrosionMedium: getField(record, 'corrosionMedium'),
        corrosionTemp: getField(record, 'corrosionTemp')?.toString(),
        
        // 备注
        chemRemark: getField(record, 'chemRemark'),
        mechRemark: getField(record, 'mechRemark'),
        processRemark: getField(record, 'processRemark'),
        microstructureRemark: getField(record, 'microstructureRemark'),
        otherRemark: getField(record, 'otherRemark'),
        
        // 扩展数据（存储未映射的字段）
        extraData: JSON.stringify(record),
        
        // 记录索引
        recordIndex,
      };
      
      await db.insert(materialRecords).values(materialRecord);
      insertedCount++;
    } catch (insertError) {
      failedCount++;
      const gradeName = getField(record, 'gradeName') || 'unknown';
      logger.error(`[提取] 材料记录插入失败, 牌号=${gradeName}, 索引=${recordIndex}`, (insertError as Error).message);
      // 继续处理下一条记录，不中断整个流程
    }
  }
  
  logger.info(`[提取] 材料记录创建完成: 成功=${insertedCount}, 失败=${failedCount}, 总计=${finalRecords.length}`);

  // 字段级溯源锚定（零 LLM 成本）；失败不影响提取结果
  try {
    await anchorTaskRecords(task.id);
  } catch (traceError) {
    logger.warn(`[提取] 字段级溯源锚定失败, taskId=${task.id}`, (traceError as Error).message);
  }

  await db.update(extractionTasks).set({ 
    status: 'done', 
    progressStage: 'completed',
    progressCurrent: finalRecords.length,
    progressTotal: finalRecords.length,
    updatedAt: new Date().toISOString() 
  }).where(eq(extractionTasks.id, task.id));
}
