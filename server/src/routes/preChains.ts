/**
 * 前置知识链路（pre_chain）路由
 *
 * POST /api/pre-chains          生成（触发流水线 Step 1，异步受理）
 * GET  /api/pre-chains/:fileId  查询
 * GET  /api/pre-chains/vocabulary  受控词表（12 节点 / 16 边）
 */

import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { extractionTasks } from '../db/schema';
import { eq } from 'drizzle-orm';
import { generatePreChain, getPreChainByFileId, getVocabulary } from '../services/preChainService';
import { detectPresetType } from '../services/presetService';
import { successResponse, errorResponse } from '../utils/apiResponse';
import { logger } from '../utils/logger';

export async function preChainRoutes(fastify: FastifyInstance) {
  // 注意：词汇表路由需先于 /:fileId 注册，避免被参数路由捕获
  fastify.get('/api/pre-chains/vocabulary', async () => {
    return successResponse(getVocabulary());
  });

  fastify.post('/api/pre-chains', async (request, reply) => {
    const body = request.body as {
      fileId: string;
      taskId?: string;
      presetType?: string;
      inputText?: string;
      modelId?: string;
    };

    if (!body.fileId) {
      return reply.status(400).send(errorResponse('VALIDATION_ERROR', 'fileId 不能为空'));
    }

    // 未提供 inputText 时，从 extraction_tasks 按 fileId 回捞
    let inputText = body.inputText || '';
    let taskId = body.taskId;

    if (!inputText) {
      const [task] = await db
        .select({
          id: extractionTasks.id,
          inputText: extractionTasks.inputText,
          ocrText: extractionTasks.ocrText,
        })
        .from(extractionTasks)
        .where(eq(extractionTasks.fileId, body.fileId));

      if (task) {
        inputText = task.ocrText || task.inputText || '';
        taskId = taskId || task.id;
      }
    }

    if (!inputText || !inputText.trim()) {
      return reply.status(400).send(errorResponse('VALIDATION_ERROR', '未找到可用于梳理的文本，请提供 inputText 或确认 fileId 对应任务已有文本'));
    }

    // 未指定 presetType 时，按章节特征词自动识别
    let presetType = body.presetType;
    if (!presetType) {
      const detected = await detectPresetType(inputText);
      presetType = detected?.presetType || 'paper';
      logger.info(`[pre_chain] fileId=${body.fileId} 自动识别资料类型=${presetType}（命中分=${detected?.score ?? 0}）`);
    }

    // 异步生成，不阻塞请求
    const fileId = body.fileId;
    const modelId = body.modelId;
    setImmediate(async () => {
      try {
        await generatePreChain({ fileId, taskId, presetType, inputText, modelId });
      } catch (err: any) {
        logger.error(`[pre_chain] 生成失败 fileId=${fileId}: ${(err as Error)?.message || err}`);
      }
    });

    return reply.status(202).send(successResponse({ fileId, presetType, status: 'processing' }));
  });

  fastify.get('/api/pre-chains/:fileId', async (request, reply) => {
    const { fileId } = request.params as { fileId: string };
    const chain = await getPreChainByFileId(fileId);
    if (!chain) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '前置链路不存在'));
    }
    return successResponse(chain);
  });
}