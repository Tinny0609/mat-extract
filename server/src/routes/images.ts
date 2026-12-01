import { FastifyInstance } from 'fastify';
import * as fs from 'fs';
import * as path from 'path';
import { getImagesByTaskId, getImageById, EXTRACTED_IMAGES_DIR } from '../services/imageExtractor';
import { logger } from '../utils/logger';

export async function imageRoutes(fastify: FastifyInstance) {
  fastify.get('/api/tasks/:taskId/images', async (request, reply) => {
    const { taskId } = request.params as { taskId: string };

    try {
      const images = await getImagesByTaskId(taskId);
      return {
        success: true,
        images: images.map(img => ({
          id: img.id,
          taskId: img.taskId,
          recordId: img.recordId,
          sourceFileId: img.sourceFileId,
          imageName: img.imageName,
          imageCaption: img.imageCaption,
          imageDescription: img.imageDescription,
          pageNumber: img.pageNumber,
          imageIndex: img.imageIndex,
          mimeType: img.mimeType,
          fileSize: img.fileSize,
          imageUrl: `/api/images/${img.id}/view`,
          createdAt: img.createdAt,
        })),
      };
    } catch (error) {
      logger.error('获取任务图片列表失败', (error as Error).message);
      return reply.status(500).send({ error: 'Failed to get images' });
    }
  });

  fastify.get('/api/images/:id/view', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const image = await getImageById(id);

      if (!image) {
        return reply.status(404).send({ error: 'Image not found' });
      }

      const filePath = path.resolve(image.imagePath);
      const resolvedImagesDir = path.resolve(EXTRACTED_IMAGES_DIR);

      // 允许的图片目录列表：内置目录 + 项目输出目录
      const allowedDirs = [
        resolvedImagesDir,
        path.resolve('W:\\数据\\文献\\低密度钢_交付文件\\output\\full_extraction\\images'),
      ];

      const isAllowed = allowedDirs.some(dir =>
        filePath.startsWith(dir + path.sep) || filePath === dir
      );

      if (!isAllowed) {
        logger.error(`图片路径不在允许的目录内: ${filePath}`);
        return reply.status(403).send({ error: 'Access denied' });
      }

      if (!fs.existsSync(filePath)) {
        logger.error(`图片文件不存在: ${filePath}`);
        return reply.status(404).send({ error: 'Image file not found on disk' });
      }

      const fileBuffer = fs.readFileSync(filePath);
      const ext = path.extname(image.imagePath).toLowerCase();

      const contentTypeMap: Record<string, string> = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.bmp': 'image/bmp',
        '.tiff': 'image/tiff',
        '.webp': 'image/webp',
      };

      const contentType = contentTypeMap[ext] || 'application/octet-stream';

      reply.header('Content-Type', contentType);
      reply.header('Content-Length', fileBuffer.length);
      reply.header('Cache-Control', 'public, max-age=86400');

      return fileBuffer;
    } catch (error) {
      logger.error('获取图片失败', (error as Error).message);
      return reply.status(500).send({ error: 'Failed to get image' });
    }
  });

  fastify.get('/api/images/:id/info', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const image = await getImageById(id);

      if (!image) {
        return reply.status(404).send({ error: 'Image not found' });
      }

      return {
        success: true,
        image: {
          id: image.id,
          taskId: image.taskId,
          recordId: image.recordId,
          sourceFileId: image.sourceFileId,
          imageName: image.imageName,
          imageCaption: image.imageCaption,
          imageDescription: image.imageDescription,
          pageNumber: image.pageNumber,
          imageIndex: image.imageIndex,
          mimeType: image.mimeType,
          fileSize: image.fileSize,
          imageUrl: `/api/images/${image.id}/view`,
          createdAt: image.createdAt,
        },
      };
    } catch (error) {
      logger.error('获取图片信息失败', (error as Error).message);
      return reply.status(500).send({ error: 'Failed to get image info' });
    }
  });
}

export { EXTRACTED_IMAGES_DIR };
