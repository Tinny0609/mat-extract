import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { ocrConfigs } from '../db/schema';
import { eq } from 'drizzle-orm';
import { ocrEngine, OcrConfig } from '../services/ocr';
import { v4 as uuidv4 } from 'uuid';
import * as path from 'path';
import * as fs from 'fs';

export async function ocrRoutes(fastify: FastifyInstance) {
  fastify.get('/api/ocr/configs', async () => {
    const configs = await db.select().from(ocrConfigs);
    return { configs: configs.map(mapConfig) };
  });

  fastify.post('/api/ocr/configs', async (request, reply) => {
    const body = request.body as {
      name: string;
      provider: string;
      api_key?: string;
      base_url?: string;
      model_id?: string;
      is_primary?: boolean;
      enabled?: boolean;
    };

    const configId = uuidv4();
    await db.insert(ocrConfigs).values({
      id: configId,
      name: body.name,
      provider: body.provider,
      apiKey: body.api_key,
      baseUrl: body.base_url,
      modelId: body.model_id,
      isPrimary: body.is_primary ? 1 : 0,
      enabled: body.enabled ? 1 : 1,
    });

    return reply.status(201).send({ id: configId });
  });

  fastify.put('/api/ocr/configs/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as {
      name?: string;
      provider?: string;
      api_key?: string;
      base_url?: string;
      model_id?: string;
      is_primary?: boolean;
      enabled?: boolean;
    };

    const updateData: Record<string, unknown> = {};
    if (body.name !== undefined) updateData.name = body.name;
    if (body.provider !== undefined) updateData.provider = body.provider;
    if (body.api_key !== undefined) updateData.apiKey = body.api_key;
    if (body.base_url !== undefined) updateData.baseUrl = body.base_url;
    if (body.model_id !== undefined) updateData.modelId = body.model_id;
    if (body.is_primary !== undefined) updateData.isPrimary = body.is_primary ? 1 : 0;
    if (body.enabled !== undefined) updateData.enabled = body.enabled ? 1 : 0;
    updateData.updatedAt = new Date().toISOString();

    await db.update(ocrConfigs).set(updateData).where(eq(ocrConfigs.id, id));
    return reply.send({ status: 'success' });
  });

  fastify.delete('/api/ocr/configs/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    await db.delete(ocrConfigs).where(eq(ocrConfigs.id, id));
    return reply.status(204).send();
  });

  fastify.post('/api/ocr/configs/:id/test', async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await db.select().from(ocrConfigs).where(eq(ocrConfigs.id, id));
    
    if (!result[0]) {
      return reply.status(404).send({ error: 'OCR配置不存在' });
    }

    const config = mapConfig(result[0]);
    try {
      if (config.provider === 'qwen-vl') {
        await testQwenVL(config);
      } else if (config.provider === 'paddleocr') {
        await testPaddleOCR(config);
      } else if (config.provider === 'local-ocr') {
        await testLocalOCR(config);
      }
      return reply.send({ success: true, message: '连通性测试通过' });
    } catch (error) {
      return reply.status(500).send({ success: false, message: (error as Error).message });
    }
  });

  fastify.post('/api/ocr/process', async (request, reply) => {
    const data: Record<string, Buffer | string> = {};
    let fileBuffer: Buffer | null = null;
    let uploadedFilename: string | null = null;

    return new Promise((resolve, reject) => {
      request.multipart((fieldName, file, name) => {
        const buffers: Buffer[] = [];
        file.on('data', (chunk) => buffers.push(chunk));
        file.on('end', () => {
          if (fieldName === 'file') {
            fileBuffer = Buffer.concat(buffers);
            uploadedFilename = name || 'uploaded_file';
          } else {
            data[fieldName] = Buffer.concat(buffers).toString();
          }
        });
      }, async (err) => {
        if (err) {
          reject(err);
          return;
        }

        if (!fileBuffer || !uploadedFilename) {
          resolve(reply.status(400).send({ error: '请上传文件' }));
          return;
        }

        const ocrConfigId = (data['ocr_config_id'] as string) || undefined;
        const dpi = parseInt(data['dpi'] as string) || 300;
        const pages = data['pages'] as string | undefined;

        try {
          const result = await ocrEngine.processBuffer(fileBuffer, uploadedFilename, ocrConfigId, dpi, pages);
          resolve(reply.send({ success: true, data: result }));
        } catch (error) {
          reject(error);
        }
      });
    });
  });

  function mapConfig(row: typeof ocrConfigs.$inferSelect): OcrConfig {
    return {
      id: row.id,
      name: row.name,
      provider: row.provider as 'qwen-vl' | 'paddleocr' | 'local-ocr',
      apiKey: row.apiKey || undefined,
      baseUrl: row.baseUrl || undefined,
      modelId: row.modelId || undefined,
      isPrimary: row.isPrimary === 1,
      enabled: row.enabled === 1,
    };
  }

  async function testQwenVL(config: OcrConfig): Promise<void> {
    if (!config.apiKey) {
      throw new Error('缺少API Key');
    }
    const OpenAI = require('openai');
    const client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseUrl || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    });
    await client.chat.completions.create({
      model: config.modelId || 'qwen-vl-max',
      messages: [{ role: 'user', content: '测试连通性' }],
    });
  }

  async function testPaddleOCR(config: OcrConfig): Promise<void> {
    const axios = require('axios');
    const baseUrl = config.baseUrl || 'https://paddleocr.aistudio-app.com/api/v2/ocr';
    const token = config.apiKey || process.env.PADDLEOCR_CLOUD_TOKEN || '';
    
    try {
      const response = await axios.get(`${baseUrl}/jobs`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      if (response.status !== 200) {
        throw new Error('PaddleOCR Cloud API连接失败');
      }
    } catch (error: any) {
      throw new Error(`PaddleOCR Cloud API不可用: ${error.response?.data?.message || error.message}`);
    }
  }

  async function testLocalOCR(config: OcrConfig): Promise<void> {
    const axios = require('axios');
    const baseUrl = config.baseUrl || 'http://localhost:8868';
    
    try {
      const response = await axios.get(`${baseUrl}/health`, {
        timeout: 5000,
      });
      if (response.status !== 200) {
        throw new Error('本地OCR服务连接失败');
      }
    } catch (error: any) {
      throw new Error(`本地OCR服务不可用: ${error.message}。请确认服务已启动: conda run -n deepseek-ocr2 python D:\\TRAE\\ocr-service\\main.py`);
    }
  }
}
