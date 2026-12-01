// server/src/routes/projects.ts
// 项目管理路由

import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { projects, datasets, extractionTasks } from '../db/schema';
import { eq, like } from 'drizzle-orm';

export async function projectsRoutes(fastify: FastifyInstance) {
  // 获取所有项目
  fastify.get('/api/projects', async (request, reply) => {
    const { page = 1, pageSize = 20 } = request.query as {
      page?: number;
      pageSize?: number;
    };

    const offset = (page - 1) * pageSize;

    const projectList = await db.select().from(projects).limit(pageSize).offset(offset);
    
    const total = await db.select({ count: projects.id }).from(projects);

    reply.send({
      data: projectList,
      pagination: {
        page,
        pageSize,
        total: total.length,
        totalPages: Math.ceil(total.length / pageSize),
      },
    });
  });

  // 获取单条项目
  fastify.get('/api/projects/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const project = await db.select().from(projects).where(eq(projects.id, id));

    if (project.length === 0) {
      return reply.status(404).send({ error: '项目不存在' });
    }

    reply.send(project[0]);
  });

  // 创建项目
  fastify.post('/api/projects', async (request, reply) => {
    const body = request.body as typeof projects.$inferInsert;

    const result = await db.insert(projects).values(body).returning({ id: projects.id });

    reply.status(201).send({ id: result[0]?.id });
  });

  // 更新项目
  fastify.put('/api/projects/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof projects.$inferInsert>;

    await db.update(projects).set(body).where(eq(projects.id, id));

    reply.send({ success: true });
  });

  // 删除项目
  fastify.delete('/api/projects/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    await db.delete(projects).where(eq(projects.id, id));

    reply.send({ success: true });
  });

  // 获取项目关联的数据集
  fastify.get('/api/projects/:id/datasets', async (request, reply) => {
    const { id } = request.params as { id: string };

    const datasetList = await db.select().from(datasets).where(eq(datasets.projectId, id));

    reply.send(datasetList);
  });

  // 获取项目关联的任务
  fastify.get('/api/projects/:id/tasks', async (request, reply) => {
    const { id } = request.params as { id: string };

    const taskList = await db.select().from(extractionTasks).where(eq(extractionTasks.projectId, id));

    reply.send(taskList);
  });

  // 更新项目统计
  fastify.post('/api/projects/:id/refresh', async (request, reply) => {
    const { id } = request.params as { id: string };

    // 统计数据集数量
    const datasetCount = await db.select({ count: datasets.id }).from(datasets).where(eq(datasets.projectId, id));
    
    // 统计任务数量
    const taskCount = await db.select({ count: extractionTasks.id }).from(extractionTasks).where(eq(extractionTasks.projectId, id));

    await db.update(projects).set({
      datasetsCount: datasetCount.length,
      tasksCount: taskCount.length,
    }).where(eq(projects.id, id));

    reply.send({ success: true });
  });
}