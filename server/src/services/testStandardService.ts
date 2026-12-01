import { db } from '../db';
import { extractionTasks, extractionResults } from '../db/schema';
import { eq } from 'drizzle-orm';
import { createProvider, ModelConfig } from './llm';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';

export interface TestStandardExtractionOptions {
  taskId: string;
  inputText: string;
  modelConfig: ModelConfig;
  systemPrompt: string;
  userPromptTemplate: string;
  fieldConfig: any[];
}

export async function runTestStandardExtraction(options: TestStandardExtractionOptions): Promise<void> {
  const { taskId, inputText, modelConfig, systemPrompt, userPromptTemplate, fieldConfig } = options;

  await db.update(extractionTasks).set({ 
    status: 'extracting', 
    progressStage: 'extracting',
    progressCurrent: 0,
    progressTotal: 1,
    updatedAt: new Date().toISOString() 
  }).where(eq(extractionTasks.id, taskId));

  try {
    const provider = createProvider(modelConfig);
    
    const fieldNames = fieldConfig.map((f: any) => typeof f === 'string' ? f : (f.name || f.label || String(f)));
    const fieldsJson = JSON.stringify(fieldNames, null, 2);
    
    const userPrompt = userPromptTemplate
      .replace('{{text}}', inputText)
      .replace('{{fields}}', fieldsJson);

    logger.info(`[试验方法标准提取] 任务ID=${taskId}, 模型=${modelConfig.modelId}, 文本长度=${inputText.length}`);

    const response = await provider.chat({
      model: modelConfig.modelId,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.1,
      responseFormat: 'json',
      maxTokens: modelConfig.maxTokens || 8192,
    });

    logger.info(`[试验方法标准提取] 完成, token使用: prompt=${response.usage.promptTokens}, completion=${response.usage.completionTokens}`);

    let parsedResult: any;
    try {
      parsedResult = JSON.parse(response.content);
    } catch (parseErr) {
      logger.error('[试验方法标准提取] JSON解析失败，尝试提取JSON对象', (parseErr as Error).message);
      const jsonMatch = response.content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsedResult = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error('无法解析LLM返回的JSON结果');
      }
    }

    await db.insert(extractionResults).values({
      id: uuidv4(),
      taskId,
      sourceModel: 'model_a',
      batchIndex: 0,
      resultJson: JSON.stringify(parsedResult),
      tokenUsage: response.usage.promptTokens + response.usage.completionTokens,
    });

    const resultData = {
      stdType: 'test_method',
      extractedData: parsedResult,
      rawContent: response.content,
    };

    await db.update(extractionTasks).set({
      status: 'done',
      mergedResult: JSON.stringify(resultData),
      progressStage: 'completed',
      progressCurrent: 1,
      progressTotal: 1,
      updatedAt: new Date().toISOString(),
    }).where(eq(extractionTasks.id, taskId));

    logger.info(`[试验方法标准提取] 任务完成: ${taskId}`);

  } catch (error: any) {
    logger.error('[试验方法标准提取] 失败', error.message);
    await db.update(extractionTasks).set({
      status: 'error',
      errorMessage: error.message || String(error),
      updatedAt: new Date().toISOString(),
    }).where(eq(extractionTasks.id, taskId));
    throw error;
  }
}
