// server/src/routes/records.ts
// 材料记录管理路由

import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { materialRecords, extractionTasks, datasets, datasetRecords } from '../db/schema';
import { eq, like, or, and } from 'drizzle-orm';

export async function recordsRoutes(fastify: FastifyInstance) {
  // 获取所有记录
  fastify.get('/api/records', async (request, reply) => {
    const { page = 1, pageSize = 20, gradeName, stdNo } = request.query as {
      page?: number;
      pageSize?: number;
      gradeName?: string;
      stdNo?: string;
    };

    const offset = (page - 1) * pageSize;

    let query = db.select().from(materialRecords) as any;

    if (gradeName) {
      query = query.where(like(materialRecords.gradeName, `%${gradeName}%`));
    }
    if (stdNo) {
      query = query.where(like(materialRecords.stdNo, `%${stdNo}%`));
    }

    const records = await query.limit(pageSize).offset(offset);
    
    const total = await db.select({ count: materialRecords.id }).from(materialRecords);

    reply.send({
      data: records,
      pagination: {
        page,
        pageSize,
        total: total.length,
        totalPages: Math.ceil(total.length / pageSize),
      },
    });
  });

  // 获取单条记录
  fastify.get('/api/records/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const record = await db.select().from(materialRecords).where(eq(materialRecords.id, id));

    if (record.length === 0) {
      return reply.status(404).send({ error: '记录不存在' });
    }

    reply.send(record[0]);
  });

  // 创建记录
  fastify.post('/api/records', async (request, reply) => {
    const body = request.body as typeof materialRecords.$inferInsert;

    const result = await db.insert(materialRecords).values(body).returning({ id: materialRecords.id });

    reply.status(201).send({ id: result[0]?.id });
  });

  // 更新记录
  fastify.put('/api/records/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof materialRecords.$inferInsert>;

    await db.update(materialRecords).set(body).where(eq(materialRecords.id, id));

    reply.send({ success: true });
  });

  // 删除记录
  fastify.delete('/api/records/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    await db.delete(materialRecords).where(eq(materialRecords.id, id));

    reply.send({ success: true });
  });

  // 获取任务关联的记录
  fastify.get('/api/records/task/:taskId', async (request, reply) => {
    const { taskId } = request.params as { taskId: string };

    const records = await db.select().from(materialRecords).where(eq(materialRecords.taskId, taskId));

    reply.send(records);
  });

  // 批量删除记录
  fastify.delete('/api/records', async (request, reply) => {
    const { ids } = request.body as { ids: string[] };

    await db.delete(materialRecords).where(or(...ids.map(id => eq(materialRecords.id, id))));

    reply.send({ success: true });
  });
}