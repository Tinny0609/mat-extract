/**
 * 资料类型知识结构预设路由
 *
 * GET    /api/presets          列表
 * POST   /api/presets          新增
 * GET    /api/presets/:type    按 presetType 查询（含解析后的章节规则与 stage 提示词）
 * PUT    /api/presets/:id      更新
 */

import { FastifyInstance } from 'fastify';
import { listPresets, getPresetByType, createPreset, updatePreset } from '../services/presetService';
import { successResponse, errorResponse } from '../utils/apiResponse';

export async function presetRoutes(fastify: FastifyInstance) {
  fastify.get('/api/presets', async (request) => {
    const query = request.query as { enabled?: string };
    const presets = await listPresets(query.enabled === 'true' || query.enabled === '1');
    return successResponse(presets, { total: presets.length });
  });

  fastify.post('/api/presets', async (request, reply) => {
    const body = request.body as {
      presetType: string;
      name: string;
      chapterRulesJson?: string;
      promptTemplate?: string;
      zoneMappingJson?: string;
      enabled?: number;
    };

    if (!body.presetType || !body.name) {
      return reply.status(400).send(errorResponse('VALIDATION_ERROR', 'presetType 与 name 不能为空'));
    }

    const result = await createPreset(body);
    if (result.conflict) {
      return reply.status(409).send(errorResponse('CONFLICT', '该 presetType 已存在'));
    }
    return reply.status(201).send(successResponse({ id: result.id }));
  });

  fastify.get('/api/presets/:type', async (request, reply) => {
    const { type } = request.params as { type: string };
    const preset = await getPresetByType(type);
    if (!preset) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '预设不存在'));
    }
    return successResponse(preset);
  });

  fastify.put('/api/presets/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as {
      name?: string;
      chapterRulesJson?: string;
      promptTemplate?: string;
      zoneMappingJson?: string;
      enabled?: number;
    };
    const ok = await updatePreset(id, body);
    if (!ok) {
      return reply.status(404).send(errorResponse('NOT_FOUND', '预设不存在'));
    }
    return reply.send(successResponse({ success: true }));
  });
}