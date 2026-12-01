import { logger } from './logger';

export interface BatchConfig {
  maxBatchSize: number;
  overlapSize: number;
  splitByParagraph: boolean;
}

export function splitText(text: string, config: BatchConfig): string[] {
  // 统一换行符，兼容 Windows \r\n
  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  
  // 参数校验：防止 overlapSize >= maxBatchSize 导致游标不前进
  if (config.overlapSize >= config.maxBatchSize) {
    logger.warn(`[splitText] overlapSize(${config.overlapSize}) >= maxBatchSize(${config.maxBatchSize}), 修正为 maxBatchSize/4`);
    config.overlapSize = Math.floor(config.maxBatchSize / 4);
  }
  
  if (text.length <= config.maxBatchSize) return [text];

  const batches: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + config.maxBatchSize, text.length);

    if (config.splitByParagraph && end < text.length) {
      const lastNewline = text.lastIndexOf('\n', end);
      if (lastNewline > start) {
        end = lastNewline + 1;
      }
    }

    // 表格感知切割：在行边界切割，并记录表头用于后续批次
    if (end < text.length) {
      const remaining = text.substring(end);
      const nextLineEnd = remaining.indexOf('\n');
      const lineAfterCut = nextLineEnd >= 0 ? remaining.substring(0, nextLineEnd).trim() : remaining.trim();
      
      if (lineAfterCut.startsWith('|')) {
        // 切割点落在表格内 → 找行边界切割
        
        // a) 先找当前批次中最近遇到的表格表头
        const batchContent = text.substring(start, end);
        const batchLines = batchContent.split('\n');
        for (let i = 0; i < batchLines.length; i++) {
          const line = batchLines[i].trim();
          if (line.startsWith('|') && line.includes('|')) {
            if (i + 1 < batchLines.length && batchLines[i + 1].trim().includes('---')) {
              // 找到了表头，不用特殊处理
              break;
            }
          }
        }
        
        // b) 从 end 向前找最后一个完整表格行的末尾
        let rowCutEnd = -1;
        for (let pos = end; pos > start; pos--) {
          const prevNl = text.lastIndexOf('\n', pos - 1);
          if (prevNl <= start) break;
          const line = text.substring(prevNl + 1, pos).trim();
          if (line.startsWith('|') && line.endsWith('|')) {
            rowCutEnd = pos;
            break;
          }
          if (!line.startsWith('|') || line === '') break;
        }
        
        if (rowCutEnd > start) {
          end = rowCutEnd;
        }
        // 如果找不到行边界，保持原 end（降级为段落切割）
      }
    }

    batches.push(text.slice(start, end));
    
    const nextStart = end - config.overlapSize;
    if (nextStart <= start) {
      start = Math.min(start + config.maxBatchSize, text.length);
    } else {
      start = nextStart;
    }
  }

  // 后处理：为从表格中间切割产生的批次补上表头
  // 检测每个批次是否以表格数据行开头但缺少表头
  for (let i = 1; i < batches.length; i++) {
    const lines = batches[i].split('\n');
    const firstNonEmpty = lines.findIndex(l => l.trim().length > 0);
    if (firstNonEmpty >= 0 && lines[firstNonEmpty].trim().startsWith('|')) {
      // 检查下一行是否是分隔行（---）
      if (firstNonEmpty + 1 < lines.length && lines[firstNonEmpty + 1].includes('---')) {
        // 有表头，不需要补
        continue;
      }
      // 没有表头，从前一个批次中找表头
      const prevBatch = batches[i - 1];
      const prevLines = prevBatch.split('\n');
      let header = '';
      for (let j = 0; j < prevLines.length; j++) {
        if (prevLines[j].trim().startsWith('|') && prevLines[j].includes('|')) {
          if (j + 1 < prevLines.length && prevLines[j + 1].includes('---')) {
            header = prevLines[j] + '\n' + prevLines[j + 1] + '\n';
            break;
          }
        }
      }
      if (header) {
        batches[i] = header + batches[i];
      }
    }
  }

  return batches;
}

/**
 * 获取记录的唯一标识 key，兼容 camelCase、snake_case 和中文字段名
 * @param mergeStrategy 合并策略：by_grade（按牌号合并）或 by_condition（按试验条件区分）
 */
function getRecordKey(record: any, index: number, mergeStrategy: 'by_grade' | 'by_condition' = 'by_grade'): string {
  if (!record || typeof record !== 'object') return `unknown_${index}`;
  
  // 按条件区分模式：优先使用 testGroupId（统一命名的试验组别ID），
  // 如果没有则降级到「牌号+取样位置+试验类型+环境条件+氢气压力+试验温度」组合键
  if (mergeStrategy === 'by_condition') {
    // 1. 优先使用 testGroupId（模型输出的统一标识）
    const testGroupIdCandidates = [
      'testGroupId', 'test_group_id', '试验组别ID', '试验组ID', 'groupID', 'group_id',
    ];
    for (const key of testGroupIdCandidates) {
      const val = record[key];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return `tgid:${String(val).trim().toLowerCase()}`;
      }
    }
    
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
    if (parts.length > 0) {
      return parts.join('|');
    }
    // 如果条件字段都为空，降级为按牌号
  }
  
  // 按牌号合并模式（或降级模式）：使用牌号作为键
  const gradeFieldCandidates = [
    'gradeName', 'grade_name', 'grade', '牌号', '牌号名称',
    'materialName', 'material_name', '材料牌号', 'steelGrade',
    'steel_grade', 'name', '名称',
  ];
  
  for (const field of gradeFieldCandidates) {
    const value = record[field];
    if (value !== null && value !== undefined && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  
  return `unknown_${index}`;
}

/**
 * 规范化对象的 key，将 snake_case 和中文字段名统一转为 camelCase，并保留原始值
 */
function normalizeRecord(record: any): any {
  if (!record || typeof record !== 'object') return record;
  
  const normalized: any = { ...record };
  
  // 常见字段映射表（snake_case / 中文 -> camelCase）
  const fieldMapping: Record<string, string> = {
    // 牌号相关
    grade_name: 'gradeName',
    '牌号': 'gradeName',
    '牌号名称': 'gradeName',
    material_name: 'materialName',
    '材料牌号': 'materialName',
    steel_grade: 'steelGrade',
    // 成分相关
    element_name: 'elementName',
    '元素': 'elementName',
    '元素名称': 'elementName',
    min_content: 'minContent',
    '下限': 'minContent',
    '最低含量': 'minContent',
    max_content: 'maxContent',
    '上限': 'maxContent',
    '最高含量': 'maxContent',
    // 性能相关
    tensile_strength: 'tensileStrength',
    '抗拉强度': 'tensileStrength',
    yield_strength: 'yieldStrength',
    '屈服强度': 'yieldStrength',
    elongation: 'elongation',
    '断后伸长率': 'elongation',
    reduction_area: 'reductionArea',
    '断面收缩率': 'reductionArea',
    hardness: 'hardness',
    '硬度': 'hardness',
    impact_energy: 'impactEnergy',
    '冲击功': 'impactEnergy',
    // 标准相关
    standard_no: 'standardNo',
    '标准号': 'standardNo',
    standard_name: 'standardName',
    '标准名称': 'standardName',
    // 其他
    created_at: 'createdAt',
    updated_at: 'updatedAt',
    '备注': 'remark',
    remark: 'remark',
  };
  
  for (const [key, value] of Object.entries(record)) {
    const mappedKey = fieldMapping[key];
    if (mappedKey && !(mappedKey in normalized)) {
      normalized[mappedKey] = value;
    }
  }
  
  return normalized;
}

export function mergeBatchResults(batchResults: any[], mergeStrategy: 'by_grade' | 'by_condition' = 'by_grade'): any[] {
  const allRecords: any[] = [];

  // 第一步：收集所有记录
  for (const result of batchResults) {
    if (Array.isArray(result)) {
      allRecords.push(...result);
    } else if (result !== null && result !== undefined && typeof result === 'object') {
      // 检查是否是嵌套结构（如 { data: [...] } 或 { records: [...] }）
      const nestedArray =
        result.data ||
        result.records ||
        result.results ||
        result.items ||
        result.list;
      if (Array.isArray(nestedArray)) {
        allRecords.push(...nestedArray);
      } else {
        allRecords.push(result);
      }
    }
  }

  // 第二步：规范化并合并相同 key 的记录
  const seen = new Map<string, any>();
  let unknownCounter = 0;
  
  for (const rawRecord of allRecords) {
    if (!rawRecord || typeof rawRecord !== 'object') continue;
    
    const record = normalizeRecord(rawRecord);
    const key = getRecordKey(record, unknownCounter++, mergeStrategy);
    
    if (seen.has(key)) {
      const existing = seen.get(key);
      // 合并：保留已有非空值，新值只补填空字段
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
      seen.set(key, { ...record });
    }
  }

  return Array.from(seen.values());
}