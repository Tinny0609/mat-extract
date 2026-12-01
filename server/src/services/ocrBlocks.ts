// server/src/services/ocrBlocks.ts
// PaddleOCR 块级结构解析与落库（字段级溯源的数据基础）
//
// PaddleOCR-VL 的 JSONL 响应中，每页含 prunedResult.parsing_res_list[]，
// 每个块提供 block_label / block_content / block_bbox / block_id / group_id，
// 其中表格块的 block_content 为 HTML <table>（保留 rowspan/colspan）。
// 现有 OCR 链路只保留了 markdown.text，本模块负责把块级数据完整落库。

import { db } from '../db';
import { ocrBlocks, ocrPages } from '../db/schema';
import { eq } from 'drizzle-orm';
import { logger } from '../utils/logger';
import * as fs from 'fs';
import * as path from 'path';
import axios from 'axios';

// 页图落盘目录（相对 server/data），DB 中存相对路径，便于整体迁移
const PAGE_IMAGE_DIR = path.join(__dirname, '../../data/page-images');

export interface OcrBlockItem {
  blockId: number | null;
  groupId: number | null;
  label: string;
  content: string;
  bbox: number[] | null; // [x1, y1, x2, y2]，页图像素坐标
  orderIdx: number;
}

export interface OcrPageBlocks {
  pageNum: number;
  width: number;
  height: number;
  /** PaddleOCR 返回的整页图像地址（用于落盘为溯源证据图） */
  imageUrl?: string;
  blocks: OcrBlockItem[];
}

/**
 * 解析 PaddleOCR JSONL/对象，聚合「全部行 × 全部页」的块级结构。
 * 行与页为多对多关系（一文可能多行、每行含多页），页号按出现顺序连续编号。
 */
export function parsePaddleBlocks(raw: string | any): OcrPageBlocks[] {
  const items: any[] = [];
  if (typeof raw === 'string') {
    for (const line of raw.trim().split('\n')) {
      if (!line.trim()) continue;
      try {
        items.push(JSON.parse(line));
      } catch {
        // 忽略非 JSON 行
      }
    }
  } else if (Array.isArray(raw)) {
    items.push(...raw);
  } else if (raw && typeof raw === 'object') {
    items.push(raw);
  }

  const pages: OcrPageBlocks[] = [];
  for (const item of items) {
    const layouts = item?.result?.layoutParsingResults || [];
    if (!Array.isArray(layouts)) continue;

    for (const layout of layouts) {
      const pruned = layout?.prunedResult || {};
      const list = pruned.parsing_res_list;
      if (!Array.isArray(list) || list.length === 0) continue;

      pages.push({
        pageNum: pages.length + 1,
        // 页图像素尺寸取自 prunedResult（layout.width 恒为空）
        width: Number(pruned.width) || 0,
        height: Number(pruned.height) || 0,
        imageUrl: typeof layout?.inputImage === 'string' ? layout.inputImage : undefined,
        blocks: list.map((b: any, i: number) => ({
          blockId: typeof b?.block_id === 'number' ? b.block_id : null,
          groupId: typeof b?.group_id === 'number' ? b.group_id : null,
          label: String(b?.block_label ?? ''),
          content: String(b?.block_content ?? ''),
          bbox: Array.isArray(b?.block_bbox) ? b.block_bbox.map((n: any) => Number(n)) : null,
          orderIdx: i,
        })),
      });
    }
  }

  return pages;
}

/**
 * 幂等写入块级数据：先删旧数据再插入，避免重复采集产生脏数据。
 * 去重键优先用 fileId（块级数据本质是文件级的，同文件重跑不应重复存）；
 * 无 fileId 时退回 taskId。返回写入的块数。
 */
export async function saveOcrBlocks(params: {
  taskId: string;
  fileId?: string | null;
  pages: OcrPageBlocks[];
}): Promise<number> {
  const { taskId, fileId, pages } = params;
  if (!pages.length) return 0;

  await db
    .delete(ocrBlocks)
    .where(fileId ? eq(ocrBlocks.fileId, fileId) : eq(ocrBlocks.taskId, taskId));

  const rows = pages.flatMap((p) =>
    p.blocks.map((b) => ({
      taskId,
      fileId: fileId ?? null,
      pageNum: p.pageNum,
      blockId: b.blockId,
      groupId: b.groupId,
      blockLabel: b.label || null,
      content: b.content || null,
      bboxJson: b.bbox ? JSON.stringify(b.bbox) : null,
      pageWidth: p.width || null,
      pageHeight: p.height || null,
      orderIdx: b.orderIdx,
    }))
  );

  // SQLite 单语句变量上限 999，13 列 × 60 行 = 780，留有余量
  const CHUNK = 60;
  for (let i = 0; i < rows.length; i += CHUNK) {
    await db.insert(ocrBlocks).values(rows.slice(i, i + CHUNK));
  }

  logger.info(`[ocrBlocks] 已落库 ${rows.length} 块 / ${pages.length} 页, taskId=${taskId}`);
  return rows.length;
}

/** 是否已采集块级数据（惰性回填判定用） */
export async function hasOcrBlocks(params: { taskId?: string; fileId?: string }): Promise<boolean> {
  const { taskId, fileId } = params;
  if (!taskId && !fileId) return false;

  const where = taskId
    ? eq(ocrBlocks.taskId, taskId)
    : eq(ocrBlocks.fileId, fileId as string);

  const rows = await db.select({ id: ocrBlocks.id }).from(ocrBlocks).where(where).limit(1);
  return rows.length > 0;
}

/** 按 URL/Content-Type 推断图片扩展名 */
function imageExt(url: string, contentType?: string): string {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('jpeg') || ct.includes('jpg')) return '.jpg';
  if (ct.includes('webp')) return '.webp';
  if (ct.includes('png')) return '.png';
  const m = url.match(/\.(png|jpe?g|webp)(?:\?|$)/i);
  return m ? `.${m[1].toLowerCase().replace('jpeg', 'jpg')}` : '.png';
}

/**
 * 页图落盘并写入 ocr_pages（溯源证据图）。
 * 幂等：同 fileId（无则 taskId）先删后插；已存在的图片文件不重复下载。
 */
export async function saveOcrPages(params: {
  taskId: string;
  fileId?: string | null;
  pages: OcrPageBlocks[];
}): Promise<{ pages: number; downloaded: number; failed: number }> {
  const { taskId, fileId, pages } = params;
  if (!pages.length) return { pages: 0, downloaded: 0, failed: 0 };

  const key = fileId || taskId;
  const dir = path.join(PAGE_IMAGE_DIR, key);
  fs.mkdirSync(dir, { recursive: true });

  await db.delete(ocrPages).where(fileId ? eq(ocrPages.fileId, fileId) : eq(ocrPages.taskId, taskId));

  let downloaded = 0;
  let failed = 0;
  const rows: (typeof ocrPages.$inferInsert)[] = [];

  for (const p of pages) {
    let relPath: string | null = null;

    if (p.imageUrl) {
      try {
        // 已落盘则复用（避免同文件重跑时重复下载）
        const existing = fs.existsSync(dir)
          ? fs.readdirSync(dir).find((f) => f.startsWith(`p${p.pageNum}.`))
          : undefined;
        if (existing) {
          relPath = path.posix.join('page-images', key, existing);
        } else {
          const res = await axios.get(p.imageUrl, { responseType: 'arraybuffer', timeout: 60000 });
          const ext = imageExt(p.imageUrl, res.headers?.['content-type'] as string);
          const fileName = `p${p.pageNum}${ext}`;
          fs.writeFileSync(path.join(dir, fileName), Buffer.from(res.data));
          relPath = path.posix.join('page-images', key, fileName);
          downloaded++;
        }
      } catch (err) {
        failed++;
        logger.warn(`[ocrPages] 页图下载失败 p${p.pageNum} key=${key}`, (err as Error).message);
      }
    }

    rows.push({
      taskId,
      fileId: fileId ?? null,
      pageNum: p.pageNum,
      width: p.width || null,
      height: p.height || null,
      imageUrl: p.imageUrl ?? null,
      imagePath: relPath,
    });
  }

  const CHUNK = 60;
  for (let i = 0; i < rows.length; i += CHUNK) {
    await db.insert(ocrPages).values(rows.slice(i, i + CHUNK));
  }

  logger.info(`[ocrPages] 落库 ${rows.length} 页（新下载 ${downloaded}，失败 ${failed}）, key=${key}`);
  return { pages: rows.length, downloaded, failed };
}

/** 把 DB 中的相对路径还原为绝对路径 */
export function resolvePageImagePath(imagePath: string): string {
  return path.join(__dirname, '../../data', imagePath);
}