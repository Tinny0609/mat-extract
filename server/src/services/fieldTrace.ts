// server/src/services/fieldTrace.ts
// 字段级溯源锚定：把提取出的每个字段值定位回原文的页/块/表格单元格
//
// 匹配分三档（逐档降级）：
//   table   —— 值落在表格块内，解析 HTML 得到行列位置（最精确）
//   labeled —— 值落在非表格块内，且该块含字段相关关键词（抗拉强度、固溶、晶粒度…）
//   exact   —— 值落在非表格块内，无关键词佐证
//   grade   —— 都没命中时，退化到牌号所在块（弱锚点）
// 全程零 LLM 调用。

import { db } from '../db';
import { ocrBlocks, materialRecords, fieldTraces } from '../db/schema';
import { eq } from 'drizzle-orm';
import { logger } from '../utils/logger';

export type TraceMethod = 'table' | 'labeled' | 'exact' | 'fragment' | 'grade' | 'none';

export interface OcrBlockLite {
  pageNum: number;
  blockId: number | null;
  label: string;
  content: string;
  bbox: number[] | null;
  pageWidth: number | null;
  pageHeight: number | null;
  orderIdx: number;
}

export interface FieldAnchor {
  field: string;
  value: string;
  pageNum: number | null;
  blockId: number | null;
  blockLabel: string | null;
  bbox: number[] | null;
  rowIndex: number | null;
  colIndex: number | null;
  method: TraceMethod;
  confidence: 'high' | 'medium' | 'low';
}

// 不参与锚定的字段：元数据、系统分类结果、质量计数（原文中不存在，锚定只会产生噪声）
const SKIP_FIELDS = new Set([
  'id', 'taskId', 'sourceFileId', 'sourceFileName', 'sourceTaskTitle', 'sourceModel',
  'batchIndex', 'recordIndex', 'createdAt', 'updatedAt', 'extraData', 'extraDataBlobId',
  'customFields',
  // 系统分类/统计结果，非原文内容
  'matCategoryTech', 'matCategoryIndustry', 'productCategory',
  'systemCode', 'systemName', 'systemCountry',
  'validationStatus', 'confidenceScore', 'validatedAt', 'validatedBy',
  'validationsCount', 'failedValidationsCount',
]);

// 字段 → 原文可能出现的表述（用于 labeled 档佐证，也用于表头定位）
export const FIELD_KEYWORDS: Record<string, string[]> = {
  gradeName: ['牌号', '钢号', '型号', 'grade'],
  stdNo: ['标准号', 'GB', 'ASTM', 'ISO', 'EN'],
  stdName: ['标准名称', '标准名'],
  baseElement: ['基体', '基体元素'],

  // 力学性能
  tensileStrength: ['抗拉强度', '抗拉', 'Rm', 'tensile'],
  yieldStrength: ['屈服强度', '屈服', 'Rp0.2', 'yield'],
  elongation: ['断后伸长率', '延伸率', '伸长率', 'elongation'],
  reductionArea: ['断面收缩率', '收缩率', 'reduction'],
  impactEnergy: ['冲击功', '冲击吸收能量', 'AKV', 'impact'],
  impactTemp: ['冲击温度', '试验温度'],
  hardnessHb: ['布氏硬度', 'HBW', 'HB'],
  hardnessHrc: ['洛氏硬度', 'HRC'],
  hardnessHv: ['维氏硬度', 'HV'],
  fatigueLimit: ['疲劳极限', '疲劳强度'],
  shearStrength: ['抗剪强度'],
  compressiveStrength: ['抗压强度'],
  elasticModulus: ['弹性模量', '杨氏模量'],
  poissonRatio: ['泊松比'],
  fractureToughnessKic: ['断裂韧性', 'KIC'],
  fractureToughnessJic: ['断裂韧性', 'JIC'],
  ctod: ['CTOD', '裂纹尖端张开位移'],
  creepStrength: ['蠕变强度'],
  creepRuptureStrength: ['持久强度'],
  bendDiameter: ['弯曲压头直径', '弯心直径'],
  bendAngle: ['弯曲角度'],

  // 工艺
  smeltingProcess: ['冶炼', '熔炼'],
  castingProcess: ['铸造', '连铸'],
  formingProcess: ['成形', '轧制', '锻造'],
  heatTreatment: ['热处理'],
  surfaceTreatment: ['表面处理'],
  solutionTemp: ['固溶', '固溶处理'],
  solutionTime: ['固溶'],
  quenchingTemp: ['淬火'],
  quenchingMedium: ['淬火介质', '冷却介质'],
  temperingTemp: ['回火'],
  temperingTime: ['回火'],
  agingTemp: ['时效'],
  agingTime: ['时效'],
  annealingTemp: ['退火'],
  annealingTime: ['退火'],
  normalizingTemp: ['正火'],
  normalizingTime: ['正火'],
  coolingRate: ['冷却速度', '冷速'],
  coldWorkingRate: ['冷加工率', '变形量'],
  warmWorkingTemp: ['温加工', '温变形'],

  // 组织
  microstructure: ['显微组织', '金相组织', '组织'],
  grainSize: ['晶粒度', '晶粒尺寸', 'grain'],
  austeniteGrainSize: ['奥氏体晶粒度'],
  ferriteContent: ['铁素体含量'],
  austeniteContent: ['奥氏体含量'],
  martensiteContent: ['马氏体含量'],
  precipitatedPhase: ['析出相', '第二相'],
  inclusionRating: ['夹杂物', '夹杂级别'],

  // 物理性能
  density: ['密度'],
  thermalConductivity: ['导热系数', '热导率'],
  thermalExpansionCoeff: ['热膨胀系数', '线膨胀系数'],
  specificHeat: ['比热'],
  electricalResistivity: ['电阻率'],
  meltingPoint: ['熔点'],
  curieTemperature: ['居里温度'],

  // 腐蚀性能
  corrosionRate: ['腐蚀速率', '腐蚀率'],
  corrosionType: ['腐蚀类型'],
  intergranularCorrosion: ['晶间腐蚀'],
  pittingCorrosionResistance: ['点蚀'],
  stressCorrosionCracking: ['应力腐蚀'],
  creviceCorrosion: ['缝隙腐蚀'],
  corrosionMedium: ['腐蚀介质'],
  corrosionTemp: ['腐蚀温度'],

  // 试验条件
  testType: ['试验类型', '检测项目', '试验项目'],
  testStandard: ['试验标准', '试验方法'],
  testTemperature: ['试验温度'],
  testEnvironment: ['试验环境', '环境介质'],
  samplingPosition: ['取样位置', '取样部位'],
  hydrogenPressure: ['氢压', '氢气压力'],
  strainRate: ['应变速率', '拉伸速率'],

  // 碳当量
  ceqValue: ['碳当量', 'CEV', 'Ceq'],
  pcmValue: ['焊接裂纹敏感性', 'Pcm'],
};

/** 去除 HTML 标签、实体与多余空白 */
function cleanCell(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 归一化比较用文本：去空白、统一连接符与大小写 */
function normalize(s: string): string {
  return s
    .replace(/\s+/g, '')
    .replace(/[~–—－]/g, '-')
    .replace(/：/g, ':')
    .toLowerCase();
}

/** 解析 HTML 表格为二维栅格，展开 rowspan / colspan */
export function parseHtmlTable(html: string): string[][] {
  const rowsRaw: { text: string; colspan: number; rowspan: number }[][] = [];
  const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let tr: RegExpExecArray | null;

  while ((tr = trRe.exec(html))) {
    const cells: { text: string; colspan: number; rowspan: number }[] = [];
    const tdRe = /<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/gi;
    let td: RegExpExecArray | null;
    while ((td = tdRe.exec(tr[1]))) {
      const attrs = td[1] || '';
      cells.push({
        text: cleanCell(td[2]),
        colspan: Number(/colspan\s*=\s*"?(\d+)/i.exec(attrs)?.[1] || 1),
        rowspan: Number(/rowspan\s*=\s*"?(\d+)/i.exec(attrs)?.[1] || 1),
      });
    }
    if (cells.length) rowsRaw.push(cells);
  }

  const grid: string[][] = [];
  const carried: { col: number; text: string; remaining: number }[] = [];

  for (const cells of rowsRaw) {
    const row: string[] = [];
    let col = 0;
    const consumeCarried = () => {
      let p = carried.find((c) => c.col === col && c.remaining > 0);
      while (p) {
        row[col] = p.text;
        p.remaining--;
        col++;
        p = carried.find((c) => c.col === col && c.remaining > 0);
      }
    };

    consumeCarried();
    for (const cell of cells) {
      consumeCarried();
      for (let k = 0; k < cell.colspan; k++) {
        row[col] = cell.text;
        if (cell.rowspan > 1) carried.push({ col, text: cell.text, remaining: cell.rowspan - 1 });
        col++;
      }
    }
    consumeCarried();
    grid.push(row);
  }

  return grid;
}

/**
 * 值本身是否为「数字型」（可带比较符/单位/范围）。
 * 只有数字型值才允许走数值回退匹配，否则长文本会拿首个数字去误命中单元格
 * （如 "Slit die: 10 mm ..." 的首个数字 10 会撞上表头 "g/10 min"）。
 */
function numericToken(value: string): string | null {
  const v = value.trim();
  const pattern = /^[<>≤≥~≈±]?\s*-?\d+(?:\.\d+)?\s*(?:[-~–—]\s*-?\d+(?:\.\d+)?)?\s*[a-zA-Z%°℃μµ/·\u4e00-\u9fa5]{0,8}$/;
  if (!pattern.test(v)) return null;
  return v.match(/-?\d+(?:\.\d+)?/)?.[0] ?? null;
}

/** 单元格文本与字段值的匹配（逐档放宽） */
export function matchCell(cellText: string, value: string): 'exact' | 'contain' | 'none' {
  const c = normalize(cellText);
  const v = normalize(value);
  if (!c || !v) return 'none';
  if (c === v) return 'exact';
  if (c.includes(v)) return 'contain';

  // 数值比较：值可能带单位（1050MPa / 0.15-0.25%）
  const vNum = numericToken(value);
  if (vNum) {
    const cNum = c.match(/-?\d+(\.\d+)?/)?.[0];
    if (cNum && cNum === vNum) return 'exact';
    if (new RegExp(`(^|[^\\d.])${vNum.replace('.', '\\.')}([^\\d]|$)`).test(c)) return 'contain';
  }
  return 'none';
}

/** 值是否命中该块（用于非表格块） */
function hitBlock(content: string, value: string): boolean {
  const c = normalize(content);
  const v = normalize(value);
  if (!v) return false;
  if (c.includes(v)) return true;
  const vNum = numericToken(value);
  if (vNum && vNum.length >= 3) {
    return new RegExp(`(^|[^\\d.])${vNum.replace('.', '\\.')}([^\\d]|$)`).test(c);
  }
  return false;
}

/**
 * 牌号变体：原文表格常省略标准体系前缀（提取值是 AISI 303，表里只写 303），
 * 因此除完整牌号外，还要用去前缀/去括号的变体去匹配。
 */
export function gradeVariants(grade: string): string[] {
  const g = grade.trim();
  if (!g) return [];
  const out = new Set<string>([g]);
  const stripped = g
    .replace(/^(AISI|ASTM|SAE|UNS|GB\/?T?|JIS|SUS|EN|DIN|BS|ISO|ASME|SA)\s*[-_ ]?\s*/i, '')
    .trim();
  if (stripped && stripped !== g) out.add(stripped);
  const noParen = g.replace(/[（(].*?[)）]/g, '').trim();
  if (noParen && noParen !== g) out.add(noParen);
  return [...out];
}

/** 值的分句片段：模型常把多句合并成一个字段值，整串匹配不到时用片段回原文定位 */
function valueFragments(value: string): string[] {
  return value
    .split(/[;,，；。\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8)
    .sort((a, b) => b.length - a.length);
}

/** 在栅格中查找值，可限定行范围；exact 优先于 contain */
function findInGrid(
  grid: string[][],
  value: string,
  rows?: number[],
  isGradeCell?: (cell: string) => boolean
): { row: number; col: number; grade: 'exact' | 'contain' } | null {
  const rowIdx = rows ?? grid.map((_, i) => i);
  let contain: { row: number; col: number; grade: 'contain' } | null = null;

  for (const r of rowIdx) {
    const row = grid[r];
    if (!row) continue;
    for (let c = 0; c < row.length; c++) {
      // 首列若是牌号本身则不参与匹配（否则牌号格会与元素值互相误命中）
      if (c === 0 && isGradeCell && isGradeCell(row[c])) continue;
      const m = matchCell(row[c], value);
      if (m === 'exact') return { row: r, col: c, grade: 'exact' };
      if (m === 'contain' && !contain) contain = { row: r, col: c, grade: 'contain' };
    }
  }
  return contain;
}

/** 单条记录的字段锚定 */
export function anchorRecord(
  values: Record<string, any>,
  blocks: OcrBlockLite[],
  gradeName: string
): FieldAnchor[] {
  const anchors: FieldAnchor[] = [];

  const parsedTables = blocks
    .filter((b) => b.label === 'table' && b.content.includes('<table'))
    .map((b) => ({ block: b, grid: parseHtmlTable(b.content) }));
  const textBlocks = blocks.filter((b) => b.label !== 'table' && b.content.trim());

  // 牌号变体与牌号单元格判定（原文表格常省略 AISI/GB 等前缀）
  const variants = gradeVariants(gradeName);
  const isGradeCell = (cell: string): boolean =>
    !!cell && variants.some((v) => matchCell(cell, v) !== 'none');

  // 牌号所在行（组分表里同行的其他单元格就是该牌号的成分/性能）
  const gradeRows: { t: number; r: number }[] = [];
  if (variants.length) {
    parsedTables.forEach((t, ti) => {
      t.grid.forEach((row, r) => {
        if (row.some((c) => isGradeCell(c))) gradeRows.push({ t: ti, r });
      });
    });
  }

  // 牌号所在块（弱锚点兜底）
  let gradeBlock: OcrBlockLite | null = null;
  if (variants.length) {
    gradeBlock =
      textBlocks.find((b) => variants.some((v) => hitBlock(b.content, v))) ||
      (gradeRows[0] ? parsedTables[gradeRows[0].t].block : null);
  }

  for (const [field, raw] of Object.entries(values)) {
    if (SKIP_FIELDS.has(field)) continue;
    const value = raw === null || raw === undefined ? '' : String(raw).trim();
    if (!value) continue;
    // 单字符值与超长备注不做锚定：前者命中噪声大，后者无法唯一定位
    if (value.length < 2 || value.length > 200) continue;

    const keywords = FIELD_KEYWORDS[field] || [];
    // 值形态路由：长文本/含中文/含空格 → 优先正文块；短值/数值 → 优先表格
    const textual = /[\u4e00-\u9fa5]/.test(value) || value.length > 30 || /\s/.test(value);

    const mkTable = (
      t: number,
      hit: { row: number; col: number; grade: 'exact' | 'contain' },
      confidence: 'high' | 'medium' | 'low'
    ): FieldAnchor => ({
      field,
      value,
      pageNum: parsedTables[t].block.pageNum,
      blockId: parsedTables[t].block.blockId,
      blockLabel: parsedTables[t].block.label,
      bbox: parsedTables[t].block.bbox,
      rowIndex: hit.row,
      colIndex: hit.col,
      method: 'table',
      confidence,
    });

    const fromTextBlocks = (): FieldAnchor | null => {
      const hits = textBlocks.filter((b) => hitBlock(b.content, value));
      if (!hits.length) return null;
      const labeled = keywords.length
        ? hits.find((b) => keywords.some((k) => b.content.includes(k)))
        : undefined;
      const target = labeled || hits[0];
      return {
        field,
        value,
        pageNum: target.pageNum,
        blockId: target.blockId,
        blockLabel: target.label,
        bbox: target.bbox,
        rowIndex: null,
        colIndex: null,
        method: labeled ? 'labeled' : 'exact',
        confidence: labeled ? 'high' : 'medium',
      };
    };

    let anchor: FieldAnchor | null = null;

    // 牌号字段：直接锚到牌号所在单元格（原文可能是去前缀写法）
    if (field === 'gradeName' && gradeRows.length) {
      const h = gradeRows[0];
      const row = parsedTables[h.t].grid[h.r] || [];
      const col = row.findIndex((c) => isGradeCell(c));
      if (col >= 0) anchor = mkTable(h.t, { row: h.r, col, grade: 'exact' }, 'high');
    }

    if (!anchor && !textual) {
      // 档 1：牌号所在行（同表同行，最精确）
      for (const h of gradeRows) {
        const hit = findInGrid(parsedTables[h.t].grid, value, [h.r], isGradeCell);
        if (hit) {
          anchor = mkTable(h.t, hit, 'high');
          break;
        }
      }
    }

    // 档 2：正文块（长文本优先；短值在此前未命中表格时也走这条）
    if (!anchor) anchor = fromTextBlocks();

    // 档 3：分句片段回原文（整串匹配不到时，用最长片段定位）
    if (!anchor && value.length > 20) {
      for (const frag of valueFragments(value)) {
        const target = textBlocks.find((b) => hitBlock(b.content, frag));
        if (target) {
          anchor = {
            field,
            value,
            pageNum: target.pageNum,
            blockId: target.blockId,
            blockLabel: target.label,
            bbox: target.bbox,
            rowIndex: null,
            colIndex: null,
            method: 'fragment',
            confidence: 'medium',
          };
          break;
        }
      }
    }

    // 档 4：整表检索
    if (!anchor) {
      for (let t = 0; t < parsedTables.length; t++) {
        const hit = findInGrid(parsedTables[t].grid, value);
        if (hit) {
          anchor = mkTable(t, hit, 'medium');
          break;
        }
      }
    }

    // 档 5：退化到牌号所在块
    if (!anchor && gradeBlock) {
      anchor = {
        field,
        value,
        pageNum: gradeBlock.pageNum,
        blockId: gradeBlock.blockId,
        blockLabel: gradeBlock.label,
        bbox: gradeBlock.bbox,
        rowIndex: null,
        colIndex: null,
        method: 'grade',
        confidence: 'low',
      };
    }

    if (anchor) anchors.push(anchor);
  }

  return anchors;
}

/** 幂等保存某条记录的锚点 */
export async function saveFieldTraces(params: {
  recordId: string;
  taskId: string;
  fileId?: string | null;
  anchors: FieldAnchor[];
}): Promise<number> {
  const { recordId, taskId, fileId, anchors } = params;
  await db.delete(fieldTraces).where(eq(fieldTraces.recordId, recordId));
  if (!anchors.length) return 0;

  const rows = anchors.map((a) => ({
    recordId,
    taskId,
    fileId: fileId ?? null,
    field: a.field,
    value: a.value,
    pageNum: a.pageNum,
    blockId: a.blockId,
    blockLabel: a.blockLabel,
    bboxJson: a.bbox ? JSON.stringify(a.bbox) : null,
    rowIndex: a.rowIndex,
    colIndex: a.colIndex,
    method: a.method,
    confidence: a.confidence,
  }));

  const CHUNK = 60;
  for (let i = 0; i < rows.length; i += CHUNK) {
    await db.insert(fieldTraces).values(rows.slice(i, i + CHUNK));
  }
  return rows.length;
}

/** 把某条记录的可锚定字段摊平为 {field: value}（含 customFields） */
function collectValues(record: Record<string, any>): Record<string, any> {
  const values: Record<string, any> = {};
  for (const [k, v] of Object.entries(record)) {
    if (SKIP_FIELDS.has(k)) continue;
    if (v === null || v === undefined || v === '') continue;
    values[k] = v;
  }

  // customFields（复杂/未映射信息）逐键展开
  const cf = record.customFields;
  if (cf && typeof cf === 'object' && !Array.isArray(cf)) {
    for (const [k, v] of Object.entries(cf)) {
      if (SKIP_FIELDS.has(k)) continue;
      if (v === null || v === undefined || v === '') continue;
      if (typeof v === 'object') continue; // 嵌套结构不锚定
      values[k] = v;
    }
  }
  return values;
}

/**
 * 任务级锚定：对某任务的全部材料记录生成字段级锚点。
 * 块级数据缺失（如惰性回填前）时直接返回，不报错。
 */
export async function anchorTaskRecords(taskId: string): Promise<{
  records: number;
  anchors: number;
  hasBlocks: boolean;
  byMethod: Record<string, number>;
}> {
  const byMethod: Record<string, number> = {};

  const blockRows = await db.select().from(ocrBlocks).where(eq(ocrBlocks.taskId, taskId));
  if (!blockRows.length) {
    logger.warn(`[fieldTrace] 无块级数据，跳过锚定, taskId=${taskId}`);
    return { records: 0, anchors: 0, hasBlocks: false, byMethod };
  }

  const blocks: OcrBlockLite[] = blockRows.map((b) => ({
    pageNum: b.pageNum,
    blockId: b.blockId,
    label: b.blockLabel || '',
    content: b.content || '',
    bbox: b.bboxJson ? (JSON.parse(b.bboxJson) as number[]) : null,
    pageWidth: b.pageWidth,
    pageHeight: b.pageHeight,
    orderIdx: b.orderIdx,
  }));

  const records = await db.select().from(materialRecords).where(eq(materialRecords.taskId, taskId));
  let totalAnchors = 0;

  for (const record of records as Record<string, any>[]) {
    const values = collectValues(record);
    const anchors = anchorRecord(values, blocks, String(record.gradeName || ''));
    anchors.forEach((a) => (byMethod[a.method] = (byMethod[a.method] || 0) + 1));
    totalAnchors += await saveFieldTraces({
      recordId: record.id,
      taskId,
      fileId: record.sourceFileId || null,
      anchors,
    });
  }

  logger.info(
    `[fieldTrace] 锚定完成 taskId=${taskId}, 记录=${records.length}, 锚点=${totalAnchors}, 分布=${JSON.stringify(byMethod)}`
  );
  return { records: records.length, anchors: totalAnchors, hasBlocks: true, byMethod };
}