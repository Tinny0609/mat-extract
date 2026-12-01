// server/src/routes/datasets.ts
// 数据集管理路由

import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { datasets, projects, materialRecords, datasetRecords } from '../db/schema';
import { eq, like } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

export async function datasetsRoutes(fastify: FastifyInstance) {
  // 获取所有数据集
  fastify.get('/api/datasets', async (request, reply) => {
    const { page = 1, pageSize = 20, projectId } = request.query as {
      page?: number;
      pageSize?: number;
      projectId?: string;
    };

    const offset = (page - 1) * pageSize;

    let query = db.select().from(datasets) as any;

    if (projectId) {
      query = query.where(eq(datasets.projectId, projectId));
    }

    const datasetList = await query.limit(pageSize).offset(offset);
    
    const total = await db.select({ count: datasets.id }).from(datasets);

    reply.send({
      data: datasetList,
      pagination: {
        page,
        pageSize,
        total: total.length,
        totalPages: Math.ceil(total.length / pageSize),
      },
    });
  });

  // 获取单条数据集
  fastify.get('/api/datasets/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const dataset = await db.select().from(datasets).where(eq(datasets.id, id));

    if (dataset.length === 0) {
      return reply.status(404).send({ error: '数据集不存在' });
    }

    reply.send(dataset[0]);
  });

  // 创建数据集
  fastify.post('/api/datasets', async (request, reply) => {
    const body = request.body as typeof datasets.$inferInsert;

    const result = await db.insert(datasets).values(body).returning({ id: datasets.id });

    reply.status(201).send({ id: result[0]?.id });
  });

  // 更新数据集
  fastify.put('/api/datasets/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof datasets.$inferInsert>;

    await db.update(datasets).set(body).where(eq(datasets.id, id));

    reply.send({ success: true });
  });

  // 删除数据集
  fastify.delete('/api/datasets/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    await db.delete(datasets).where(eq(datasets.id, id));

    reply.send({ success: true });
  });

  // 获取数据集关联的记录
  fastify.get('/api/datasets/:id/records', async (request, reply) => {
    const { id } = request.params as { id: string };

    const records = await db
      .select()
      .from(materialRecords)
      .innerJoin(datasetRecords, eq(datasetRecords.recordId, materialRecords.id))
      .where(eq(datasetRecords.datasetId, id));

    reply.send(records);
  });

  // 向数据集添加记录
  fastify.post('/api/datasets/:id/records', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { recordIds } = request.body as { recordIds: string[] };

    const entries = recordIds.map(recordId => ({
      id: uuidv4(),
      datasetId: id,
      recordId,
    }));

    await db.insert(datasetRecords).values(entries);

    // 更新数据集记录数
    const count = await db.select({ count: datasetRecords.id }).from(datasetRecords).where(eq(datasetRecords.datasetId, id));
    await db.update(datasets).set({ recordsCount: count.length }).where(eq(datasets.id, id));

    reply.send({ success: true });
  });

  // 从数据集移除记录
  fastify.delete('/api/datasets/:id/records', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { recordIds } = request.body as { recordIds: string[] };

    await db.delete(datasetRecords).where(eq(datasetRecords.datasetId, id));

    reply.send({ success: true });
  });
}