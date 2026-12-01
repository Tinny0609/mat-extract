import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import * as path from 'path';
import * as fs from 'fs';
import { db } from './db';
import { extractionTasks, modelConfigs, promptTemplates, fieldConfigs } from './db/schema';
import { eq, inArray } from 'drizzle-orm';
import { runExtraction, ExtractionTask, PromptTemplate, FieldConfig } from './services/extractor';
import { ModelConfig } from './services/llm';
import { logger } from './utils/logger';
import { knowledgeBase } from './services/knowledgeBase';
import { initDb } from './db/init-db';
import { initFieldAliasKnowledgeBase } from './db/init-field-aliases';
import { setFieldAliases } from './utils/fieldNormalization';

process.on('unhandledRejection', (reason: any, promise: Promise<any>) => {
  logger.error('Unhandled Promise Rejection:', reason?.message || reason);
  logger.error('Promise stack:', promise?.toString?.() || 'N/A');
});

process.on('uncaughtException', (error: Error) => {
  logger.error('Uncaught Exception:', error.message);
  logger.error('Stack:', error.stack);
});

import { taskRoutes } from './routes/tasks';
import { batchTaskRoutes, resumeOcrTasks } from './routes/tasksBatch';
import { promptRoutes } from './routes/prompts';
import { fieldRoutes } from './routes/fields';
import { modelRoutes } from './routes/models';
import { exportRoutes } from './routes/export';
import { testStandardExportRoutes } from './routes/testStandardExport';
import { ocrRoutes } from './routes/ocr';
import { fileRoutes } from './routes/files';
import { imageRoutes } from './routes/images';
import { recordsRoutes } from './routes/records';
import { datasetsRoutes } from './routes/datasets';
import { knowledgeRoutes } from './routes/knowledge';
import { tagsRoutes } from './routes/tags';
import { projectsRoutes } from './routes/projects';
import { termRoutes } from './routes/terms';
import { presetRoutes } from './routes/presets';
import { preChainRoutes } from './routes/preChains';
import { traceRoutes } from './routes/traces';
import { jevRoutes } from './routes/jevs';
import { authRoutes } from './routes/auth';
import { usersRoutes } from './routes/users';
import {
  ensureAdmin,
  purgeExpiredSessions,
  verifyApiKey,
  getSessionUser,
  parseCookies,
  SESSION_COOKIE,
  apiKeyEnabled,
} from './services/auth';

const fastify = Fastify({ logger: true });

fastify.register(cors, {
  origin: true,
  credentials: true,
});

fastify.register(multipart, {
  limits: {
    fileSize: 500 * 1024 * 1024,
    files: 50,
  },
  attachFieldsToBody: false,
});

// ===== 生产环境静态托管前端（Docker/单容器部署）=====
// 前端构建产物位于 client/dist，与后端 dist 同级
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(path.join(clientDist, 'index.html'))) {
  fastify.register(fastifyStatic, {
    root: clientDist,
    prefix: '/',
    wildcard: false,
  });
  // SPA 路由回退：非 /api 的未命中请求统一返回 index.html
  fastify.setNotFoundHandler((req, reply) => {
    if (req.raw.url && req.raw.url.startsWith('/api')) {
      reply.code(404).send({ error: 'Not Found', url: req.raw.url });
      return;
    }
    reply.sendFile('index.html');
  });
  logger.info(`前端静态资源已启用: ${clientDist}`);
}

// 允许 Content-Type: application/json 但空 body 的请求（部分 HTTP 客户端在 DELETE/POST 无参时会这样发）
fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
  const raw = typeof body === 'string' ? body.trim() : '';
  if (!raw) return done(null, {});
  try {
    done(null, JSON.parse(raw));
  } catch (err: any) {
    err.statusCode = 400;
    done(err, undefined);
  }
});

// ===== 全局鉴权守卫 =====
// 规则：所有 /api/* 默认需要认证；登录/登出/健康检查放行。
// 认证方式二选一：
//   1) 浏览器会话：HttpOnly Cookie（mx_session）
//   2) 机器通道：请求头 X-API-Key（在 .env 的 API_KEYS 中配置）
const PUBLIC_API_PREFIXES = ['/api/auth/login', '/api/auth/logout', '/api/health'];

fastify.addHook('onRequest', async (request, reply) => {
  const url = (request.raw.url || '').split('?')[0];

  // 非 API 请求（前端静态资源等）不拦截
  if (!url.startsWith('/api')) return;
  // CORS 预检放行
  if (request.method === 'OPTIONS') return;
  // 公开接口放行
  if (PUBLIC_API_PREFIXES.some(p => url === p || url.startsWith(p + '/'))) return;

  // 1) API Key 机器通道
  const apiKey = request.headers['x-api-key'];
  if (typeof apiKey === 'string' && verifyApiKey(apiKey)) {
    (request as any).authUser = {
      id: 'apikey',
      username: 'machine',
      displayName: '机器通道',
      role: 'service',
      status: 1,
      mustChangePassword: 0,
      via: 'apikey',
    };
    return;
  }

  // 2) 会话 Cookie
  const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
  const user = token ? getSessionUser(token) : null;
  if (!user) {
    return reply.code(401).send({
      success: false,
      error: 'UNAUTHENTICATED',
      message: '未登录或会话已过期，请重新登录',
    });
  }
  (request as any).authUser = { ...user, via: 'session' };
});

fastify.register(taskRoutes);
fastify.register(batchTaskRoutes);
fastify.register(promptRoutes);
fastify.register(fieldRoutes);
fastify.register(modelRoutes);
fastify.register(exportRoutes);
fastify.register(testStandardExportRoutes);
fastify.register(ocrRoutes);
fastify.register(fileRoutes);
fastify.register(imageRoutes);
fastify.register(recordsRoutes);
fastify.register(datasetsRoutes);
fastify.register(knowledgeRoutes);
fastify.register(tagsRoutes);
fastify.register(projectsRoutes);
fastify.register(termRoutes);
fastify.register(presetRoutes);
fastify.register(preChainRoutes);
fastify.register(traceRoutes);
fastify.register(jevRoutes);
fastify.register(authRoutes);
fastify.register(usersRoutes);

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3001;

/**
 * 启动时恢复未完成状态任务：
 * 进程重启后，之前未完成的异步提取任务将被重新执行。
 * 同时恢复 pending（从未启动）和 extracting（进程重启时中断）状态的任务。
 */
async function restorePendingTasks(): Promise<void> {
  try {
    const pending = await db
      .select()
      .from(extractionTasks)
      .where(inArray(extractionTasks.status, ['pending', 'extracting']));

    if (pending.length === 0) {
      return;
    }

    // 将 extracting 状态的任务重置为 pending，并清除旧的进度信息
    const extractingTasks = pending.filter((t) => t.status === 'extracting');
    if (extractingTasks.length > 0) {
      logger.info(`发现 ${extractingTasks.length} 个 extracting 状态的卡死任务，重置为 pending`);
      for (const t of extractingTasks) {
        await db.update(extractionTasks).set({
          status: 'pending',
          progressStage: null,
          progressCurrent: 0,
          progressTotal: 0,
          updatedAt: new Date().toISOString(),
        }).where(eq(extractionTasks.id, t.id));
      }
    }

    logger.info(`恢复未完成任务中，任务数=${pending.length}`);

    for (const task of pending) {
      try {
        const [modelA, modelB, modelC, template, fields] = await Promise.all([
          db.select().from(modelConfigs).where(eq(modelConfigs.id, task.modelA || '')),
          db.select().from(modelConfigs).where(eq(modelConfigs.id, task.modelB || '')),
          db.select().from(modelConfigs).where(eq(modelConfigs.id, task.modelC || '')),
          db.select().from(promptTemplates).where(eq(promptTemplates.id, task.promptTemplateId || '')),
          db.select().from(fieldConfigs).where(eq(fieldConfigs.id, task.fieldConfigId || '')),
        ]);

        if (!modelA[0] || !modelB[0] || !modelC[0] || !template[0] || !fields[0]) {
          await db.update(extractionTasks).set({
            status: 'error',
            errorMessage: '配置缺失，恢复失败',
          }).where(eq(extractionTasks.id, task.id));
          continue;
        }

        // 注意：此处与 tasks.ts 中的 retry 保持一致
        const extractionTask: ExtractionTask = {
          id: task.id,
          title: task.title || '',
          inputText: task.inputText || '',
          modelAId: task.modelA || '',
          modelBId: task.modelB || '',
          modelCId: task.modelC || '',
          promptTemplateId: task.promptTemplateId || undefined,
          fieldConfigId: task.fieldConfigId || undefined,
        };

        // 空文本的任务跳过恢复（OCR还没完成，等OCR worker处理）
        if (!extractionTask.inputText || extractionTask.inputText.trim().length === 0) {
          logger.warn(`跳过恢复任务 ${task.id}: 输入文本为空，等待OCR处理`);
          continue;
        }

        const modelConfigsObj: { a: ModelConfig; b: ModelConfig; c: ModelConfig } = {
          a: { provider: modelA[0].provider, apiKey: modelA[0].apiKey, secretKey: modelA[0].secretKey || undefined, baseUrl: modelA[0].baseUrl || undefined, modelId: modelA[0].modelId, maxTokens: modelA[0].maxTokens || undefined },
          b: { provider: modelB[0].provider, apiKey: modelB[0].apiKey, secretKey: modelB[0].secretKey || undefined, baseUrl: modelB[0].baseUrl || undefined, modelId: modelB[0].modelId, maxTokens: modelB[0].maxTokens || undefined },
          c: { provider: modelC[0].provider, apiKey: modelC[0].apiKey, secretKey: modelC[0].secretKey || undefined, baseUrl: modelC[0].baseUrl || undefined, modelId: modelC[0].modelId, maxTokens: modelC[0].maxTokens || undefined },
        };

        const promptTemplateObj: PromptTemplate = {
          systemPrompt: template[0].systemPrompt,
          userPromptTemplate: template[0].userPromptTemplate,
        };

        const fieldConfigObj: FieldConfig = {
          fields: (() => { try { return JSON.parse(fields[0].fields || '[]'); } catch { return []; } })(),
        };

        // 异步调用，不阻塞启动进程
        (async () => {
          try {
            await runExtraction(extractionTask, modelConfigsObj, promptTemplateObj, fieldConfigObj, task.stdType);
          } catch (err: any) {
              logger.error(`恢复任务 ${task.id} 失败`, (err as Error)?.message || err);
              await db.update(extractionTasks).set({
                status: 'error',
                errorMessage: err?.message || String(err),
                updatedAt: new Date().toISOString(),
              }).where(eq(extractionTasks.id, task.id));
            }
          })();
        } catch (innerErr: any) {
          logger.error(`恢复任务 ${task.id} 配置加载失败`, (innerErr as Error)?.message || innerErr);
        }
      }
    } catch (outerErr: any) {
      logger.error('扫描待处理任务失败', (outerErr as Error)?.message || outerErr);
    }

    try {
      const ocrResumed = await resumeOcrTasks();
      if (ocrResumed > 0) {
        logger.info(`OCR任务恢复完成: ${ocrResumed} 个任务已加入OCR队列`);
      }
    } catch (ocrErr: any) {
      logger.error('恢复OCR任务失败', (ocrErr as Error)?.message || ocrErr);
    }
}

async function main() {
  try {
    // 初始化数据库表结构（确保 knowledge_entries 等表存在）
    await initDb();
    logger.info('数据库表结构初始化完成');

    // 初始化账号体系：无管理员时按 .env 或随机口令创建
    ensureAdmin();
    const purged = purgeExpiredSessions();
    logger.info(`[auth] 会话清理完成${purged ? `，清理过期会话 ${purged} 条` : ''}`);
    logger.info(`[auth] 认证已启用：Cookie 会话${apiKeyEnabled() ? ' + X-API-Key 机器通道' : ''}`);

    // 初始化知识库
    await knowledgeBase.init();
    logger.info('知识库服务初始化完成');

    // 初始化字段别名知识库条目（如果不存在）
    const aliasInit = await initFieldAliasKnowledgeBase();
    if (aliasInit.initialized) {
      logger.info(`字段别名知识库初始化完成: ${aliasInit.totalCanonical} 个标准字段, ${aliasInit.totalAliases} 个别名`);
      // 重新加载知识库缓存，确保新添加的别名生效
      await knowledgeBase.init();
      // 同步到 fieldNormalization 模块
      const allAliases = knowledgeBase.getAllFieldAliases();
      const flatAliases: Array<{ alias: string; canonical: string }> = [];
      for (const a of allAliases) {
        for (const alias of a.aliases) {
          flatAliases.push({ alias, canonical: a.canonical });
        }
      }
      setFieldAliases(flatAliases);
      logger.info(`字段别名已同步到归一化模块: ${flatAliases.length} 个`);
    }

    await fastify.listen({ port: PORT, host: '0.0.0.0' });
    logger.info(`Server running on http://0.0.0.0:${PORT}`);
    // 服务启动后异步恢复 pending 任务
    restorePendingTasks();
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
}

main();