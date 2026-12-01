/**
 * 字段级溯源路由
 *
 * GET /api/tasks/:id/traces                      任务下各记录的字段锚点
 * GET /api/tasks/:id/trace-context               单个锚点的原文上下文（表格行列/正文片段）
 * GET /api/tasks/:id/page-image/:pageNum         页图（本地落盘的溯源证据图）
 */

import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { fieldTraces, materialRecords, ocrBlocks, ocrPages } from '../db/schema';
import { and, eq } from 'drizzle-orm';
import { successResponse, errorResponse } from '../utils/apiResponse';
import { parseHtmlTable, FIELD_KEYWORDS } from '../services/fieldTrace';
import { resolvePageImagePath } from '../services/ocrBlocks';
import * as fs from 'fs';

/**
 * 定位「锚点所在列」的表头单元格：从数据行向上找第一个像字段名/元素符号的单元格。
 * 多层表头时（组表头 + 元素表头）取最贴近数据行的那一层，并把组表头一并返回。
 */
function findHeader(
  grid: string[][],
  rowIndex: number,
  colIndex: number,
  field: string
): { row: number; label: string | null; groupLabel: string | null } {
  const keywords = FIELD_KEYWORDS[field] || [];
  const looksLikeName = (cell: string) =>
    !!cell &&
    !/^[\d.\-~]+$/.test(cell) &&
    !cell.includes('wt-%') &&
    (keywords.some((k) => cell.includes(k)) || /^[A-Za-z][A-Za-z0-9%°℃/·]*$/.test(cell) || /[\u4e00-\u9fa5]/.test(cell));

  for (let r = rowIndex - 1; r >= 0; r--) {
    const cell = (grid[r] || [])[colIndex]?.trim() || '';
    if (!looksLikeName(cell)) continue;
    const groupAbove = r > 0 ? (grid[r - 1] || [])[colIndex]?.trim() || '' : '';
    const groupLabel = groupAbove && groupAbove !== cell && !/^[\d.\-~]+$/.test(groupAbove) ? groupAbove : null;
    return { row: r, label: cell, groupLabel };
  }
  return { row: -1, label: null, groupLabel: null };
}

export async function traceRoutes(fastify: FastifyInstance) {
  // 任务下的字段锚点（可按 recordId 过滤单条记录）
  fastify.get('/api/tasks/:id/traces', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { recordId } = request.query as { recordId?: string };

    const where = recordId
      ? and(eq(fieldTraces.taskId, id), eq(fieldTraces.recordId, recordId))
      : eq(fieldTraces.taskId, id);

    const anchors = await db.select().from(fieldTraces).where(where);
    const records = await db
      .select({ id: materialRecords.id, gradeName: materialRecords.gradeName })
      .from(materialRecords)
      .where(eq(materialRecords.taskId, id));

    const gradeMap = new Map(records.map((r) => [r.id, r.gradeName || '']));
    const grouped = new Map<string, any[]>();
    for (const a of anchors) {
      const list = grouped.get(a.recordId) || [];
      list.push({
        field: a.field,
        value: a.value,
        pageNum: a.pageNum,
        blockId: a.blockId,
        blockLabel: a.blockLabel,
        bbox: a.bboxJson ? JSON.parse(a.bboxJson) : null,
        rowIndex: a.rowIndex,
        colIndex: a.colIndex,
        method: a.method,
        confidence: a.confidence,
      });
      grouped.set(a.recordId, list);
    }

    const byMethod: Record<string, number> = {};
    anchors.forEach((a) => (byMethod[a.method || 'none'] = (byMethod[a.method || 'none'] || 0) + 1));

    return successResponse({
      records: records.map((r) => ({
        recordId: r.id,
        gradeName: gradeMap.get(r.id) || '',
        anchors: grouped.get(r.id) || [],
      })),
      stats: {
        records: records.length,
        anchors: anchors.length,
        byMethod,
        hasTrace: anchors.length > 0,
      },
    });
  });

  // 单个锚点的原文上下文
  fastify.get('/api/tasks/:id/trace-context', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { recordId, field } = request.query as { recordId?: string; field?: string };
    if (!recordId || !field) {
      return reply.status(400).send(errorResponse('VALIDATION_ERROR', 'recordId 与 field 不能为空'));
    }

    const [anchor] = await db
      .select()
      .from(fieldTraces)
      .where(and(eq(fieldTraces.recordId, recordId), eq(fieldTraces.field, field)));
    if (!anchor) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '该字段没有溯源锚点'));
    }

    // 命中块内容
    let blockContent: string | null = null;
    if (anchor.pageNum !== null && anchor.blockId !== null) {
      const [block] = await db
        .select({ content: ocrBlocks.content, label: ocrBlocks.blockLabel })
        .from(ocrBlocks)
        .where(
          and(
            eq(ocrBlocks.taskId, id),
            eq(ocrBlocks.pageNum, anchor.pageNum),
            eq(ocrBlocks.blockId, anchor.blockId)
          )
        );
      blockContent = block?.content ?? null;
    }

    // 表格锚点：解析出表头、行标签与单元格文本
    let table: {
      header: string[];
      row: string[];
      rowLabel: string | null;
      cell: string | null;
      colHeader: string | null;
      groupHeader: string | null;
    } | null = null;

    if (anchor.blockLabel === 'table' && blockContent?.includes('<table')) {
      const grid = parseHtmlTable(blockContent);
      const r = anchor.rowIndex ?? -1;
      const c = anchor.colIndex ?? -1;
      if (r >= 0 && grid[r]) {
        const header = findHeader(grid, r, c, anchor.field);
        table = {
          header: grid[0] || [],
          row: grid[r],
          rowLabel: grid[r][0] || null,
          cell: grid[r][c] ?? null,
          colHeader: header.label,
          groupHeader: header.groupLabel,
        };
      }
    }

    // 页图
    let imageUrl: string | null = null;
    let pageWidth: number | null = null;
    let pageHeight: number | null = null;
    if (anchor.pageNum !== null) {
      const [page] = await db
        .select({ imagePath: ocrPages.imagePath, width: ocrPages.width, height: ocrPages.height })
        .from(ocrPages)
        .where(and(eq(ocrPages.taskId, id), eq(ocrPages.pageNum, anchor.pageNum)));
      if (page) {
        pageWidth = page.width;
        pageHeight = page.height;
        if (page.imagePath) {
          imageUrl = `/api/tasks/${id}/page-image/${anchor.pageNum}`;
        }
      }
    }

    return successResponse({
      anchor: {
        field: anchor.field,
        value: anchor.value,
        pageNum: anchor.pageNum,
        blockId: anchor.blockId,
        blockLabel: anchor.blockLabel,
        bbox: anchor.bboxJson ? JSON.parse(anchor.bboxJson) : null,
        rowIndex: anchor.rowIndex,
        colIndex: anchor.colIndex,
        method: anchor.method,
        confidence: anchor.confidence,
      },
      blockContent,
      table,
      imageUrl,
      pageWidth,
      pageHeight,
    });
  });

  // 页图（本地落盘）
  fastify.get('/api/tasks/:id/page-image/:pageNum', async (request, reply) => {
    const { id, pageNum } = request.params as { id: string; pageNum: string };
    const [page] = await db
      .select({ imagePath: ocrPages.imagePath, imageUrl: ocrPages.imageUrl })
      .from(ocrPages)
      .where(and(eq(ocrPages.taskId, id), eq(ocrPages.pageNum, Number(pageNum))));

    if (!page) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '页记录不存在'));
    }
    if (!page.imagePath) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '页图未落盘'));
    }

    const abs = resolvePageImagePath(page.imagePath);
    if (!fs.existsSync(abs)) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '页图文件缺失'));
    }

    const ext = abs.split('.').pop()?.toLowerCase();
    const type = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
    return reply.type(type).send(fs.readFileSync(abs));
  });
}