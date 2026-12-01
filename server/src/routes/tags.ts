// server/src/routes/tags.ts
// 标签管理路由

import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { tags, recordTags, datasetTags, knowledgeTags, materialRecords, datasets, knowledgeEntries } from '../db/schema';
import { eq, like } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { successResponse, errorResponse } from '../utils/apiResponse';

export async function tagsRoutes(fastify: FastifyInstance) {
  // 获取所有标签
  fastify.get('/api/tags', async (request, reply) => {
    const { page = 1, pageSize = 20, category } = request.query as {
      page?: number;
      pageSize?: number;
      category?: string;
    };

    const offset = (page - 1) * pageSize;

    let query = db.select().from(tags) as any;

    if (category) {
      query = query.where(eq(tags.category, category));
    }

    const tagList = await query.limit(pageSize).offset(offset);
    
    const total = await db.select({ count: tags.id }).from(tags);

    reply.send(successResponse(tagList, {
      page,
      pageSize,
      total: total.length,
      totalPages: Math.ceil(total.length / pageSize),
    }));
  });

  // 获取单条标签
  fastify.get('/api/tags/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const tag = await db.select().from(tags).where(eq(tags.id, id));

    if (tag.length === 0) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '标签不存在'));
    }

    reply.send(successResponse(tag[0]));
  });

  // 创建标签
  fastify.post('/api/tags', async (request, reply) => {
    const body = request.body as typeof tags.$inferInsert;

    const result = await db.insert(tags).values(body).returning({ id: tags.id });

    reply.status(201).send(successResponse({ id: result[0]?.id }));
  });

  // 更新标签
  fastify.put('/api/tags/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof tags.$inferInsert>;

    await db.update(tags).set(body).where(eq(tags.id, id));

    reply.send(successResponse({ success: true }));
  });

  // 删除标签
  fastify.delete('/api/tags/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    await db.delete(tags).where(eq(tags.id, id));

    reply.send(successResponse({ success: true }));
  });

  // 为记录添加标签
  fastify.post('/api/tags/record/:recordId', async (request, reply) => {
    const { recordId } = request.params as { recordId: string };
    const { tagIds } = request.body as { tagIds: string[] };

    const entries = tagIds.map(tagId => ({
      id: uuidv4(),
      recordId,
      tagId,
    }));

    await db.insert(recordTags).values(entries);

    reply.send(successResponse({ success: true }));
  });

  // 获取记录的标签
  fastify.get('/api/tags/record/:recordId', async (request, reply) => {
    const { recordId } = request.params as { recordId: string };

    const recordTagList = await db
      .select({ tag: tags })
      .from(recordTags)
      .innerJoin(tags, eq(recordTags.tagId, tags.id))
      .where(eq(recordTags.recordId, recordId));

    reply.send(successResponse(recordTagList.map(r => r.tag)));
  });

  // 为数据集添加标签
  fastify.post('/api/tags/dataset/:datasetId', async (request, reply) => {
    const { datasetId } = request.params as { datasetId: string };
    const { tagIds } = request.body as { tagIds: string[] };

    const entries = tagIds.map(tagId => ({
      id: uuidv4(),
      datasetId,
      tagId,
    }));

    await db.insert(datasetTags).values(entries);

    reply.send(successResponse({ success: true }));
  });

  // 为知识条目添加标签
  fastify.post('/api/tags/knowledge/:knowledgeId', async (request, reply) => {
    const { knowledgeId } = request.params as { knowledgeId: string };
    const { tagIds } = request.body as { tagIds: string[] };

    const entries = tagIds.map(tagId => ({
      id: uuidv4(),
      knowledgeEntryId: knowledgeId,
      tagId,
    }));

    await db.insert(knowledgeTags).values(entries);

    reply.send(successResponse({ success: true }));
  });
}