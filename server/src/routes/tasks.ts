import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { extractionTasks, extractionResults, comparisonResults, promptTemplates, fieldConfigs, modelConfigs } from '../db/schema';
import { v4 as uuidv4 } from 'uuid';
import { runExtraction } from '../services/extractor';
import { runTestStandardExtraction } from '../services/testStandardService';
import { eq, and, sql, desc } from 'drizzle-orm';
import { logger } from '../utils/logger';
import { successResponse, errorResponse } from '../utils/apiResponse';

export async function taskRoutes(fastify: FastifyInstance) {
  fastify.post('/api/tasks', async (request, reply) => {
    const body = request.body as {
      title: string;
      input_text: string;
      model_a_id: string;
      model_b_id: string;
      model_c_id: string;
      prompt_template_id: string;
      field_config_id: string;
      batch_size?: number;
      std_type?: string;
    };

    const stdType = body.std_type || 'material';

    const [modelA, modelB, modelC, template, fields] = await Promise.all([
      db.select().from(modelConfigs).where(eq(modelConfigs.id, body.model_a_id)),
      db.select().from(modelConfigs).where(eq(modelConfigs.id, body.model_b_id)),
      db.select().from(modelConfigs).where(eq(modelConfigs.id, body.model_c_id)),
      db.select().from(promptTemplates).where(eq(promptTemplates.id, body.prompt_template_id)),
      db.select().from(fieldConfigs).where(eq(fieldConfigs.id, body.field_config_id)),
    ]);

    if (!modelA[0] || !modelB[0] || !modelC[0] || !template[0] || !fields[0]) {
      return reply.status(400).send(errorResponse('INVALID_CONFIG', 'Invalid configuration IDs'));
    }

    const taskId = uuidv4();

    await db.insert(extractionTasks).values({
      id: taskId,
      title: body.title,
      inputText: body.input_text,
      status: 'pending',
      stdType,
      modelA: body.model_a_id,
      modelB: body.model_b_id,
      modelC: body.model_c_id,
      promptTemplateId: body.prompt_template_id,
      fieldConfigId: body.field_config_id,
    });

    setTimeout(async () => {
      try {
        let fieldConfig;
        try {
          fieldConfig = JSON.parse(fields[0].fields || '[]');
        } catch (parseError) {
          logger.error('字段配置JSON解析失败', (parseError as Error).message);
          await db.update(extractionTasks).set({ status: 'error', errorMessage: '字段配置解析失败: ' + (parseError as Error).message, updatedAt: new Date().toISOString() }).where(eq(extractionTasks.id, taskId));
          return;
        }

        if (stdType === 'test_method') {
          await runTestStandardExtraction({
            taskId,
            inputText: body.input_text,
            modelConfig: {
              provider: modelA[0].provider,
              apiKey: modelA[0].apiKey,
              secretKey: modelA[0].secretKey || undefined,
              baseUrl: modelA[0].baseUrl || undefined,
              modelId: modelA[0].modelId,
              maxTokens: modelA[0].maxTokens || undefined,
            },
            systemPrompt: template[0].systemPrompt,
            userPromptTemplate: template[0].userPromptTemplate,
            fieldConfig,
          });
        } else {
          await runExtraction(
            {
              id: taskId,
              title: body.title,
              inputText: body.input_text,
              modelAId: body.model_a_id,
              modelBId: body.model_b_id,
              modelCId: body.model_c_id,
              promptTemplateId: body.prompt_template_id,
              fieldConfigId: body.field_config_id,
              batchSize: body.batch_size,
            },
            {
              a: {
                provider: modelA[0].provider,
                apiKey: modelA[0].apiKey,
                secretKey: modelA[0].secretKey || undefined,
                baseUrl: modelA[0].baseUrl || undefined,
                modelId: modelA[0].modelId,
                maxTokens: modelA[0].maxTokens || undefined,
              },
              b: {
                provider: modelB[0].provider,
                apiKey: modelB[0].apiKey,
                secretKey: modelB[0].secretKey || undefined,
                baseUrl: modelB[0].baseUrl || undefined,
                modelId: modelB[0].modelId,
                maxTokens: modelB[0].maxTokens || undefined,
              },
              c: {
                provider: modelC[0].provider,
                apiKey: modelC[0].apiKey,
                secretKey: modelC[0].secretKey || undefined,
                baseUrl: modelC[0].baseUrl || undefined,
                modelId: modelC[0].modelId,
                maxTokens: modelC[0].maxTokens || undefined,
              },
            },
            {
              systemPrompt: template[0].systemPrompt,
              userPromptTemplate: template[0].userPromptTemplate,
            },
            {
              fields: fieldConfig,
            },
            stdType
          );
        }
      } catch (error: any) {
        try {
          await db.update(extractionTasks).set({ status: 'error', errorMessage: error?.message || String(error), updatedAt: new Date().toISOString() }).where(eq(extractionTasks.id, taskId));
        } catch (dbError) {
          logger.error('更新任务状态失败', (dbError as Error).message);
        }
        logger.error('提取执行失败', (error as Error).message);
      }
    }, 100);

    return reply.status(201).send(successResponse({ id: taskId }));
  });

  fastify.get('/api/tasks', async (request) => {
    const query = request.query as {
      page?: string;
      pageSize?: string;
      status?: string;
      stdType?: string;
      search?: string;
    };

    const parsedPage = parseInt(query.page || '1', 10);
    const parsedPageSize = parseInt(query.pageSize || '20', 10);
    const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
    const pageSize = Number.isFinite(parsedPageSize) && parsedPageSize >= 1
      ? Math.min(100, parsedPageSize)
      : 20;
    const offset = (page - 1) * pageSize;

    // 构建筛选条件
    const conditions = [];
    if (query.status) {
      conditions.push(eq(extractionTasks.status, query.status));
    }
    if (query.stdType) {
      conditions.push(eq(extractionTasks.stdType, query.stdType));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // 只查询列表需要的字段，排除大文本字段
    const tasks = await db
      .select({
        id: extractionTasks.id,
        title: extractionTasks.title,
        status: extractionTasks.status,
        stdType: extractionTasks.stdType,
        sourceType: extractionTasks.sourceType,
        fileId: extractionTasks.fileId,
        ocrStatus: extractionTasks.ocrStatus,
        originalFileName: extractionTasks.originalFileName,
        errorMessage: extractionTasks.errorMessage,
        progressStage: extractionTasks.progressStage,
        progressCurrent: extractionTasks.progressCurrent,
        progressTotal: extractionTasks.progressTotal,
        createdAt: extractionTasks.createdAt,
        updatedAt: extractionTasks.updatedAt,
      })
      .from(extractionTasks)
      .where(whereClause)
      .orderBy(desc(extractionTasks.createdAt))
      .limit(pageSize)
      .offset(offset);

    // 查询总数
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)` })
      .from(extractionTasks)
      .where(whereClause);

    return successResponse({ tasks, pagination: { page, pageSize, total: count, totalPages: Math.ceil(count / pageSize) } });
  });

  fastify.get('/api/tasks/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    
    const [task, results, comparison] = await Promise.all([
      db.select().from(extractionTasks).where(eq(extractionTasks.id, id)),
      db.select().from(extractionResults).where(eq(extractionResults.taskId, id)),
      db.select().from(comparisonResults).where(eq(comparisonResults.taskId, id)),
    ]);

    if (!task[0]) {
      return reply.status(404).send(errorResponse('NOT_FOUND', 'Task not found'));
    }

    const resultsByModel = {
      model_a: results.filter(r => r.sourceModel === 'model_a').map(r => {
        try {
          return { batch_index: r.batchIndex, result: JSON.parse(r.resultJson) };
        } catch {
          return { batch_index: r.batchIndex, result: {} };
        }
      }),
      model_b: results.filter(r => r.sourceModel === 'model_b').map(r => {
        try {
          return { batch_index: r.batchIndex, result: JSON.parse(r.resultJson) };
        } catch {
          return { batch_index: r.batchIndex, result: {} };
        }
      }),
    };

    let comparisonData = null;
    if (comparison[0]) {
      try {
        comparisonData = {
          result: JSON.parse(comparison[0].resultJson),
          final: comparison[0].finalJson ? JSON.parse(comparison[0].finalJson) : null,
        };
      } catch (e) {
        logger.error('对比数据解析失败', (e as Error).message);
        comparisonData = null;
      }
    }

    // 解析合并结果
    let mergedData = null;
    if (task[0].mergedResult) {
      try {
        mergedData = JSON.parse(task[0].mergedResult);
      } catch (e) {
        logger.error('合并数据解析失败', (e as Error).message);
        mergedData = null;
      }
    }

    return successResponse({
      task: task[0],
      results: resultsByModel,
      comparison: comparisonData,
      merged: mergedData,
    });
  });

  fastify.delete('/api/tasks/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    
    await db.delete(extractionResults).where(eq(extractionResults.taskId, id));
    await db.delete(comparisonResults).where(eq(comparisonResults.taskId, id));
    await db.delete(extractionTasks).where(eq(extractionTasks.id, id));

    return reply.status(204).send();
  });

  fastify.post('/api/tasks/:id/retry', async (request, reply) => {
    const { id } = request.params as { id: string };
    
    const [task] = await db.select().from(extractionTasks).where(eq(extractionTasks.id, id));
    
    if (!task) {
      return reply.status(404).send(errorResponse('NOT_FOUND', 'Task not found'));
    }
    
    const [modelA, modelB, modelC, template, fields] = await Promise.all([
      db.select().from(modelConfigs).where(eq(modelConfigs.id, task.modelA || '')),
      db.select().from(modelConfigs).where(eq(modelConfigs.id, task.modelB || '')),
      db.select().from(modelConfigs).where(eq(modelConfigs.id, task.modelC || '')),
      db.select().from(promptTemplates).where(eq(promptTemplates.id, task.promptTemplateId || '')),
      db.select().from(fieldConfigs).where(eq(fieldConfigs.id, task.fieldConfigId || '')),
    ]);

    if (!modelA[0] || !modelB[0] || !modelC[0] || !template[0] || !fields[0]) {
      return reply.status(400).send(errorResponse('INVALID_CONFIG', 'Invalid task or configuration'));
    }

    await db.delete(extractionResults).where(eq(extractionResults.taskId, id));
    await db.delete(comparisonResults).where(eq(comparisonResults.taskId, id));
    await db.update(extractionTasks).set({ status: 'pending', updatedAt: new Date().toISOString() }).where(eq(extractionTasks.id, id));

    setTimeout(async () => {
      try {
        let fieldConfig;
        try {
          fieldConfig = JSON.parse(fields[0].fields || '[]');
        } catch (parseError) {
          logger.error('字段配置JSON解析失败', (parseError as Error).message);
          await db.update(extractionTasks).set({ status: 'error', errorMessage: '字段配置解析失败: ' + (parseError as Error).message, updatedAt: new Date().toISOString() }).where(eq(extractionTasks.id, id));
          return;
        }

        const taskStdType = task.stdType || 'material';
        
        if (taskStdType === 'test_method') {
          await runTestStandardExtraction({
            taskId: id,
            inputText: task.inputText,
            modelConfig: {
              provider: modelA[0].provider,
              apiKey: modelA[0].apiKey,
              secretKey: modelA[0].secretKey || undefined,
              baseUrl: modelA[0].baseUrl || undefined,
              modelId: modelA[0].modelId,
              maxTokens: modelA[0].maxTokens || undefined,
            },
            systemPrompt: template[0].systemPrompt,
            userPromptTemplate: template[0].userPromptTemplate,
            fieldConfig,
          });
        } else {
          await runExtraction(
            {
              id: task.id,
              title: task.title,
              inputText: task.inputText,
              modelAId: task.modelA || undefined,
              modelBId: task.modelB || undefined,
              modelCId: task.modelC || undefined,
              promptTemplateId: task.promptTemplateId || undefined,
              fieldConfigId: task.fieldConfigId || undefined,
            },
            {
              a: { provider: modelA[0].provider, apiKey: modelA[0].apiKey, secretKey: modelA[0].secretKey || undefined, baseUrl: modelA[0].baseUrl || undefined, modelId: modelA[0].modelId, maxTokens: modelA[0].maxTokens || undefined },
              b: { provider: modelB[0].provider, apiKey: modelB[0].apiKey, secretKey: modelB[0].secretKey || undefined, baseUrl: modelB[0].baseUrl || undefined, modelId: modelB[0].modelId, maxTokens: modelB[0].maxTokens || undefined },
              c: { provider: modelC[0].provider, apiKey: modelC[0].apiKey, secretKey: modelC[0].secretKey || undefined, baseUrl: modelC[0].baseUrl || undefined, modelId: modelC[0].modelId, maxTokens: modelC[0].maxTokens || undefined },
            },
            { systemPrompt: template[0].systemPrompt, userPromptTemplate: template[0].userPromptTemplate },
            { fields: fieldConfig },
            taskStdType
          );
        }
      } catch (error: any) {
        try {
          await db.update(extractionTasks).set({ status: 'error', errorMessage: error?.message || String(error), updatedAt: new Date().toISOString() }).where(eq(extractionTasks.id, id));
        } catch (dbError) {
          logger.error('更新任务状态失败', (dbError as Error).message);
        }
        logger.error('重试失败', (error as Error).message);
      }
    }, 100);

    return reply.send(successResponse({ status: 'retrying' }));
  });
}