/**
 * 术语库路由
 * GET  /api/terms            列表/检索
 * POST /api/terms            单条新增（NER 结果写入）
 * GET  /api/terms/:id/relations  术语关系查询
 */

import { FastifyInstance } from 'fastify';
import { listTerms, createTerm, getTermRelations } from '../services/termService';
import { successResponse, errorResponse } from '../utils/apiResponse';

export async function termRoutes(fastify: FastifyInstance) {
  fastify.get('/api/terms', async (request) => {
    const query = request.query as {
      page?: string;
      pageSize?: string;
      term?: string;
      category?: string;
      subcategory?: string;
      hasEnglish?: string;
    };

    const result = await listTerms({
      page: query.page ? parseInt(query.page, 10) : undefined,
      pageSize: query.pageSize ? parseInt(query.pageSize, 10) : undefined,
      term: query.term,
      category: query.category,
      subcategory: query.subcategory,
      hasEnglish: query.hasEnglish === 'true' || query.hasEnglish === '1',
    });

    return successResponse(result.data, result.meta);
  });

  fastify.post('/api/terms', async (request, reply) => {
    const body = request.body as {
      term: string;
      englishName?: string;
      aliases?: string[];
      definition?: string;
      category?: string;
      subcategory?: string;
      confidence?: string;
      source?: string;
    };

    if (!body.term || !body.term.trim()) {
      return reply.status(400).send(errorResponse('VALIDATION_ERROR', 'term 不能为空'));
    }

    const result = await createTerm(body);

    if (result.conflict) {
      return reply.status(409).send(errorResponse('CONFLICT', '术语已存在'));
    }

    return reply.status(201).send(successResponse({ id: result.id }));
  });

  fastify.get('/api/terms/:id/relations', async (request) => {
    const { id } = request.params as { id: string };
    const relations = await getTermRelations(id);
    return successResponse(relations);
  });
}
