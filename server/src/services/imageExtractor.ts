import * as fs from 'fs';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db';
import { extractedImages } from '../db/schema';
import { eq, asc } from 'drizzle-orm';
import { logger } from '../utils/logger';

const EXTRACTED_IMAGES_DIR = path.join(process.cwd(), 'extracted_images');

if (!fs.existsSync(EXTRACTED_IMAGES_DIR)) {
  fs.mkdirSync(EXTRACTED_IMAGES_DIR, { recursive: true });
  logger.info(`创建提取图片目录: ${EXTRACTED_IMAGES_DIR}`);
}

/**
 * 从ZIP文件的图片Map中保存图片并创建数据库记录
 */
export async function saveExtractedImages(
  taskId: string,
  sourceFileId: string | undefined,
  images: Map<string, Buffer>,
  ocrText: string = ''
): Promise<string[]> {
  const savedImageIds: string[] = [];
  let index = 0;

  for (const [imageName, buffer] of images) {
    try {
      const imageId = uuidv4();
      const ext = path.extname(imageName).toLowerCase() || '.png';
      const storedFileName = `${imageId}${ext}`;
      const imagePath = path.join(EXTRACTED_IMAGES_DIR, storedFileName);

      fs.writeFileSync(imagePath, buffer);

      const mimeTypeMap: Record<string, string> = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.bmp': 'image/bmp',
        '.tiff': 'image/tiff',
        '.webp': 'image/webp',
      };

      const caption = extractCaptionFromText(ocrText, imageName);

      await db.insert(extractedImages).values({
        id: imageId,
        taskId,
        sourceFileId: sourceFileId || null,
        imageName,
        imagePath,
        imageCaption: caption || null,
        imageIndex: index,
        mimeType: mimeTypeMap[ext] || 'application/octet-stream',
        fileSize: buffer.length,
      });

      savedImageIds.push(imageId);
      index++;
      logger.info(`保存提取图片: ${imageName}, size: ${buffer.length} bytes, id: ${imageId}`);
    } catch (err) {
      logger.error(`保存提取图片失败: ${imageName}`, (err as Error).message);
    }
  }

  return savedImageIds;
}

/**
 * 从OCR文本中尝试提取图片的图注
 */
function extractCaptionFromText(ocrText: string, imageName: string): string | null {
  if (!ocrText || !imageName) return null;

  const baseName = path.basename(imageName, path.extname(imageName));

  const patterns = [
    new RegExp(`(?:图|figure|fig)\\s*\\d+[.:：]\\s*([^\\n]+)`, 'i'),
    new RegExp(`(?:${baseName.replace(/[^\w\u4e00-\u9fa5]/g, '.')})\\s*[.:：]\\s*([^\\n]+)`, 'i'),
  ];

  for (const pattern of patterns) {
    const match = ocrText.match(pattern);
    if (match && match[1]) {
      return match[1].trim().substring(0, 500);
    }
  }

  return null;
}

/**
 * 根据任务ID获取所有提取的图片
 */
export async function getImagesByTaskId(taskId: string) {
  return db.select().from(extractedImages)
    .where(eq(extractedImages.taskId, taskId))
    .orderBy(asc(extractedImages.imageIndex));
}

/**
 * 根据图片ID获取图片
 */
export async function getImageById(imageId: string) {
  const results = await db.select().from(extractedImages)
    .where(eq(extractedImages.id, imageId));
  return results[0] || null;
}

/**
 * 从PDF中提取图片（使用pdf-lib或pdf-parse）
 * 注意：此功能需要额外的PDF处理库，此处提供基础实现
 */
export async function extractImagesFromPdf(
  pdfPath: string,
  taskId: string,
  sourceFileId: string | undefined,
  ocrText: string = ''
): Promise<string[]> {
  const savedImageIds: string[] = [];
  logger.info(`PDF图片提取暂未实现完整功能，taskId: ${taskId}`);
  return savedImageIds;
}

/**
 * 更新图片的描述信息（由模型提取的描述）
 */
export async function updateImageDescription(
  imageId: string,
  description: string,
  caption?: string
) {
  const updateData: any = { imageDescription: description };
  if (caption !== undefined) {
    updateData.imageCaption = caption;
  }
  await db.update(extractedImages).set(updateData).where(eq(extractedImages.id, imageId));
}

/**
 * 将图片与材料记录关联
 */
export async function associateImageWithRecord(
  imageId: string,
  recordId: string
) {
  await db.update(extractedImages)
    .set({ recordId })
    .where(eq(extractedImages.id, imageId));
}

export { EXTRACTED_IMAGES_DIR };
