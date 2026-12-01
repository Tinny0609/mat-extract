/**
 * 记录清理：剔除「模型包字段」与「无有效数据」记录
 *
 * 背景：模型在遇到无有效数据的文档时，会返回拒绝对象（如
 *   { "code": 400, "msg": "全文为参考文献列表，无符合要求的实验数据…" }）
 * 系统此前把它当作正常记录落库，导致：
 *   - final_json 中出现 code/msg/error/content/role 等模型响应包字段；
 *   - 产生仅含模型包字段的"空记录"，污染展示、导出与统计。
 *
 * 本模块提供纯函数，供提取落库前拦截与存量清理脚本共用。
 */

/** 模型响应包 / 接口响应包字段（非领域字段，一律剔除） */
export const LLM_ENVELOPE_KEYS: ReadonlySet<string> = new Set([
  // 模型拒绝、错误与接口信封
  'code',
  'msg',
  'message',
  'error',
  'errMsg',
  'errorCode',
  'errorMsg',
  '/error',
  'result',
  'data',
  'status',
  'statusCode',
  'response',
  'isOk',
  'success',
  // 模型响应体
  'role',
  'content',
  '@type',
  'finishReason',
  'index',
  'isOver',
  'isEnd',
  'thinking',
  'thought',
  'answer',
  'seq',
  'isTruncated',
  'parameters',
  // 标准目录接口包字段
  'codeName',
  'codeType',
  'codeLevel',
  'parentCode',
  'children',
  'sort',
  'createUser',
  'updateUser',
  'createTime',
  'updateTime',
  // 其他
  '_Comment',
  '$schema',
  'type',
  'fields',
  'unit',
]);

/** 溯源元数据字段前缀（不计入「实质字段」） */
const METADATA_KEYS = new Set([
  'sourceTaskId',
  'sourceFileName',
  'sourceFileId',
  'sourceTaskTitle',
  'sourceStdType',
]);

/**
 * 判断是否为「无有效数据」记录：
 * 剔除模型包字段与溯源元数据后，若不含任何实质字段，则认定为无有效数据。
 */
export function isNoDataRecord(record: Record<string, any>): boolean {
  const substantive = Object.keys(record).filter(
    (k) =>
      !LLM_ENVELOPE_KEYS.has(k) &&
      !METADATA_KEYS.has(k) &&
      !k.startsWith('_') &&
      k !== 'fileName'
  );
  return substantive.length === 0;
}

export interface SanitizeResult {
  /** 清理后的记录 */
  records: Record<string, any>[];
  /** 被剔除的「无有效数据」记录数 */
  droppedNoData: number;
  /** 被剔除的模型包字段计数（字段名 → 出现记录数） */
  strippedKeys: Record<string, number>;
}

/**
 * 清理记录集合：
 *   1. 剔除每条记录中的模型包字段；
 *   2. 剔除清理后不含任何实质字段的记录（模型拒绝/无数据）。
 */
export function sanitizeRecords(records: unknown): SanitizeResult {
  const list = Array.isArray(records) ? records : records ? [records] : [];
  const out: Record<string, any>[] = [];
  const strippedKeys: Record<string, number> = {};
  let droppedNoData = 0;

  for (const rec of list) {
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
    const source = rec as Record<string, any>;
    if (isNoDataRecord(source)) {
      droppedNoData++;
      continue;
    }
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(source)) {
      if (LLM_ENVELOPE_KEYS.has(k)) {
        strippedKeys[k] = (strippedKeys[k] || 0) + 1;
        continue;
      }
      clean[k] = v;
    }
    out.push(clean);
  }

  return { records: out, droppedNoData, strippedKeys };
}