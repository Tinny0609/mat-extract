import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { extractionTasks, extractionResults, comparisonResults, promptTemplates, fieldConfigs, modelConfigs, uploadedFiles } from '../db/schema';
import { v4 as uuidv4 } from 'uuid';
import { runExtraction } from '../services/extractor';
import { runTestStandardExtraction } from '../services/testStandardService';
import { extractTextFromFile, isTextFile } from '../services/textExtractor';
import { saveExtractedImages } from '../services/imageExtractor';
import { parsePaddleBlocks, saveOcrBlocks, saveOcrPages, type OcrPageBlocks } from '../services/ocrBlocks';
import { eq, inArray, and, notInArray } from 'drizzle-orm';
import * as fs from 'fs';
import * as path from 'path';
import axios from 'axios';
import { logger } from '../utils/logger';
import FormData from 'form-data';
import { PDFParse } from 'pdf-parse';
import * as https from 'https';
import * as http from 'http';

// ========== OCR/文本提取异步处理队列 ==========
interface OcrQueueItem {
  taskId: string;
  allImages: Map<string, Buffer>;
  modelConfigs: { a: any; b: any; c: any };
  template: any;
  fields: any;
  stdType: string;
}

const ocrProcessingQueue: OcrQueueItem[] = [];
const queuedTaskIds = new Set<string>();
let ocrWorkerRunning = false;
const OCR_CONCURRENCY = 8;
let activeOcrWorkers = 0;

async function processOcrTaskInBackground(
  taskId: string,
  fileRecord: typeof uploadedFiles.$inferSelect,
  allImages: Map<string, Buffer>,
  modelConfigs: { a: any; b: any; c: any },
  template: any,
  fields: any,
  stdType: string
) {
  if (queuedTaskIds.has(taskId)) {
    logger.debug(`[OCRWorker] 任务已在队列中，跳过: ${taskId}`);
    return;
  }
  
  queuedTaskIds.add(taskId);
  ocrProcessingQueue.push({ taskId, allImages, modelConfigs, template, fields, stdType });

  if (!ocrWorkerRunning) {
    ocrWorkerRunning = true;
    runOcrWorkerConcurrent();
  }
}

async function runOcrWorkerConcurrent() {
  const processNext = async (): Promise<void> => {
    let item: OcrQueueItem | undefined;
    let shouldStart = false;
    
    do {
      shouldStart = activeOcrWorkers < OCR_CONCURRENCY;
      if (!shouldStart) return;
      
      item = ocrProcessingQueue.shift();
      if (!item) return;
      
      if (activeOcrWorkers >= OCR_CONCURRENCY) {
        ocrProcessingQueue.unshift(item);
        return;
      }
    } while (!shouldStart);
    
    activeOcrWorkers++;
    try {
      await processOcrItem(item);
    } catch (err) {
      logger.error(`[OCRWorker] 并发处理异常`, (err as Error).message);
    } finally {
      activeOcrWorkers--;
      queuedTaskIds.delete(item!.taskId);
    }
  };
  
  while (ocrProcessingQueue.length > 0 || activeOcrWorkers > 0) {
    const pendingCount = Math.min(OCR_CONCURRENCY - activeOcrWorkers, ocrProcessingQueue.length);
    const promises: Promise<void>[] = [];
    for (let i = 0; i < pendingCount; i++) {
      promises.push(processNext());
    }
    
    if (promises.length > 0) {
      await Promise.race([
        ...promises,
        new Promise(resolve => setTimeout(resolve, 1000)),
      ]);
    } else if (activeOcrWorkers > 0) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  ocrWorkerRunning = false;
}

async function processOcrItem(item: OcrQueueItem) {
    const { taskId, allImages, modelConfigs, template, fields, stdType } = item;

    try {
      const taskResult = await db.select().from(extractionTasks).where(eq(extractionTasks.id, taskId));
      if (!taskResult[0]) {
        logger.warn(`[OCRWorker] 任务不存在: ${taskId}`);
        return;
      }
      const task = taskResult[0];

      const fileResult = await db.select().from(uploadedFiles).where(eq(uploadedFiles.id, task.fileId!));
      if (!fileResult[0]) {
        logger.warn(`[OCRWorker] 文件不存在: ${task.fileId}`);
        await db.update(extractionTasks).set({
          status: 'error',
          ocrStatus: 'failed',
          errorMessage: '文件不存在',
          updatedAt: new Date().toISOString(),
        }).where(eq(extractionTasks.id, taskId));
        return;
      }
      const fileRecord = fileResult[0];

      await db.update(extractionTasks).set({
        ocrStatus: 'processing',
        updatedAt: new Date().toISOString(),
      }).where(eq(extractionTasks.id, taskId));

      let inputText = '';
      let ocrText = '';
      let ocrStatus: 'pending' | 'processing' | 'done' | 'failed' | 'skipped' = 'done';
      let ocrProvider: string | undefined;
      let errorMessage: string | undefined;

      try {
        const fileBuffer = fs.readFileSync(fileRecord.filePath);
        const fileName = fileRecord.fileName.toLowerCase();

        if (isTextFile(fileRecord.fileName)) {
          const textResult = await extractTextFromFile(fileRecord.filePath, fileRecord.fileName);
          
          if (textResult.success) {
            inputText = textResult.text;
            
            if (fileName.endsWith('.md') && allImages.size > 0) {
              inputText = processMdImagePaths(inputText, allImages);
              ocrProvider = 'md-file-with-images';
              
              // 保存提取的图片到数据库
              try {
                const savedImageIds = await saveExtractedImages(
                  taskId,
                  fileRecord.id,
                  allImages,
                  inputText
                );
                logger.info(`[OCRWorker] 保存了 ${savedImageIds.length} 张提取图片, taskId: ${taskId}`);
              } catch (imgErr) {
                logger.warn(`[OCRWorker] 保存提取图片失败`, (imgErr as Error).message);
              }
            } else {
              ocrProvider = `${textResult.format}-file`;
            }
            
            ocrStatus = 'done';
            logger.info(`[OCRWorker] 文本文件提取成功 ${fileRecord.fileName}, format: ${textResult.format}, text length: ${inputText.length}`);
          } else {
            ocrStatus = 'failed';
            errorMessage = textResult.error;
            inputText = '';
            logger.error(`[OCRWorker] 文本文件提取失败 ${fileRecord.fileName}, error: ${textResult.error}`);
          }
        }
        else if (fileName.endsWith('.pdf') || fileName.endsWith('.png') || fileName.endsWith('.jpg') || fileName.endsWith('.jpeg') || fileName.endsWith('.tiff')) {
          try {
            const ocrRes = await processWithPaddleOCR(fileBuffer, fileRecord.fileName);
            ocrText = ocrRes.text;
            inputText = ocrText;
            ocrStatus = 'done';
            ocrProvider = 'paddleocr-cloud';
            logger.info(`[OCRWorker] PaddleOCR succeeded for ${fileRecord.fileName}, text length: ${ocrText.length}`);

            // 块级数据 + 页图落盘（字段级溯源基础）；失败不影响提取主流程
            try {
              await saveOcrBlocks({ taskId, fileId: fileRecord.id, pages: ocrRes.pages });
              await saveOcrPages({ taskId, fileId: fileRecord.id, pages: ocrRes.pages });
            } catch (blockErr) {
              logger.warn(`[OCRWorker] 溯源数据落库失败 ${fileRecord.fileName}`, (blockErr as Error).message);
            }
          } catch (ocrError) {
            logger.warn(`[OCRWorker] OCR failed for ${fileRecord.fileName}, falling back to pdf-parse`, (ocrError as Error).message);
            
            if (fileName.endsWith('.pdf')) {
              try {
                const pdfText = await extractPdfText(fileBuffer);
                inputText = pdfText || '';
                ocrStatus = 'done';
                ocrProvider = 'pdf-parse';
                logger.info(`[OCRWorker] PDF 文本提取成功 ${fileRecord.fileName}, text length: ${inputText.length}`);
              } catch (pdfError) {
                ocrStatus = 'failed';
                errorMessage = 'OCR处理失败';
                inputText = '';
                logger.error(`[OCRWorker] PDF 文本提取失败 ${fileRecord.fileName}`, (pdfError as Error).message);
              }
            } else {
              ocrStatus = 'failed';
              errorMessage = 'OCR处理失败';
              inputText = '';
            }
          }
        } else {
          ocrStatus = 'skipped';
          ocrProvider = 'raw-text';
          inputText = fileBuffer.toString('utf-8');
        }
      } catch (error) {
        logger.error(`[OCRWorker] Failed to process file ${fileRecord.fileName}`, (error as Error).message);
        ocrStatus = 'failed';
        errorMessage = '文件处理失败';
        inputText = '';
      }

      await db.update(extractionTasks).set({
        inputText,
        ocrStatus,
        ocrText,
        ocrProvider,
        status: ocrStatus === 'failed' ? 'error' : 'pending',
        errorMessage,
        updatedAt: new Date().toISOString(),
      }).where(eq(extractionTasks.id, taskId));

      if (ocrStatus !== 'failed') {
        setTimeout(async () => {
          try {
            if (stdType === 'test_method') {
              await runTestStandardExtraction({
                taskId,
                inputText,
                modelConfig: {
                  provider: modelConfigs.a.provider,
                  apiKey: modelConfigs.a.apiKey,
                  secretKey: modelConfigs.a.secretKey,
                  baseUrl: modelConfigs.a.baseUrl,
                  modelId: modelConfigs.a.modelId,
                  maxTokens: modelConfigs.a.maxTokens,
                },
                systemPrompt: template.systemPrompt,
                userPromptTemplate: template.userPromptTemplate,
                fieldConfig: (() => { try { return JSON.parse(fields.fields || '[]'); } catch { return []; } })(),
              });
            } else {
              await runExtraction(
                {
                  id: taskId,
                  title: task.title,
                  inputText,
                  modelAId: task.modelA!,
                  modelBId: task.modelB!,
                  modelCId: task.modelC!,
                  promptTemplateId: task.promptTemplateId!,
                  fieldConfigId: task.fieldConfigId!,
                  originalFileName: task.originalFileName,
                },
                modelConfigs,
                {
                  systemPrompt: template.systemPrompt,
                  userPromptTemplate: template.userPromptTemplate,
                },
                {
                  fields: (() => { try { return JSON.parse(fields.fields || '[]'); } catch { return []; } })(),
                },
                stdType
              );
            }
          } catch (runErr) {
            logger.error(`[OCRWorker] 提取任务启动失败 ${taskId}`, (runErr as Error).message);
            await db.update(extractionTasks).set({
              status: 'error',
              errorMessage: `提取失败: ${(runErr as Error).message}`,
              updatedAt: new Date().toISOString(),
            }).where(eq(extractionTasks.id, taskId));
          }
        }, 100);
      }
    } catch (err) {
      logger.error(`[OCRWorker] 处理OCR任务失败 ${taskId}`, (err as Error).message);
    }
}


// 提取ZIP文件中的图片
async function extractImagesFromZip(zipBuffer: Buffer): Promise<Map<string, Buffer>> {
  const images = new Map<string, Buffer>();
  
  // 简单ZIP解析：查找PNG和JPG文件
  const content = Buffer.from(zipBuffer.toString('binary'), 'binary');
  
  // 获取ZIP文件列表
  const entries: Array<{ name: string; offset: number; compressedSize: number; uncompressedSize: number }> = [];
  let searchOffset = 0;
  
  while (true) {
    const headerPos = content.indexOf(Buffer.from('PK\x03\x04'), searchOffset);
    if (headerPos === -1) break;
    
    // 读取文件名长度和文件大小
    const fileNameLen = content.readUInt16LE(headerPos + 26);
    const compressedSize = content.readUInt32LE(headerPos + 18);
    const uncompressedSize = content.readUInt32LE(headerPos + 22);
    const fileName = content.slice(headerPos + 30, headerPos + 30 + fileNameLen).toString('utf8');
    
    // 只处理图片文件
    const ext = path.extname(fileName).toLowerCase();
    if (['.png', '.jpg', '.jpeg', '.gif', '.bmp'].includes(ext)) {
      const dataOffset = headerPos + 30 + fileNameLen;
      const compressedMethod = content.readUInt16LE(headerPos + 8);
      
      if (compressedMethod === 0) { // 无压缩
        entries.push({ name: fileName, offset: dataOffset, compressedSize: uncompressedSize, uncompressedSize });
      } else if (compressedMethod === 8) { // DEFLATE压缩
        entries.push({ name: fileName, offset: dataOffset, compressedSize: compressedSize, uncompressedSize });
      }
    }
    
    searchOffset = headerPos + 30 + fileNameLen + compressedSize;
  }
  
  // 提取图片数据
  for (const entry of entries) {
    try {
      const data = content.slice(entry.offset, entry.offset + entry.compressedSize);
      if (entry.compressedSize === entry.uncompressedSize) {
        images.set(path.basename(entry.name), data);
      }
    } catch (err) {
      logger.warn(`提取图片失败: ${entry.name}`);
    }
  }
  
  logger.info(`ZIP中发现了 ${entries.length} 个图片文件，提取了 ${images.size} 个`);
  return images;
}

// 处理MD文件中的图片路径，替换为base64或本地路径
function processMdImagePaths(mdContent: string, images: Map<string, Buffer>): string {
  // 匹配MD中的图片语法：![alt](path)
  const imageRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
  
  return mdContent.replace(imageRegex, (match, alt, imagePath) => {
    const normalizedPath = imagePath.replace(/\\/g, '/').split('/').pop() || imagePath;
    
    // 查找对应的图片
    for (const [name, buffer] of images) {
      const normalizedName = name.replace(/\\/g, '/').split('/').pop() || name;
      if (normalizedName === normalizedPath || normalizedName.includes(normalizedPath)) {
        // 将图片转为base64
        const ext = path.extname(name).toLowerCase();
        const mimeType = ext === '.png' ? 'image/png' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
        const base64 = buffer.toString('base64');
        return `![${alt}](data:${mimeType};base64,${base64})`;
      }
    }
    
    // 未找到图片，保持原路径
    logger.warn(`未找到图片: ${imagePath}`);
    return match;
  });
}

// 处理ZIP文件，返回图片Map
async function processZipFile(zipBuffer: Buffer, zipFileName: string): Promise<Map<string, Buffer>> {
  const images = new Map<string, Buffer>();
  
  try {
    const result = await import('unzipper');
    const Zip = result.default;
    
    const zipParser = Zip.parse(zipBuffer);
    
    for await (const entry of zipParser) {
      const file = entry as any;
      if (file.type === 'File') {
        const ext = path.extname(file.path).toLowerCase();
        if (['.png', '.jpg', '.jpeg', '.gif', '.bmp'].includes(ext)) {
          const buffer = await file.buffer();
          images.set(path.basename(file.path), buffer);
          logger.info(`ZIP中提取图片: ${file.path} (${buffer.length} bytes)`);
        }
      }
    }
  } catch (err) {
    logger.warn(`unzipper不可用，使用备用解析: ${(err as Error).message}`);
    // 使用备用解析
    return await extractImagesFromZip(zipBuffer);
  }
  
  return images;
}

export async function batchTaskRoutes(fastify: FastifyInstance) {
  fastify.post('/api/tasks/batch', async (request, reply) => {
    const body = request.body as {
      name: string;
      fileIds: string[];
      modelAId: string;
      modelBId: string;
      modelCId: string;
      fieldConfigId: string;
      promptTemplateId: string;
      stdType?: string;
    };

    const stdType = body.stdType || 'material';

    logger.debug('批处理任务请求体', JSON.stringify(body));
    
    const [modelA, modelB, modelC, template, fields] = await Promise.all([
      db.select().from(modelConfigs).where(eq(modelConfigs.id, body.modelAId)),
      db.select().from(modelConfigs).where(eq(modelConfigs.id, body.modelBId)),
      db.select().from(modelConfigs).where(eq(modelConfigs.id, body.modelCId)),
      db.select().from(promptTemplates).where(eq(promptTemplates.id, body.promptTemplateId)),
      db.select().from(fieldConfigs).where(eq(fieldConfigs.id, body.fieldConfigId)),
    ]);

    logger.debug('配置查询结果', JSON.stringify({
      modelA: modelA.length > 0 ? 'found' : 'not found',
      modelB: modelB.length > 0 ? 'found' : 'not found',
      modelC: modelC.length > 0 ? 'found' : 'not found',
      template: template.length > 0 ? 'found' : 'not found',
      fields: fields.length > 0 ? 'found' : 'not found',
    }));

    if (!modelA[0] || !modelB[0] || !modelC[0] || !template[0] || !fields[0]) {
      return reply.status(400).send({ error: 'Invalid configuration IDs' });
    }

    const fileRecords = await db.select().from(uploadedFiles).where(
      inArray(uploadedFiles.id, body.fileIds)
    );

    if (fileRecords.length === 0) {
      return reply.status(400).send({ error: 'No files found' });
    }

    const taskIds: string[] = [];

    // 第一步：收集MD文件和ZIP文件，提取ZIP中的图片
    const mdFiles = fileRecords.filter(f => f.fileName.toLowerCase().endsWith('.md'));
    const zipFiles = fileRecords.filter(f => f.fileName.toLowerCase().endsWith('.zip'));
    
    // 合并所有ZIP文件中的图片
    const allImages = new Map<string, Buffer>();
    for (const zipFile of zipFiles) {
      try {
        const zipBuffer = fs.readFileSync(zipFile.filePath);
        const images = await processZipFile(zipBuffer, zipFile.fileName);
        for (const [name, buffer] of images) {
          if (!allImages.has(name)) {
            allImages.set(name, buffer);
          }
        }
        logger.info(`ZIP文件 ${zipFile.fileName} 提取了 ${images.size} 个图片`);
      } catch (err) {
        logger.error(`ZIP文件 ${zipFile.fileName} 处理失败`, (err as Error).message);
      }
    }
    logger.info(`总共提取了 ${allImages.size} 个关联图片`);

    // 第二步：快速创建任务记录（OCR/文本提取移到后台异步处理）
    const mConfigs = {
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
    };

    for (const fileRecord of fileRecords) {
      const fileName = fileRecord.fileName.toLowerCase();

      // .zip 文件：跳过，不创建单独任务
      if (fileName.endsWith('.zip')) {
        continue;
      }

      const taskId = uuidv4();

      await db.insert(extractionTasks).values({
        id: taskId,
        title: `${body.name} - ${fileRecord.fileName}`,
        inputText: '',
        status: 'pending',
        stdType,
        modelA: body.modelAId,
        modelB: body.modelBId,
        modelC: body.modelCId,
        promptTemplateId: body.promptTemplateId,
        fieldConfigId: body.fieldConfigId,
        sourceType: 'file',
        fileId: fileRecord.id,
        ocrStatus: 'pending',
        ocrText: '',
        originalFileName: fileRecord.fileName,
      });

      taskIds.push(taskId);

      // 加入OCR异步处理队列
      processOcrTaskInBackground(taskId, fileRecord, allImages, mConfigs, template[0], fields[0], stdType);
    }

    logger.info(`批量创建任务完成，共 ${taskIds.length} 个任务，OCR 后台处理中...`);

    return reply.status(201).send({ taskIds });
  });
}

async function processWithPaddleOCR(fileBuffer: Buffer, fileName: string): Promise<{ text: string; pages: OcrPageBlocks[] }> {
  const apiUrl = process.env.PADDLEOCR_CLOUD_API_URL || 'https://paddleocr.aistudio-app.com/api/v2/ocr/jobs';
  const token = process.env.PADDLEOCR_CLOUD_TOKEN || '';
  const pollInterval = parseInt(process.env.PADDLEOCR_CLOUD_POLL_INTERVAL || '5');
  const maxPollTime = parseInt(process.env.PADDLEOCR_CLOUD_MAX_POLL_TIME || '300');

  const formData = new FormData();
  formData.append('file', fileBuffer, { filename: fileName });
  formData.append('model', 'PaddleOCR-VL-1.6');

  const createResponse = await axios.post(apiUrl, formData, {
    headers: {
      'Authorization': `Bearer ${token}`,
      ...formData.getHeaders(),
    },
  });

  logger.info('PaddleOCR create response received', 'id:' + (createResponse.data?.data?.jobId || createResponse.data?.jobId || 'N/A'));
  
  const jobId = createResponse.data?.data?.jobId || createResponse.data?.jobId || createResponse.data?.data?.id || createResponse.data?.id;
  
  if (!jobId) {
    throw new Error('Failed to get job ID from PaddleOCR API');
  }
  
  const startTime = Date.now();
  while (Date.now() - startTime < maxPollTime * 1000) {
    await new Promise(resolve => setTimeout(resolve, pollInterval * 1000));
    
    const statusResponse = await axios.get(`${apiUrl}/${jobId}`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });

    logger.debug('PaddleOCR status polling', 'state:' + (statusResponse.data?.data?.state || statusResponse.data?.state || 'unknown'));
    
    const state = statusResponse.data?.data?.state || statusResponse.data?.state;
    const resultUrl = statusResponse.data?.data?.resultUrl?.jsonUrl || statusResponse.data?.resultUrl?.jsonUrl;
    const message = statusResponse.data?.data?.message || statusResponse.data?.message;
    
    if (state === 'done' && resultUrl) {
      const resultResponse = await axios.get(resultUrl);
      logger.debug('PaddleOCR result response', 'type:' + typeof resultResponse.data);

      return {
        text: parseOCRResultFromJson(resultResponse.data),
        pages: parsePaddleBlocks(resultResponse.data),
      };
    } else if (state === 'failed') {
      throw new Error(`OCR job failed: ${message}`);
    }
  }

  throw new Error('OCR job timeout');
}

function getMimeType(fileName: string): string {
  const ext = fileName.toLowerCase().split('.').pop();
  const mimeTypes: Record<string, string> = {
    'pdf': 'application/pdf',
    'png': 'image/png',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'tiff': 'image/tiff',
  };
  return mimeTypes[ext || ''] || 'application/octet-stream';
}

function parseOCRResult(result: string): string {
  const lines = result.split('\n');
  const markdownLines: string[] = [];
  
  for (const line of lines) {
    if (!line.trim()) continue;
    
    try {
      const jsonLine = JSON.parse(line);
      if (jsonLine.text) {
        markdownLines.push(jsonLine.text);
      }
    } catch {
      markdownLines.push(line);
    }
  }
  
  return markdownLines.join('\n\n');
}

function parseOCRResultFromJson(result: any): string {
  logger.debug('Parsing OCR JSON result type', typeof result);
  
  if (!result) {
    logger.debug('OCR result is null or undefined');
    return '';
  }
  
  let text = '';
  
  if (typeof result === 'string') {
    logger.debug('OCR result is string, splitting by lines');
    const lines = result.trim().split('\n');
    for (const line of lines) {
      if (line.trim()) {
        try {
          const jsonObj = JSON.parse(line);
          text += parseSingleOCRResult(jsonObj);
        } catch (e) {
          logger.warn('Failed to parse line as JSON', line.substring(0, 50));
        }
      }
    }
  } else if (Array.isArray(result)) {
    logger.debug('OCR result is array');
    for (const item of result) {
      text += parseSingleOCRResult(item);
    }
  } else {
    logger.debug('OCR result is object');
    text = parseSingleOCRResult(result);
  }
  
  logger.debug('Parsed OCR text length', String(text.length));
  return text;
}

function parseSingleOCRResult(item: any): string {
  let text = '';
  
  if (item.result?.layoutParsingResults && Array.isArray(item.result.layoutParsingResults)) {
    for (const page of item.result.layoutParsingResults) {
      // 优先使用 prunedResult.markdown.text（JSONL 格式）
      if (page.prunedResult?.markdown?.text) {
        text += page.prunedResult.markdown.text + '\n\n';
      } else if (page.markdown?.text) {
        text += page.markdown.text + '\n\n';
      }
    }
  } else if (item.result?.markdown?.text) {
    text = item.result.markdown.text + '\n\n';
  } else if (item.markdown?.text) {
    text = item.markdown.text + '\n\n';
  } else if (item.prunedResult?.markdown?.text) {
    // 直接在顶层 item 中查找 prunedResult.markdown.text
    text = item.prunedResult.markdown.text + '\n\n';
  }
  
  return text;
}

/**
 * 使用 pdf-parse 库提取 PDF 文本内容
 * 支持中文等多语言字符
 */
async function extractPdfText(buffer: Buffer): Promise<string> {
  return new Promise<string>((resolve) => {
    try {
      const pdfParser = new PDFParse({ data: buffer });
      pdfParser.getText()
        .then((result: any) => {
          try {
            pdfParser.destroy();
          } catch {}
          resolve(result.text || '');
        })
        .catch((err: any) => {
          try {
            pdfParser.destroy();
          } catch {}
          logger.error('PDF 文本提取失败', err?.message || String(err));
          resolve('');
        });
    } catch (error) {
      logger.error('PDF 解析初始化失败', (error as Error).message);
      resolve('');
    }
  });
}

export async function resumeOcrTasks(): Promise<number> {
  const pendingOcrTasks = await db
    .select()
    .from(extractionTasks)
    .where(and(
      inArray(extractionTasks.ocrStatus, ['pending', 'processing']),
      notInArray(extractionTasks.status, ['done', 'error'])
    ));

  if (pendingOcrTasks.length === 0) {
    return 0;
  }

  logger.info(`发现 ${pendingOcrTasks.length} 个待OCR处理的任务，开始恢复OCR队列`);

  let resumedCount = 0;

  for (const task of pendingOcrTasks) {
    try {
      if (!task.fileId) {
        logger.warn(`跳过任务 ${task.id}: 无关联文件`);
        continue;
      }

      const [fileRecord] = await db.select().from(uploadedFiles).where(eq(uploadedFiles.id, task.fileId));
      if (!fileRecord) {
        logger.warn(`跳过任务 ${task.id}: 文件不存在`);
        continue;
      }

      const [modelA, modelB, modelC, template, fields] = await Promise.all([
        db.select().from(modelConfigs).where(eq(modelConfigs.id, task.modelA || '')),
        db.select().from(modelConfigs).where(eq(modelConfigs.id, task.modelB || '')),
        db.select().from(modelConfigs).where(eq(modelConfigs.id, task.modelC || '')),
        db.select().from(promptTemplates).where(eq(promptTemplates.id, task.promptTemplateId || '')),
        db.select().from(fieldConfigs).where(eq(fieldConfigs.id, task.fieldConfigId || '')),
      ]);

      if (!modelA[0] || !modelB[0] || !modelC[0] || !template[0] || !fields[0]) {
        logger.warn(`跳过任务 ${task.id}: 配置缺失`);
        continue;
      }

      const mConfigs = {
        a: { provider: modelA[0].provider, apiKey: modelA[0].apiKey, secretKey: modelA[0].secretKey || undefined, baseUrl: modelA[0].baseUrl || undefined, modelId: modelA[0].modelId, maxTokens: modelA[0].maxTokens || undefined },
        b: { provider: modelB[0].provider, apiKey: modelB[0].apiKey, secretKey: modelB[0].secretKey || undefined, baseUrl: modelB[0].baseUrl || undefined, modelId: modelB[0].modelId, maxTokens: modelB[0].maxTokens || undefined },
        c: { provider: modelC[0].provider, apiKey: modelC[0].apiKey, secretKey: modelC[0].secretKey || undefined, baseUrl: modelC[0].baseUrl || undefined, modelId: modelC[0].modelId, maxTokens: modelC[0].maxTokens || undefined },
      };

      if (queuedTaskIds.has(task.id)) {
        logger.debug(`[ResumeOCR] 任务已在队列中，跳过: ${task.id}`);
        continue;
      }

      // 已有输入文本的任务由 restorePendingTasks 处理，跳过以避免重复提取
      if (task.inputText && task.inputText.trim().length > 0) {
        logger.debug(`[ResumeOCR] 任务 ${task.id} 已有输入文本，跳过OCR恢复`);
        continue;
      }

      await db.update(extractionTasks).set({
        ocrStatus: 'pending',
        status: 'pending',
        updatedAt: new Date().toISOString(),
      }).where(eq(extractionTasks.id, task.id));

      queuedTaskIds.add(task.id);
      ocrProcessingQueue.push({
        taskId: task.id,
        allImages: new Map(),
        modelConfigs: mConfigs,
        template: template[0],
        fields: fields[0],
        stdType: task.stdType || 'material',
      });

      resumedCount++;
    } catch (err) {
      logger.error(`恢复OCR任务失败 ${task.id}`, (err as Error).message);
    }
  }

  if (resumedCount > 0 && !ocrWorkerRunning) {
    ocrWorkerRunning = true;
    runOcrWorkerConcurrent();
  }

  logger.info(`OCR队列恢复完成，共恢复 ${resumedCount} 个任务`);
  return resumedCount;
}
