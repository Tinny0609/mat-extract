// server/src/routes/knowledge.ts
// 知识库管理路由

import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { knowledgeEntries, materialRecords, uploadedFiles, extractionTasks } from '../db/schema';
import { eq, like, and } from 'drizzle-orm';
import { knowledgeBase, DELIVERY_STATUS_ABBREVIATIONS, FIELD_ALIAS_MAP } from '../services/knowledgeBase';
import { successResponse, errorResponse } from '../utils/apiResponse';

export async function knowledgeRoutes(fastify: FastifyInstance) {
  // ========== 基础 CRUD 接口 ==========

  // 获取所有知识条目
  fastify.get('/api/knowledge', async (request, reply) => {
    const { page = 1, pageSize = 20, entryType, title } = request.query as {
      page?: number;
      pageSize?: number;
      entryType?: string;
      title?: string;
    };

    const offset = (page - 1) * pageSize;

    let query = db.select().from(knowledgeEntries) as any;

    if (entryType) {
      query = query.where(eq(knowledgeEntries.entryType, entryType));
    }
    if (title) {
      query = query.where(like(knowledgeEntries.title, `%${title}%`));
    }

    const entries = await query.limit(pageSize).offset(offset);
    
    const total = await db.select({ count: knowledgeEntries.id }).from(knowledgeEntries);

    reply.send(successResponse(entries, {
      page,
      pageSize,
      total: total.length,
      totalPages: Math.ceil(total.length / pageSize),
    }));
  });

  // 获取单条知识条目
  fastify.get('/api/knowledge/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const entry = await db.select().from(knowledgeEntries).where(eq(knowledgeEntries.id, id));

    if (entry.length === 0) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '知识条目不存在'));
    }

    reply.send(successResponse(entry[0]));
  });

  // 创建知识条目
  fastify.post('/api/knowledge', async (request, reply) => {
    const body = request.body as typeof knowledgeEntries.$inferInsert;

    const result = await db.insert(knowledgeEntries).values(body).returning({ id: knowledgeEntries.id });

    reply.status(201).send(successResponse({ id: result[0]?.id }));
  });

  // 更新知识条目
  fastify.put('/api/knowledge/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof knowledgeEntries.$inferInsert>;

    await db.update(knowledgeEntries).set(body).where(eq(knowledgeEntries.id, id));

    reply.send(successResponse({ success: true }));
  });

  // 删除知识条目
  fastify.delete('/api/knowledge/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    await db.delete(knowledgeEntries).where(eq(knowledgeEntries.id, id));

    reply.send(successResponse({ success: true }));
  });

  // 获取记录关联的知识条目
  fastify.get('/api/knowledge/record/:recordId', async (request, reply) => {
    const { recordId } = request.params as { recordId: string };

    const entries = await db.select().from(knowledgeEntries).where(eq(knowledgeEntries.sourceRecordId, recordId));

    reply.send(successResponse(entries));
  });

  // ========== 知识库同步接口 ==========

  // 从任务同步提取结果到知识库
  fastify.post('/api/knowledge/sync/:taskId', async (request, reply) => {
    const { taskId } = request.params as { taskId: string };

    try {
      // 获取任务信息
      const [task] = await db.select().from(extractionTasks).where(eq(extractionTasks.id, taskId));

      if (!task) {
        return reply.status(404).send(errorResponse('NOT_FOUND', '任务不存在'));
      }

      // 获取比对结果
      const comparison = await db.select().from(knowledgeEntries)
        .where(and(
          eq(knowledgeEntries.entryType, 'extraction_result'),
          eq(knowledgeEntries.sourceFileId, task.fileId || '')
        ));

      // 获取合并结果中的记录
      let records: any[] = [];
      if (task.mergedResult) {
        try {
          const merged = JSON.parse(task.mergedResult);
          // 合并 model_a 和 model_b 的记录
          records = [
            ...(merged.model_a || []),
            ...(merged.model_b || []),
          ];
        } catch (e) {
          console.error('[知识库] 解析合并结果失败', e);
        }
      }

      if (records.length === 0) {
        return reply.send(errorResponse('NO_RECORDS', '没有可同步的记录', { synced: 0 }));
      }

      // 从文件名提取标准号
      const fileName = task.originalFileName || '';
      const stdNoMatch = fileName.match(/GB\/T\s*\d+[.-]?\d*/i) || fileName.match(/GB\s*\d+/i);
      const stdNo = stdNoMatch ? stdNoMatch[0].replace(/\s+/g, ' ').toUpperCase() : 'UNKNOWN';

      // 同步到知识库
      const { synced, newGrades } = await knowledgeBase.syncExtractionResult(
        taskId,
        task.fileId || '',
        stdNo,
        records.map(r => ({ gradeName: r.牌号 || r.gradeName || '', ...r }))
      );

      // 重新加载缓存
      await knowledgeBase.init();

      reply.send(successResponse({
        taskId,
        stdNo,
        synced,
        newGrades,
        message: `成功同步 ${synced} 条记录到知识库`,
      }));
    } catch (error) {
      console.error('[知识库] 同步失败', error);
      reply.status(500).send(errorResponse('SYNC_FAILED', (error as Error).message));
    }
  });

  // ========== 知识库验证接口 ==========

  // 验证牌号是否有效
  fastify.get('/api/knowledge/validate/:stdNo/:grade', async (request, reply) => {
    const { stdNo, grade } = request.params as { stdNo: string; grade: string };

    const normalized = knowledgeBase.normalizeGrade(grade);
    const isValid = knowledgeBase.isValidGrade(stdNo, grade);
    const isHallucinated = knowledgeBase.isHallucinatedGrade(stdNo, grade);

    reply.send(successResponse({
      grade,
      normalized,
      stdNo,
      isValid,
      isHallucinated,
      verdict: isValid ? 'valid' : (isHallucinated ? 'hallucinated' : 'unknown'),
    }));
  });

  // 批量验证牌号
  fastify.post('/api/knowledge/validate-batch', async (request, reply) => {
    const { stdNo, grades } = request.body as { stdNo: string; grades: string[] };

    const results = grades.map(grade => {
      const normalized = knowledgeBase.normalizeGrade(grade);
      const isValid = knowledgeBase.isValidGrade(stdNo, grade);
      const isHallucinated = knowledgeBase.isHallucinatedGrade(stdNo, grade);

      return {
        grade,
        normalized,
        stdNo,
        isValid,
        isHallucinated,
        verdict: isValid ? 'valid' : (isHallucinated ? 'hallucinated' : 'unknown'),
      };
    });

    const stats = {
      total: results.length,
      valid: results.filter(r => r.verdict === 'valid').length,
      hallucinated: results.filter(r => r.verdict === 'hallucinated').length,
      unknown: results.filter(r => r.verdict === 'unknown').length,
    };

    reply.send(successResponse({ results, stats }, { total: stats.total }));
  });

  // 获取标准的有效牌号列表
  fastify.get('/api/knowledge/grades/:stdNo', async (request, reply) => {
    const { stdNo } = request.params as { stdNo: string };

    // 从数据库加载
    const entries = await db.select().from(knowledgeEntries)
      .where(and(
        eq(knowledgeEntries.entryType, 'standard_info'),
        like(knowledgeEntries.title, `%${stdNo}%`)
      ));

    if (entries.length === 0) {
      return reply.send(successResponse({ stdNo, grades: [], count: 0 }));
    }

    const grades = JSON.parse(entries[0].content);

    reply.send(successResponse({
      stdNo,
      title: entries[0].title,
      grades,
      count: grades.length,
    }));
  });

  // 获取标准的幻觉牌号列表
  fastify.get('/api/knowledge/hallucinated/:stdNo', async (request, reply) => {
    const { stdNo } = request.params as { stdNo: string };

    const entries = await db.select().from(knowledgeEntries)
      .where(and(
        eq(knowledgeEntries.entryType, 'hallucinated_grade'),
        like(knowledgeEntries.title, `%${stdNo}%`)
      ));

    if (entries.length === 0) {
      return reply.send(successResponse({ stdNo, hallucinatedGrades: [], count: 0 }));
    }

    const hallucinatedGrades = JSON.parse(entries[0].content);

    reply.send(successResponse({
      stdNo,
      title: entries[0].title,
      hallucinatedGrades,
      count: hallucinatedGrades.length,
    }));
  });

  // ========== 知识库统计接口 ==========

  // 获取知识库统计信息
  fastify.get('/api/knowledge/stats', async (request, reply) => {
    const allEntries = await db.select().from(knowledgeEntries);

    const stats: Record<string, number> = {};
    for (const entry of allEntries) {
      stats[entry.entryType] = (stats[entry.entryType] || 0) + 1;
    }

    // 按标准统计牌号数
    const standardGrades: Record<string, number> = {};
    for (const entry of allEntries) {
      if (entry.entryType === 'standard_info') {
        const metadata = entry.metadataJson ? JSON.parse(entry.metadataJson) : {};
        const grades = JSON.parse(entry.content);
        standardGrades[metadata.stdNo || entry.title] = grades.length;
      }
    }

    const allAliases = knowledgeBase.getAllFieldAliases();
    const totalAliasCount = allAliases.reduce((sum, a) => sum + a.aliasCount, 0);

    reply.send(successResponse({
      total: allEntries.length,
      byType: stats,
      standardGrades,
      deliveryStatusBlacklist: DELIVERY_STATUS_ABBREVIATIONS.length,
      fieldAliases: totalAliasCount,
      fieldCanonical: allAliases.length,
    }));
  });

  // 获取所有字段别名映射
  fastify.get('/api/knowledge/field-aliases', async (request, reply) => {
    const aliases = knowledgeBase.getAllFieldAliases();
    reply.send(successResponse({ aliases, total: aliases.length }));
  });

  // 手动添加字段别名
  fastify.post('/api/knowledge/field-aliases', async (request, reply) => {
    const body = request.body as { alias: string; canonical: string; category?: string };
    if (!body.alias || !body.canonical) {
      return reply.status(400).send(errorResponse('BAD_REQUEST', 'alias 和 canonical 都是必填的'));
    }

    const result = await knowledgeBase.learnFieldAliases(
      [{ [body.alias]: body.canonical }] as any,
      { category: body.category || '手动添加', source: 'manual' }
    );

    reply.send(successResponse({
      added: result.learned > 0,
      alias: body.alias,
      canonical: body.canonical,
      newAliases: result.newAliases,
    }));
  });

  // 重新加载知识库缓存
  fastify.post('/api/knowledge/reload', async (request, reply) => {
    try {
      knowledgeBase.clearCache();
      await knowledgeBase.init();

      reply.send(successResponse({ message: '知识库缓存已重新加载' }));
    } catch (error) {
      reply.status(500).send(errorResponse('RELOAD_FAILED', (error as Error).message));
    }
  });
}