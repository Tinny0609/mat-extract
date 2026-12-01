/**
 * 根因验证：用「已修复的 hunyuan 适配配置」重跑 1 篇当年全空的 H 档文档
 * 若现在能返回数据 → 证实根因是 provider 适配缺陷（response_format / 思考模式），而非模型能力或入料
 */
import * as fs from 'fs';
import * as path from 'path';
import Database from 'better-sqlite3';
import { createProvider } from '../src/services/llm';
import { buildExtractionMessages, extractJsonFromContent, sanitizeOcrText, truncateText } from '../src/services/extractor';
import { splitText } from '../src/utils/batch';

const DB_PATH = 'D:/TRAE/mat-extract/server/data/mat-extract.db';
const SAMPLE_ID = 'fbebfc1f-c1b2-4c1a-9f0c-4c2c6ba3d2b9';
const MAX_TOKENS = 16384;
const BATCH_SIZE = 8000;

async function main() {
  const db = new Database(DB_PATH, { readonly: true });

  // 精确定位样本（用前缀匹配，避免硬编码 ID 错误）
  const row = db.prepare("SELECT id, title, input_text FROM extraction_tasks WHERE id LIKE 'fbebfc1f%' LIMIT 1").get() as any;
  if (!row) throw new Error('样本不存在');
  console.log(`样本: ${row.id.slice(0, 8)} ${row.title}`);

  const tpl = db.prepare("SELECT * FROM prompt_templates WHERE name='材料标准数据提取'").get() as any;
  const fc = db.prepare("SELECT * FROM field_configs WHERE name='材料标准数据字段集'").get() as any;
  const mc = db.prepare("SELECT * FROM model_configs WHERE provider='hunyuan' AND model_id='hy3' LIMIT 1").get() as any;
  if (!tpl || !fc) throw new Error('模板/字段集缺失');
  if (!mc) throw new Error('hy3 配置不存在');
  console.log(`hy3 配置: id=${mc.id} is_enabled=${mc.is_enabled} base_url=${mc.base_url} max_tokens=${mc.max_tokens} keyLen=${(mc.api_key || '').length}`);

  const fields = JSON.parse(fc.fields);
  const template = { systemPrompt: tpl.system_prompt, userPromptTemplate: tpl.user_prompt_template };

  const cleaned = sanitizeOcrText(row.input_text || '');
  const trunc = truncateText(cleaned);
  const batches = splitText(trunc, { maxBatchSize: BATCH_SIZE, overlapSize: 500, splitByParagraph: true });
  console.log(`清洗后 ${trunc.length} 字符 → ${batches.length} 批`);

  db.close();

  // 不计成本，逐个模式验证：openai 兼容端点 + 修复后的能力档案
  const provider = createProvider({
    provider: 'hunyuan', apiKey: mc.api_key, baseUrl: mc.base_url,
    modelId: 'hy3', maxTokens: MAX_TOKENS,
  });

  const outDir = path.join('D:/TRAE/mat-extract/server/data/gold-test', 'hy3-recheck');
  fs.mkdirSync(outDir, { recursive: true });

  for (let i = 0; i < batches.length; i++) {
    const messages = buildExtractionMessages(fields, template, batches[i]);
    try {
      const t0 = Date.now();
      const res: any = await provider.chat({
        model: 'hy3', messages, temperature: 0.1,
        responseFormat: 'json', maxTokens: MAX_TOKENS, disableThinking: true,
      });
      const records = extractJsonFromContent(res.content || '');
      console.log(`批次 ${i}: ${Date.now() - t0}ms  contentLen=${(res.content || '').length}  记录=${records.length}  usage=${JSON.stringify(res.usage)}`);
      console.log(`  预览: ${(res.content || '').slice(0, 200).replace(/\n/g, ' ')}`);
      fs.writeFileSync(path.join(outDir, `batch${i}.json`), JSON.stringify({ batch: i, records, raw: res.content, usage: res.usage }, null, 2), 'utf-8');
    } catch (e: any) {
      console.log(`批次 ${i}: 失败 ${e.message}`);
      fs.writeFileSync(path.join(outDir, `batch${i}.error.txt`), e.message, 'utf-8');
    }
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
