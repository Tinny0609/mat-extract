/**
 * 阶段2：模型对比实验
 *
 * 设计要点（保证公平）：
 *  - 统一提示词：抗氢钢文献数据提取模板（system + 强提醒后缀）
 *  - 统一字段集：抗氢钢文献数据字段集（110 字段）
 *  - 统一批次：maxBatchSize=8000 / overlap=500 / 强制最少 2 批（与生产 Model A 一致）
 *  - 统一关闭思考：disableThinking=true
 *  - 统一 maxTokens=16384
 *  - 结果落独立目录，不写生产库
 *
 * 用法：
 *   npx tsx scripts/run-model-comparison.ts --smoke        仅跑 1 模型 × 1 样本
 *   npx tsx scripts/run-model-comparison.ts                跑全部 7 模型 × 12 样本
 *   npx tsx scripts/run-model-comparison.ts --concurrency=4
 */
import * as fs from 'fs';
import * as path from 'path';
import Database from 'better-sqlite3';
import { createProvider } from '../src/services/llm';
import {
  buildExtractionMessages,
  extractJsonFromContent,
  sanitizeOcrText,
  truncateText,
} from '../src/services/extractor';
import { splitText } from '../src/utils/batch';

// ============ 参数 ============
const ARGV = process.argv.slice(2);
const SMOKE = ARGV.includes('--smoke');
const CONCURRENCY =
  parseInt((ARGV.find((a) => a.startsWith('--concurrency=')) || '').split('=')[1]) || 4;
/** 第二遍等场景：--tag=r2 会把产物写到 raw-r2/，并另存 summary-r2.json */
const TAG = (ARGV.find((a) => a.startsWith('--tag=')) || '').split('=')[1] || '';
/** 只跑指定样本：--samples=id1,id2 */
const SAMPLE_FILTER = (ARGV.find((a) => a.startsWith('--samples=')) || '').split('=')[1] || '';
/** 复用已有实验目录（不新建时间戳目录） */
const FIXED_DIR = (ARGV.find((a) => a.startsWith('--dir=')) || '').split('=')[1] || '';
const MAX_TOKENS = 16384;
const BATCH_SIZE = 8000;
const OVERLAP = 500;
const CALL_TIMEOUT_MS = 240000;
const MAX_RETRY = 2;

const DB_PATH = 'D:/TRAE/mat-extract/server/data/mat-extract.db';
const OUT_ROOT = 'D:/TRAE/mat-extract/server/data/model-comparison';

// ============ 参与对比的 7 个模型 ============
const TARGETS = [
  { label: 'qwen3.8-max', provider: 'dashscope', modelId: 'qwen3.8-max' },
  { label: 'qwen3.8-flash', provider: 'dashscope', modelId: 'qwen3.8-flash' },
  { label: 'glm-5.3', provider: 'dashscope', modelId: 'glm-5.3' },
  { label: 'deepseek-v4-pro', provider: 'deepseek', modelId: 'deepseek-v4-pro' },
  { label: 'deepseek-v4-flash', provider: 'deepseek', modelId: 'deepseek-v4-flash' },
  { label: 'kimi-k3', provider: 'moonshot', modelId: 'kimi-k3' },
  { label: 'hy4-preview', provider: 'hunyuan', modelId: 'hy4-preview' },
];

// ============ 12 篇样本 ============
const SAMPLES = [
  { id: '55599cc7-d71a-4482-8f79-a55bb3c2eeab', band: 'short' },
  { id: 'a6acbddb-8e27-43af-a8c8-c635f229a041', band: 'short' },
  { id: 'c82a23ad-55eb-4f45-98b8-24d799baea03', band: 'short' },
  { id: '609e9cf9-f144-4df0-ae76-e20b70b46243', band: 'short' },
  { id: 'e536e0b4-f84f-4f6a-9997-3798cca43138', band: 'mid' },
  { id: '683728e4-be1b-410c-a88a-c0851837147e', band: 'mid' },
  { id: '547c6246-5fe3-4d35-88b2-63e984ce03f8', band: 'mid' },
  { id: 'ee469b44-b312-4bb3-afec-dd6259c2fbdb', band: 'mid' },
  { id: '576f64e7-1346-44de-b07e-19556a313a19', band: 'long' },
  { id: 'a6728ca5-02d6-4779-9378-d20b30ad8a56', band: 'long' },
  { id: 'd0e44f42-8a39-4dad-922b-30705a523adc', band: 'long' },
  { id: '880f9ab9-cc89-46bc-a5fa-5722428bf384', band: 'long' },
];

// ============ 工具 ============
const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const OUT_DIR = FIXED_DIR || path.join(OUT_ROOT, ts);
const RAW_DIR = path.join(OUT_DIR, TAG ? `raw-${TAG}` : 'raw');

function log(msg: string) {
  const line = `[${new Date().toISOString().slice(11, 19)}] ${msg}`;
  console.log(line);
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rej) =>
      setTimeout(() => rej(new Error(`TIMEOUT(${ms}ms) ${label}`)), ms)
    ),
  ]);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ============ 主流程 ============
async function main() {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  log(`输出目录: ${OUT_DIR}`);
  log(`模式: ${SMOKE ? 'SMOKE(冒烟)' : 'FULL(全量)'}  并发=${CONCURRENCY}  maxTokens=${MAX_TOKENS}`);

  const db = new Database(DB_PATH, { readonly: true });

  // 1. 模板与字段集
  const tpl = db
    .prepare("SELECT system_prompt, user_prompt_template FROM prompt_templates WHERE name='抗氢钢文献数据提取'")
    .get() as any;
  const fc = db
    .prepare("SELECT fields FROM field_configs WHERE name='抗氢钢文献数据字段集'")
    .get() as any;
  if (!tpl || !fc) throw new Error('未找到抗氢钢模板或字段集');
  const template = { systemPrompt: tpl.system_prompt, userPromptTemplate: tpl.user_prompt_template };
  const fields = JSON.parse(fc.fields);
  log(`模板 system=${template.systemPrompt.length}字  user=${template.userPromptTemplate.length}字`);
  log(`字段集 字段数=${Array.isArray(fields) ? fields.length : Object.keys(fields).length}`);

  // 2. 模型配置
  const models = TARGETS.map((t) => {
    const row = db
      .prepare('SELECT api_key, base_url, max_tokens FROM model_configs WHERE provider=? AND model_id=? AND is_enabled=1 LIMIT 1')
      .get(t.provider, t.modelId) as any;
    if (!row) throw new Error(`未找到模型配置: ${t.provider}/${t.modelId}`);
    return { ...t, apiKey: row.api_key, baseUrl: row.base_url, cfgMaxTokens: row.max_tokens };
  });
  log(`模型数=${models.length}`);

  // 3. 样本
  const pickIds = SAMPLE_FILTER ? SAMPLE_FILTER.split(',') : null;
  const activeSamples = SMOKE
    ? SAMPLES.slice(0, 1)
    : pickIds
      ? SAMPLES.filter((s) => pickIds.includes(s.id))
      : SAMPLES;
  log(`样本过滤: SAMPLE_FILTER="${SAMPLE_FILTER}" → 命中 ${activeSamples.length} 个`);
  const samples = activeSamples.map((s, i) => {
    const row = db.prepare('SELECT id, title, input_text FROM extraction_tasks WHERE id=?').get(s.id) as any;
    if (!row) throw new Error(`样本不存在: ${s.id}`);
    const cleaned = sanitizeOcrText(row.input_text || '');
    const truncated = truncateText(cleaned);
    let batches = splitText(truncated, { maxBatchSize: BATCH_SIZE, overlapSize: OVERLAP, splitByParagraph: true });
    if (batches.length < 2 && truncated.length > 2000) {
      const forced = Math.floor(truncated.length / 2) + 1;
      batches = splitText(truncated, { maxBatchSize: forced, overlapSize: OVERLAP, splitByParagraph: true });
    }
    return { ...s, title: row.title, textLen: truncated.length, batches };
  });
  log(`样本数=${samples.length}  批次分布=${samples.map((s) => s.batches.length).join(',')}`);

  db.close();

  // 4. 逐模型执行
  const activeModels = SMOKE ? models.slice(0, 1) : models;
  const summary: any[] = [];

  for (const model of activeModels) {
    const provider = createProvider({
      provider: model.provider,
      apiKey: model.apiKey,
      baseUrl: model.baseUrl,
      modelId: model.modelId,
      maxTokens: MAX_TOKENS,
    });

    for (const sample of samples) {
      const outFile = path.join(RAW_DIR, `${model.label}__${sample.id}.json`);
      if (fs.existsSync(outFile)) {
        log(`跳过（已完成）: ${model.label} × ${sample.id}`);
        continue;
      }

      const t0 = Date.now();
      const batchOutcomes: any[] = [];
      let cursor = 0;

      async function worker() {
        while (true) {
          const idx = cursor++;
          if (idx >= sample.batches.length) return;
          const batchText = sample.batches[idx];
          const messages = buildExtractionMessages(fields, template, batchText);

          let lastErr = '';
          let ok = false;
          for (let attempt = 0; attempt <= MAX_RETRY; attempt++) {
            const bStart = Date.now();
            try {
              const res: any = await withTimeout(
                provider.chat({
                  model: model.modelId,
                  messages,
                  temperature: 0.1,
                  responseFormat: 'json',
                  maxTokens: MAX_TOKENS,
                  disableThinking: true,
                  // glm-5.3 经百炼被强制开启思考（enable_thinking 被限制为 True），
                  // 无法关闭，只能把 reasoning_effort 降到 low 以最小化思考开销
                  reasoningEffort: model.modelId.startsWith('glm') ? 'low' : undefined,
                }),
                CALL_TIMEOUT_MS,
                `${model.label}#${idx}`
              );
              const records = extractJsonFromContent(res.content || '');
              batchOutcomes[idx] = {
                index: idx,
                ok: true,
                ms: Date.now() - bStart,
                attempts: attempt + 1,
                inputChars: batchText.length,
                promptTokens: res.usage?.promptTokens ?? 0,
                completionTokens: res.usage?.completionTokens ?? 0,
                rawLen: (res.content || '').length,
                recordCount: records.length,
                records,
                raw: res.content,
              };
              ok = true;
              break;
            } catch (e: any) {
              lastErr = e.message || String(e);
              if (attempt < MAX_RETRY) await sleep(1500 * (attempt + 1));
            }
          }
          if (!ok) {
            batchOutcomes[idx] = {
              index: idx,
              ok: false,
              error: lastErr,
              attempts: MAX_RETRY + 1,
              inputChars: batchText.length,
              recordCount: 0,
              records: [],
            };
          }
        }
      }

      await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

      const ordered = batchOutcomes.slice().sort((a, b) => a.index - b.index);
      const totalRecords = ordered.reduce((s, b) => s + (b.recordCount || 0), 0);
      const totalPrompt = ordered.reduce((s, b) => s + (b.promptTokens || 0), 0);
      const totalCompletion = ordered.reduce((s, b) => s + (b.completionTokens || 0), 0);
      const failCount = ordered.filter((b) => !b.ok).length;

      const payload = {
        model: model.label,
        provider: model.provider,
        modelId: model.modelId,
        taskId: sample.id,
        title: sample.title,
        band: sample.band,
        textLen: sample.textLen,
        batchCount: sample.batches.length,
        elapsedMs: Date.now() - t0,
        totalRecords,
        totalPromptTokens: totalPrompt,
        totalCompletionTokens: totalCompletion,
        failCount,
        batches: ordered,
      };
      fs.writeFileSync(outFile, JSON.stringify(payload, null, 1), 'utf8');

      summary.push({
        model: model.label,
        taskId: sample.id,
        band: sample.band,
        batchCount: sample.batches.length,
        failCount,
        totalRecords,
        elapsedMs: payload.elapsedMs,
        promptTokens: totalPrompt,
        completionTokens: totalCompletion,
      });

      log(
        `${model.label} × ${sample.band}/${sample.id.slice(0, 8)}  批=${sample.batches.length} 记录=${totalRecords} 失败=${failCount} 耗时=${(payload.elapsedMs / 1000).toFixed(1)}s in=${totalPrompt} out=${totalCompletion}`
      );
    }
  }

  const summaryFile = path.join(OUT_DIR, TAG ? `summary-${TAG}.json` : 'summary.json');
  fs.writeFileSync(summaryFile, JSON.stringify(summary, null, 2), 'utf8');
  log(`\n完成。汇总: ${summaryFile}`);
}

main().catch((e) => {
  console.error('FATAL: ' + (e?.stack || e?.message || e));
  process.exit(1);
});