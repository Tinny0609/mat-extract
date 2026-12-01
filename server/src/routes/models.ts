import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { modelConfigs } from '../db/schema';
import { v4 as uuidv4 } from 'uuid';
import { eq } from 'drizzle-orm';
import { createProvider } from '../services/llm';
import { logger } from '../utils/logger';
import { successResponse, errorResponse } from '../utils/apiResponse';

export async function modelRoutes(fastify: FastifyInstance) {
  fastify.get('/api/models', async () => {
    const models = await db.select({
      id: modelConfigs.id,
      name: modelConfigs.name,
      provider: modelConfigs.provider,
      baseUrl: modelConfigs.baseUrl,
      modelId: modelConfigs.modelId,
      maxTokens: modelConfigs.maxTokens,
      temperature: modelConfigs.temperature,
      createdAt: modelConfigs.createdAt,
    }).from(modelConfigs).orderBy(modelConfigs.createdAt);
    return { models };
  });

  fastify.post('/api/models', async (request, reply) => {
    const body = request.body as { name: string; provider: string; api_key?: string; secret_key?: string; base_url?: string; model_id: string; max_tokens?: number; temperature?: number };

    if (!body.name || !body.provider || !body.model_id) {
      return reply.status(400).send(errorResponse('INVALID_REQUEST', '缺少必要参数'));
    }

    const id = uuidv4();

    let apiKey = body.api_key || '';
    if (body.provider === 'local' && !apiKey) {
      apiKey = 'local-model';
    }

    try {
      await db.insert(modelConfigs).values({
        id,
        name: body.name,
        provider: body.provider,
        apiKey,
        secretKey: body.secret_key,
        baseUrl: body.base_url,
        modelId: body.model_id,
        maxTokens: body.max_tokens || 4096,
        temperature: body.temperature ?? 0.1,
      });

      return reply.status(201).send(successResponse({ id }));
    } catch (error) {
      logger.error('创建模型配置失败', (error as Error).message);
      return reply.status(500).send(errorResponse('INTERNAL_ERROR', '创建模型配置失败'));
    }
  });

  fastify.put('/api/models/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as { name?: string; provider?: string; api_key?: string; secret_key?: string; base_url?: string; model_id?: string; max_tokens?: number; temperature?: number };

    const [existing] = await db.select({ id: modelConfigs.id }).from(modelConfigs).where(eq(modelConfigs.id, id));
    if (!existing) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '模型配置不存在'));
    }

    try {
      await db.update(modelConfigs).set({
        ...(body.name !== undefined && { name: body.name }),
        ...(body.provider !== undefined && { provider: body.provider }),
        ...(body.api_key !== undefined && { apiKey: body.api_key }),
        ...(body.secret_key !== undefined && { secretKey: body.secret_key }),
        ...(body.base_url !== undefined && { baseUrl: body.base_url }),
        ...(body.model_id !== undefined && { modelId: body.model_id }),
        ...(body.max_tokens !== undefined && { maxTokens: body.max_tokens }),
        ...(body.temperature !== undefined && { temperature: body.temperature }),
      }).where(eq(modelConfigs.id, id));

      return reply.send(successResponse({ success: true }));
    } catch (error) {
      logger.error('更新模型配置失败', (error as Error).message);
      return reply.status(500).send(errorResponse('INTERNAL_ERROR', '更新模型配置失败'));
    }
  });

  fastify.delete('/api/models/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const [existing] = await db.select({ id: modelConfigs.id }).from(modelConfigs).where(eq(modelConfigs.id, id));
    if (!existing) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '模型配置不存在'));
    }

    try {
      await db.delete(modelConfigs).where(eq(modelConfigs.id, id));
      return reply.status(204).send();
    } catch (error) {
      logger.error('删除模型配置失败', (error as Error).message);
      return reply.status(500).send(errorResponse('INTERNAL_ERROR', '删除模型配置失败'));
    }
  });

  fastify.post('/api/models/:id/test', async (request, reply) => {
    const { id } = request.params as { id: string };
    
    const [model] = await db.select().from(modelConfigs).where(eq(modelConfigs.id, id));
    
    if (!model) {
      return reply.status(404).send({ error: 'Model not found' });
    }

    try {
      const provider = createProvider({
        provider: model.provider,
        apiKey: model.apiKey,
        secretKey: model.secretKey || undefined,
        baseUrl: model.baseUrl || undefined,
        modelId: model.modelId,
      });

      const success = await provider.testConnection();
      return reply.send({ success });
    } catch (error) {
      return reply.send({ success: false, error: (error as Error).message });
    }
  });
}