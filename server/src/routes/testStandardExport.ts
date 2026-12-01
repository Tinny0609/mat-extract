import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { extractionTasks } from '../db/schema';
import { eq } from 'drizzle-orm';
import { TestStandardExcelExporter, ExtractedData } from '../services/testStandardExtractor';
import * as path from 'path';
import * as fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';

export async function testStandardExportRoutes(fastify: FastifyInstance) {
  fastify.get('/api/tasks/:id/export-test-standard', async (request, reply) => {
    const { id } = request.params as { id: string };

    const [task] = await db.select().from(extractionTasks).where(eq(extractionTasks.id, id));

    if (!task) {
      return reply.status(404).send({ error: 'Task not found' });
    }

    if (!task.mergedResult) {
      return reply.status(400).send({ error: 'No extraction result available' });
    }

    let resultData: any;
    try {
      resultData = JSON.parse(task.mergedResult);
    } catch (e) {
      return reply.status(500).send({ error: 'Failed to parse result data' });
    }

    const extractedData: ExtractedData = resultData.extractedData || resultData;

    if (!extractedData.basicInfo) {
      return reply.status(400).send({ error: 'Invalid test standard data format' });
    }

    const tempDir = path.join(__dirname, '..', '..', 'data', 'temp');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    const exportId = uuidv4();
    const fileName = `test-standard-${task.id.substring(0, 8)}.xlsx`;
    const outputPath = path.join(tempDir, fileName);

    try {
      TestStandardExcelExporter.export(extractedData, outputPath);
      logger.info(`试验方法标准Excel导出成功: ${fileName}`);

      const fileBuffer = fs.readFileSync(outputPath);

      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
      reply.send(fileBuffer);

      fs.unlinkSync(outputPath);
    } catch (error) {
      logger.error('试验方法标准Excel导出失败', (error as Error).message);
      return reply.status(500).send({ error: 'Export failed: ' + (error as Error).message });
    }
  });
}
