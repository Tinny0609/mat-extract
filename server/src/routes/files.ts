import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { uploadedFiles } from '../db/schema';
import { eq, inArray } from 'drizzle-orm';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { pipeline } from 'stream/promises';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';

// 文件存储目录
const UPLOAD_DIR = path.join(process.cwd(), 'uploads');

// 确保上传目录存在
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  logger.info(`创建上传目录: ${UPLOAD_DIR}`);
}

export async function fileRoutes(fastify: FastifyInstance) {
  // 文件上传接口
  fastify.post('/api/files/upload', async (request, reply) => {
    try {
      const parts = request.parts();
      const uploadedFileIds: string[] = [];
      
      for await (const part of parts) {
        if (part.type === 'file') {
          const file = part;
          const fileId = uuidv4();
          const fileName = file.filename || 'unknown';
          const ext = path.extname(fileName);
          const storedFileName = `${fileId}${ext}`;
          const filePath = path.join(UPLOAD_DIR, storedFileName);
          
          let fileSize = 0;
          const writeStream = fs.createWriteStream(filePath);
          
          try {
            await pipeline(file.file, writeStream);
            
            const stats = fs.statSync(filePath);
            fileSize = stats.size;
            
            await db.insert(uploadedFiles).values({
              id: fileId,
              fileName: fileName,
              filePath: filePath,
              fileSize: fileSize,
              mimeType: file.mimetype || 'application/octet-stream',
            });
            
            uploadedFileIds.push(fileId);
            logger.info(`文件上传成功: ${fileName}, size: ${fileSize} bytes, id: ${fileId}`);
          } catch (streamError: any) {
            if (fs.existsSync(filePath)) {
              try { fs.unlinkSync(filePath); } catch (e) { /* ignore */ }
            }
            
            if (streamError?.message?.includes('File too big') || streamError?.statusCode === 413) {
              logger.warn(`文件过大，超过大小限制: ${fileName}`);
              return reply.status(413).send({ 
                error: '文件过大，单个文件不能超过500MB',
                fileName: fileName,
              });
            }
            throw streamError;
          }
        }
      }
      
      if (uploadedFileIds.length === 0) {
        return reply.status(400).send({ error: '未选择文件' });
      }
      
      const files = await db.select().from(uploadedFiles).where(
        inArray(uploadedFiles.id, uploadedFileIds)
      );
      
      return reply.send({
        success: true,
        files: files.map(f => ({
          id: f.id,
          fileName: f.fileName,
          fileSize: f.fileSize,
          mimeType: f.mimeType,
        })),
      });
    } catch (error: any) {
      logger.error('文件上传失败', error?.message || error);
      
      if (error?.message?.includes('reach files limit')) {
        return reply.status(400).send({ error: '文件数量过多，单次最多上传50个文件' });
      }
      if (error?.statusCode === 413 || error?.message?.includes('File too big')) {
        return reply.status(413).send({ error: '文件过大，单个文件不能超过500MB' });
      }
      
      return reply.status(500).send({ error: '文件上传失败: ' + (error?.message || '未知错误') });
    }
  });
  
  // 获取已上传文件列表
  fastify.get('/api/files', async (request, reply) => {
    try {
      const files = await db.select().from(uploadedFiles);
      return reply.send({
        files: files.map(f => ({
          id: f.id,
          fileName: f.fileName,
          fileSize: f.fileSize,
          mimeType: f.mimeType,
          createdAt: f.createdAt,
        })),
      });
    } catch (error) {
      logger.error('获取文件列表失败', (error as Error).message);
      return reply.status(500).send({ error: 'Failed to get files' });
    }
  });
  
  // 文件下载接口
  fastify.get('/api/files/:id/download', async (request, reply) => {
    const { id } = request.params as { id: string };
    
    const files = await db.select().from(uploadedFiles).where(eq(uploadedFiles.id, id));
    
    if (files.length === 0) {
      return reply.status(404).send({ error: 'File not found' });
    }
    
    const fileRecord = files[0];
    
    try {
      const filePath = path.resolve(fileRecord.filePath);
      
      if (!fs.existsSync(filePath)) {
        logger.error(`File not found on disk: ${filePath}`);
        return reply.status(404).send({ error: 'File not found on disk' });
      }
      
      const fileBuffer = fs.readFileSync(filePath);
      const ext = path.extname(fileRecord.fileName).toLowerCase();
      
      const contentTypeMap: Record<string, string> = {
        '.pdf': 'application/pdf',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.tiff': 'image/tiff',
        '.txt': 'text/plain',
      };
      
      const contentType = contentTypeMap[ext] || 'application/octet-stream';
      
      reply.header('Content-Type', contentType);
      reply.header('Content-Disposition', `inline; filename="${encodeURIComponent(fileRecord.fileName)}"`);
      reply.header('Content-Length', fileBuffer.length);
      
      logger.info(`File downloaded: ${fileRecord.fileName}, size: ${fileBuffer.length} bytes`);
      
      return fileBuffer;
    } catch (error) {
      logger.error(`Failed to download file ${id}`, (error as Error).message);
      return reply.status(500).send({ error: 'Failed to download file' });
    }
  });
}
