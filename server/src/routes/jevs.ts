/**
 * JEV 评判路由
 *
 * POST /api/jev/check           触发JEV校验（body: { taskId } 或 { fileId }）
 * GET  /api/jev/checks/:fileId  查询已落库的JEV结果
 */

import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { extractionTasks } from '../db/schema';
import { eq } from 'drizzle-orm';
import { runJevCheck, getJevCheck } from '../services/jevService';
import { successResponse, errorResponse } from '../utils/apiResponse';
import { logger } from '../utils/logger';

export async function jevRoutes(fastify: FastifyInstance) {
  fastify.post('/api/jev/check', async (request, reply) => {
    const body = (request.body || {}) as { taskId?: string; fileId?: string };

    let taskId = body.taskId;
    if (!taskId && body.fileId) {
      const [task] = await db
        .select({ id: extractionTasks.id })
        .from(extractionTasks)
        .where(eq(extractionTasks.fileId, body.fileId));
      taskId = task?.id;
    }
    if (!taskId) {
      return reply
        .status(400)
        .send(errorResponse('VALIDATION_ERROR', 'taskId 或 fileId 不能为空，且未找到对应任务'));
    }

    try {
      const result = await runJevCheck(taskId);
      return successResponse(result);
    } catch (err: any) {
      logger.error(`[JEV] 校验失败 taskId=${taskId}: ${(err as Error)?.message || err}`);
      return reply.status(500).send(errorResponse('JEV_ERROR', (err as Error)?.message || 'JEV 校验失败'));
    }
  });

  fastify.get('/api/jev/checks/:fileId', async (request, reply) => {
    const { fileId } = request.params as { fileId: string };
    const result = await getJevCheck(fileId);
    if (!result) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '该文件尚无 JEV 校验记录'));
    }
    return successResponse(result);
  });
}