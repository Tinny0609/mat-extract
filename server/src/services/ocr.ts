import * as path from 'path';
import * as fs from 'fs';
import OpenAI from 'openai';
import axios from 'axios';
import FormData from 'form-data';
import { db } from '../db';
import { ocrConfigs } from '../db/schema';
import { eq } from 'drizzle-orm';
import { logger } from '../utils/logger';
import { parsePaddleBlocks, type OcrBlockItem } from './ocrBlocks';

export interface OcrConfig {
  id: string;
  name: string;
  provider: 'qwen-vl' | 'paddleocr' | 'local-ocr';
  apiKey?: string;
  baseUrl?: string;
  modelId?: string;
  isPrimary: boolean;
  enabled: boolean;
}

export interface OcrPageResult {
  pageNum: number;
  text: string;
  confidence: number;
  imageWidth: number;
  imageHeight: number;
  /** 块级结构（PaddleOCR parsing_res_list），用于字段级溯源 */
  blocks?: OcrBlockItem[];
}

export interface OcrResult {
  id: string;
  filename: string;
  totalPages: number;
  processedPages: number;
  ocrProvider: string;
  pages: OcrPageResult[];
  fullText: string;
  createdAt: string;
}

export class OcrEngine {
  private providers: Record<string, OcrProvider> = {};

  constructor() {
    this.providers['paddleocr'] = new PaddleOCRCloudProvider();
    this.providers['qwen-vl'] = new QwenVLProvider();
    this.providers['local-ocr'] = new LocalOCRProvider();
  }

  async processBuffer(fileBuffer: Buffer, filename: string, configId?: string, dpi: number = 300, pages?: string): Promise<OcrResult> {
    const config = await this.getConfig(configId);
    if (!config || !config.enabled) {
      throw new Error('OCR配置无效或未启用');
    }

    const ext = path.extname(filename).toLowerCase();
    
    if (ext === '.pdf') {
      return await this.processPdf(fileBuffer, filename, config, dpi, pages);
    } else if (['.png', '.jpg', '.jpeg', '.tiff'].includes(ext)) {
      return await this.processImage(fileBuffer, filename, config);
    } else {
      throw new Error('不支持的文件格式');
    }
  }

  private async processPdf(fileBuffer: Buffer, filename: string, config: OcrConfig, dpi: number, pages?: string): Promise<OcrResult> {
    const provider = this.providers[config.provider];
    if (!provider) {
      throw new Error(`不支持的OCR提供商: ${config.provider}`);
    }

    try {
      if (config.provider === 'paddleocr') {
        return await (provider as PaddleOCRCloudProvider).recognizePdf(fileBuffer, filename, config);
      } else if (config.provider === 'local-ocr') {
        return await (provider as LocalOCRProvider).recognizePdf(fileBuffer, filename, config);
      } else {
        const images = await this.pdfToImages(fileBuffer, dpi, pages);
        return await this.processImages(images, filename, config);
      }
    } catch (error) {
      logger.error('OCR处理PDF失败', (error as Error).message);
      if (config.isPrimary && this.hasFallback(config)) {
        const fallbackConfig = await this.getFallbackConfig();
        if (fallbackConfig) {
          logger.info(`降级到备选OCR: ${fallbackConfig.provider}`);
          return await this.processPdf(fileBuffer, filename, fallbackConfig, dpi, pages);
        }
      }
      throw error;
    }
  }

  private async processImage(fileBuffer: Buffer, filename: string, config: OcrConfig): Promise<OcrResult> {
    const provider = this.providers[config.provider];
    if (!provider) {
      throw new Error(`不支持的OCR提供商: ${config.provider}`);
    }

    try {
      const tempPath = path.join(__dirname, '../../temp', filename);
      fs.mkdirSync(path.dirname(tempPath), { recursive: true });
      fs.writeFileSync(tempPath, fileBuffer);

      const result = await provider.recognize(tempPath, config);
      
      fs.unlinkSync(tempPath);
      
      return {
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        filename: filename,
        totalPages: 1,
        processedPages: 1,
        ocrProvider: config.provider,
        pages: [{
          pageNum: 1,
          text: result.text,
          confidence: result.confidence,
          imageWidth: result.width || 0,
          imageHeight: result.height || 0,
        }],
        fullText: result.text,
        createdAt: new Date().toISOString(),
      };
    } catch (error) {
      console.error(`OCR处理图片失败:`, error);
      if (config.isPrimary && this.hasFallback(config)) {
        const fallbackConfig = await this.getFallbackConfig();
        if (fallbackConfig) {
          console.log(`降级到备选OCR: ${fallbackConfig.provider}`);
          return await this.processImage(fileBuffer, filename, fallbackConfig);
        }
      }
      throw error;
    }
  }

  private async processImages(images: { path: string; pageNum: number }[], filename: string, config: OcrConfig): Promise<OcrResult> {
    const provider = this.providers[config.provider];
    if (!provider) {
      throw new Error(`不支持的OCR提供商: ${config.provider}`);
    }

    const results: OcrPageResult[] = [];

    for (const image of images) {
      try {
        const result = await provider.recognize(image.path, config);
        results.push({
          pageNum: image.pageNum,
          text: result.text,
          confidence: result.confidence,
          imageWidth: result.width || 0,
          imageHeight: result.height || 0,
        });
      } catch (error) {
        console.error(`OCR处理第${image.pageNum}页失败:`, error);
        throw error;
      } finally {
        fs.unlinkSync(image.path);
      }
    }

    return {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      filename: filename,
      totalPages: images.length,
      processedPages: results.length,
      ocrProvider: config.provider,
      pages: results,
      fullText: results.map(r => r.text).join('\n\n---\n\n'),
      createdAt: new Date().toISOString(),
    };
  }

  private async pdfToImages(fileBuffer: Buffer, dpi: number, pages?: string): Promise<{ path: string; pageNum: number }[]> {
    const tempDir = path.join(__dirname, '../../temp');
    fs.mkdirSync(tempDir, { recursive: true });

    const tempPdfPath = path.join(tempDir, `temp_${Date.now()}.pdf`);
    fs.writeFileSync(tempPdfPath, fileBuffer);

    const outputPattern = path.join(tempDir, `page-${Date.now()}-%d.png`);

    const { execFile } = require('child_process');
    
    return new Promise((resolve, reject) => {
      const args = ['-density', dpi.toString(), tempPdfPath, outputPattern];
      
      if (pages) {
        const pageRange = pages.split('-');
        args.splice(1, 0, '-f', pageRange[0], '-l', pageRange[1] || pageRange[0]);
      }

      execFile('magick', args, (error: any, stdout: any, stderr: any) => {
        fs.unlinkSync(tempPdfPath);
        
        if (error) {
          return reject(new Error(`PDF转图片失败: ${stderr || error.message}`));
        }

        const result: { path: string; pageNum: number }[] = [];
        let pageNum = 1;
        
        while (true) {
          const pagePath = path.join(tempDir, `page-${Date.now()}-${pageNum}.png`);
          if (fs.existsSync(pagePath)) {
            result.push({ path: pagePath, pageNum });
            pageNum++;
          } else {
            break;
          }
        }

        resolve(result);
      });
    });
  }

  private async getConfig(configId?: string): Promise<OcrConfig | null> {
    if (configId) {
      const result = await db.select().from(ocrConfigs).where(eq(ocrConfigs.id, configId));
      return result[0] ? this.mapConfig(result[0]) : null;
    }
    const result = await db.select().from(ocrConfigs).where(eq(ocrConfigs.isPrimary, 1));
    return result[0] ? this.mapConfig(result[0]) : null;
  }

  private async getFallbackConfig(): Promise<OcrConfig | null> {
    const result = await db.select().from(ocrConfigs)
      .where(eq(ocrConfigs.enabled, 1))
      .orderBy(ocrConfigs.isPrimary);
    
    const configs = result.map(row => this.mapConfig(row));
    const primaryConfig = configs.find(c => c.isPrimary);
    
    if (primaryConfig) {
      const fallback = configs.find(c => !c.isPrimary);
      return fallback || null;
    }
    
    return configs[0] || null;
  }

  private hasFallback(config: OcrConfig): boolean {
    return config.isPrimary;
  }

  private mapConfig(row: typeof ocrConfigs.$inferSelect): OcrConfig {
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
}

interface OcrProvider {
  recognize(imagePath: string, config: OcrConfig): Promise<{
    text: string;
    confidence: number;
    width?: number;
    height?: number;
  }>;
}

interface PdfOcrProvider extends OcrProvider {
  recognizePdf(fileBuffer: Buffer, filename: string, config: OcrConfig): Promise<OcrResult>;
}

class PaddleOCRCloudProvider implements PdfOcrProvider {
  private readonly baseUrl = 'https://paddleocr.aistudio-app.com/api/v2/ocr';
  private readonly defaultToken = process.env.PADDLEOCR_CLOUD_TOKEN || '';
  private readonly defaultModel = 'PaddleOCR-VL-1.6';

  async recognize(imagePath: string, config: OcrConfig): Promise<{ text: string; confidence: number; width?: number; height?: number }> {
    const fileBuffer = fs.readFileSync(imagePath);
    const filename = path.basename(imagePath);
    const result = await this.recognizePdf(fileBuffer, filename, config);
    
    return {
      text: result.fullText,
      confidence: result.pages.length > 0 ? result.pages[0].confidence : 0.90,
    };
  }

  async recognizePdf(fileBuffer: Buffer, filename: string, config: OcrConfig): Promise<OcrResult> {
    const token = config.apiKey || this.defaultToken;
    const modelId = config.modelId || this.defaultModel;

    const formData = new (require('form-data'))();
    formData.append('file', fileBuffer, { filename: filename });
    formData.append('model', modelId);

    console.log(`[PaddleOCR] 正在上传文件: ${filename}, 大小: ${fileBuffer.length} bytes`);
    
    const createResponse = await axios.post(`${this.baseUrl}/jobs`, formData, {
      headers: {
        ...formData.getHeaders(),
        'Authorization': `Bearer ${token}`,
      },
    });

    console.log(`[PaddleOCR] 创建任务响应:`, JSON.stringify(createResponse.data));
    
    const jobId = createResponse.data.job_id || createResponse.data.jobId || createResponse.data.id || 
                   (createResponse.data.data && (createResponse.data.data.job_id || createResponse.data.data.jobId || createResponse.data.data.id));
    
    if (!jobId) {
      throw new Error(`PaddleOCR创建任务失败: 无法获取job_id. 响应: ${JSON.stringify(createResponse.data)}`);
    }
    
    console.log(`[PaddleOCR] 任务ID: ${jobId}`);
    
    let state = 'pending';
    let jobResult: any = null;
    let retryCount = 0;
    const maxRetries = 60;
    
    while (state !== 'done' && state !== 'failed' && retryCount < maxRetries) {
      await this.sleep(2000);
      retryCount++;
      
      try {
        const statusResponse = await axios.get(`${this.baseUrl}/jobs/${jobId}`, {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        });
        
        jobResult = statusResponse.data;
        state = jobResult.data?.state || jobResult.state || 'pending';
        console.log(`[PaddleOCR] 任务状态: ${state} (重试: ${retryCount})`);
        
      } catch (error: any) {
        console.warn(`[PaddleOCR] 获取任务状态失败: ${error.message}`);
      }
    }

    if (retryCount >= maxRetries) {
      throw new Error(`PaddleOCR任务超时: 超过${maxRetries}次重试`);
    }

    if (state === 'failed') {
      throw new Error(`PaddleOCR处理失败: ${jobResult?.error || jobResult?.msg || 'Unknown error'}`);
    }

    console.log(`[PaddleOCR] 任务完成，正在获取结果...`);
    
    const resultUrl = jobResult.data?.resultUrl?.jsonUrl;
    if (!resultUrl) {
      throw new Error(`PaddleOCR处理失败: 无法获取结果URL`);
    }
    
    // 强制使用UTF-8编码获取结果，避免乱码
    const resultResponse = await axios.get(resultUrl, {
      responseType: 'arraybuffer',
    });

    console.log(`[PaddleOCR] 获取结果成功`);
    
    // 将Buffer转换为UTF-8字符串
    const resultText = Buffer.from(resultResponse.data).toString('utf8');
    
    return this.parseJsonlResult(resultText, filename);
  }

  private parseJsonlResult(resultData: any, filename: string): OcrResult {
    const pages: OcrPageResult[] = [];
    let numPages = 0;
    
    let jsonlContent = typeof resultData === 'string' ? resultData : JSON.stringify(resultData);

    // 块级结构（含页面像素尺寸与 bbox），与 markdown 逐页对齐
    const blockPages = parsePaddleBlocks(resultData);
    let blockCursor = 0;

    const lines = jsonlContent.trim().split('\n');
    
    lines.forEach((line, index) => {
      if (!line.trim()) return;
      
      try {
        const parsed = JSON.parse(line);
        const layouts = parsed.result?.layoutParsingResults || [];
        
        layouts.forEach((layout: any) => {
          const pruned = layout?.prunedResult || {};
          // 与 parsePaddleBlocks 的跳过规则保持一致，确保页序对齐
          const hasBlocks = Array.isArray(pruned.parsing_res_list) && pruned.parsing_res_list.length > 0;
          const bp = hasBlocks ? blockPages[blockCursor++] : undefined;

          const mdText = layout.markdown?.text || '';
          if (mdText && mdText.trim()) {
            pages.push({
              pageNum: pages.length + 1,
              text: mdText.replace(/\\n/g, '\n').trim(),
              confidence: 0.95,
              // 页尺寸取自 prunedResult（layout.width/height 恒为空）
              imageWidth: Number(pruned.width) || bp?.width || 0,
              imageHeight: Number(pruned.height) || bp?.height || 0,
              blocks: bp?.blocks,
            });
          }
        });
        
        if (parsed.result?.dataInfo?.numPages) {
          numPages = parsed.result.dataInfo.numPages;
        }
      } catch (error) {
        console.warn(`解析JSONL行失败: ${error}`);
      }
    });
    
    if (pages.length === 0 && jsonlContent.length > 0) {
      try {
        const parsed = JSON.parse(jsonlContent);
        if (parsed.result?.markdown?.text) {
          pages.push({
            pageNum: 1,
            text: parsed.result.markdown.text.replace(/\\n/g, '\n').trim(),
            confidence: 0.95,
            imageWidth: 0,
            imageHeight: 0,
          });
        }
      } catch {
        pages.push({
          pageNum: 1,
          text: jsonlContent.substring(0, 5000),
          confidence: 0.95,
          imageWidth: 0,
          imageHeight: 0,
        });
      }
    }

    return {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      filename: filename,
      totalPages: numPages || pages.length || 1,
      processedPages: pages.length,
      ocrProvider: 'paddleocr-cloud',
      pages: pages,
      fullText: pages.map(p => p.text).join('\n\n---\n\n'),
      createdAt: new Date().toISOString(),
    };
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

class QwenVLProvider implements OcrProvider {
  async recognize(imagePath: string, config: OcrConfig): Promise<{ text: string; confidence: number; width?: number; height?: number }> {
    const imageBuffer = fs.readFileSync(imagePath);
    const base64 = imageBuffer.toString('base64');
    const mimeType = 'image/png';

    const client = new OpenAI({
      apiKey: config.apiKey!,
      baseURL: config.baseUrl || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    });

    const response = await client.chat.completions.create({
      model: config.modelId || 'qwen-vl-max',
      messages: [{
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}` } },
          { type: 'text', text: '请识别这张图片中的所有文字内容，包括表格中的文字。保持原有的段落和表格结构，用markdown格式输出。' }
        ],
      }],
      temperature: 0.1,
    });

    return {
      text: response.choices[0].message.content || '',
      confidence: 0.95,
    };
  }
}

class LocalOCRProvider implements OcrProvider {
  private readonly defaultBaseUrl = 'http://localhost:8868';
  private readonly defaultModel = 'deepseek-ocr2';

  async recognize(imagePath: string, config: OcrConfig): Promise<{ text: string; confidence: number; width?: number; height?: number }> {
    const fileBuffer = fs.readFileSync(imagePath);
    const filename = path.basename(imagePath);
    
    const baseUrl = config.baseUrl || this.defaultBaseUrl;
    const model = config.modelId || this.defaultModel;

    const formData = new FormData();
    formData.append('file', fileBuffer, filename);
    formData.append('model', model);
    formData.append('lang', 'ch');

    logger.info(`[LocalOCR] 正在上传图片: ${filename}, 大小: ${fileBuffer.length} bytes, model: ${model}`);

    try {
      const response = await axios.post(`${baseUrl}/ocr/image`, formData, {
        headers: {
          ...formData.getHeaders(),
        },
        timeout: 60000,
      });

      logger.info(`[LocalOCR] 图片识别成功`);

      const resultText = response.data?.text || response.data?.result?.text || '';
      const confidence = response.data?.confidence || 0.95;

      return {
        text: resultText,
        confidence: confidence,
        width: response.data?.width || 0,
        height: response.data?.height || 0,
      };
    } catch (error: any) {
      logger.error(`[LocalOCR] 图片识别失败: ${error.message}`);
      throw new Error(`本地OCR服务失败: ${error.message}`);
    }
  }

  async recognizePdf(fileBuffer: Buffer, filename: string, config: OcrConfig): Promise<OcrResult> {
    const baseUrl = config.baseUrl || this.defaultBaseUrl;
    const model = config.modelId || this.defaultModel;

    const formData = new FormData();
    formData.append('file', fileBuffer, filename);
    formData.append('model', model);
    formData.append('dpi', '300');

    logger.info(`[LocalOCR] 正在上传PDF: ${filename}, 大小: ${fileBuffer.length} bytes, model: ${model}`);

    try {
      const response = await axios.post(`${baseUrl}/ocr/pdf`, formData, {
        headers: {
          ...formData.getHeaders(),
        },
        timeout: 120000,
      });

      logger.info(`[LocalOCR] PDF识别成功`);

      const pages = response.data?.pages || [];
      const fullText = response.data?.full_text || response.data?.fullText || '';

      const ocrPages: OcrPageResult[] = pages.map((page: any, index: number) => ({
        pageNum: page.page_num || page.pageNum || index + 1,
        text: page.text || '',
        confidence: page.confidence || 0.95,
        imageWidth: page.width || 0,
        imageHeight: page.height || 0,
      }));

      if (ocrPages.length === 0 && fullText) {
        ocrPages.push({
          pageNum: 1,
          text: fullText,
          confidence: 0.95,
          imageWidth: 0,
          imageHeight: 0,
        });
      }

      return {
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        filename: filename,
        totalPages: response.data?.total_pages || ocrPages.length || 1,
        processedPages: ocrPages.length,
        ocrProvider: `local-ocr-${model}`,
        pages: ocrPages,
        fullText: fullText || ocrPages.map(p => p.text).join('\n\n---\n\n'),
        createdAt: new Date().toISOString(),
      };
    } catch (error: any) {
      logger.error(`[LocalOCR] PDF识别失败: ${error.message}`);
      throw new Error(`本地OCR服务失败: ${error.message}`);
    }
  }
}

export const ocrEngine = new OcrEngine();