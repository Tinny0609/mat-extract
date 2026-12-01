/**
 * 阶段 2-3：黄金判定实验（Golden Test）
 *
 * 目的：定性「material 任务 17,670 条全空」的根因，区分三种可能：
 *   (1) 文档本身无材料数据（入料问题）
 *   (2) 模板/字段集错配（配置问题）
 *   (3) 当时所用模型能力不足（模型问题）
 *
 * 设计（配对设计，同一批样本文本 × 两种配置）：
 *   配置 A = 材料标准数据提取模板 + 材料标准数据字段集（material 场景原配）
 *   配置 B = 抗氢钢文献数据提取模板 + 抗氢钢文献数据字段集（模型对比基准）
 *   模型统一 qwen3.8-flash，统一关闭思考，统一批次参数（8000/500）
 *
 * 附加阳性对照：另取 2 篇「历史有提取结果」的 material 任务，用配置 A 跑，
 *   用于验证链路在本机可用。若阳性对照也为空，则实验无效（链路问题）。
 *
 * 用法：
 *   npx tsx scripts/run-gold-test.ts           全量（10 样本 × 2 配置 + 2 对照）
 *   npx tsx scripts/run-gold-test.ts --dry     仅选样并打印 manifest，不调用模型
 */
import * as fs from 'fs';
import * as path from 'path';
import Database from 'better-sqlite3';
import { createProvider } from '../src/services/llm';
import { buildExtractionMessages, extractJsonFromContent, sanitizeOcrText, truncateText } from '../src/services/extractor';
import { splitText } from '../src/utils/batch';

const ARGV = process.argv.slice(2);
const DRY = ARGV.includes('--dry');
const CONCURRENCY = parseInt((ARGV.find((a) => a.startsWith('--concurrency=')) || '').split('=')[1]) || 3;

const MAX_TOKENS = 16384;
const BATCH_SIZE = 8000;
const OVERLAP = 500;
const CALL_TIMEOUT_MS = 240000;
const MAX_RETRY = 1;

const DB_PATH = 'D:/TRAE/mat-extract/server/data/mat-extract.db';
const OUT_ROOT = 'D:/TRAE/mat-extract/server/data/gold-test';
const MODEL = { label: 'qwen3.8-flash', provider: 'dashscope', modelId: 'qwen3.8-flash' };

const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const OUT_DIR = path.join(OUT_ROOT, ts);

function log(msg: string) {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`TIMEOUT(${ms}ms) ${label}`)), ms)),
  ]);
}

/** 标题相关性分档 */
function classify(title: string): 'H' | 'M' | 'L' {
  const t = title || '';
  if (/(技术经济|经济分析|安全管理|信息化|选购|推荐|品牌|市场|建筑|施工技术|标准解读|浅谈|发展现状)/.test(t)) return 'L';
  if (/(化学成分|成分表|元素含量|成分设计|牌号|钢种)/.test(t)) return 'H';
  if (/(组织与性能|力学性能|显微组织|拉伸|冲击|持久|蠕变)/.test(t)) return 'H';
  return 'M';
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  log(`输出目录: ${OUT_DIR}`);

  const db = new Database(DB_PATH, { readonly: true });

  // ===== 1. 载入两套配置 =====
  const tplA: any = db.prepare("SELECT * FROM prompt_templates WHERE name='材料标准数据提取'").get();
  const fcA: any = db.prepare("SELECT * FROM field_configs WHERE name='材料标准数据字段集'").get();
  const tplB: any = db.prepare("SELECT * FROM prompt_templates WHERE name='抗氢钢文献数据提取'").get();
  const fcB: any = db.prepare("SELECT * FROM field_configs WHERE name='抗氢钢文献数据字段集'").get();
  if (!tplA || !fcA || !tplB || !fcB) throw new Error('配置缺失');

  const CONFIGS = [
    { key: 'A_material', tplName: tplA.name, fcName: fcA.name,
      template: { systemPrompt: tplA.system_prompt, userPromptTemplate: tplA.user_prompt_template },
      fields: JSON.parse(fcA.fields) },
    { key: 'B_hydrogen', tplName: tplB.name, fcName: fcB.name,
      template: { systemPrompt: tplB.system_prompt, userPromptTemplate: tplB.user_prompt_template },
      fields: JSON.parse(fcB.fields) },
  ];
  for (const c of CONFIGS) log(`配置 ${c.key}: ${c.tplName} / ${c.fcName} 字段数=${Array.isArray(c.fields) ? c.fields.length : '?'}`);

  // ===== 2. 选样：严格全空任务，长度 3000-30000 =====
  const cands = db.prepare(`
    SELECT t.id, t.title, LENGTH(t.input_text) AS textLen, t.created_at, t.model_a
    FROM extraction_tasks t
    WHERE t.std_type='material'
      AND LENGTH(t.input_text) BETWEEN 3000 AND 30000
      AND EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id)
      AND NOT EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id AND r.result_json <> '[]')
    ORDER BY LENGTH(t.input_text) DESC
    LIMIT 600
  `).all() as any[];

  const buckets: Record<string, any[]> = { H: [], M: [], L: [] };
  for (const c of cands) buckets[classify(c.title)].push(c);

  // L 档（低相关）在按长度降序的候选池里偏少，单独从全量严格空任务中按关键词补充
  if (buckets.L.length < 6) {
    const extraL = db.prepare(`
      SELECT t.id, t.title, LENGTH(t.input_text) AS textLen, t.created_at, t.model_a
      FROM extraction_tasks t
      WHERE t.std_type='material'
        AND LENGTH(t.input_text) BETWEEN 3000 AND 30000
        AND (t.title LIKE '%技术经济%' OR t.title LIKE '%市场%' OR t.title LIKE '%管理%'
             OR t.title LIKE '%建筑%' OR t.title LIKE '%推荐%' OR t.title LIKE '%发展现状%'
             OR t.title LIKE '%信息化%' OR t.title LIKE '%选购%')
        AND EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id)
        AND NOT EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id AND r.result_json <> '[]')
      LIMIT 20
    `).all() as any[];
    const seen = new Set(buckets.L.map((x) => x.id));
    for (const e of extraL) if (!seen.has(e.id)) { buckets.L.push(e); seen.add(e.id); }
  }
  log(`候选 ${cands.length} 条 → H=${buckets.H.length} M=${buckets.M.length} L=${buckets.L.length}`);

  // 每档按长度分层取：H 取 4，M 取 3，L 取 3（尽量覆盖不同长度）
  const pick = (arr: any[], n: number) => {
    const out: any[] = [];
    const step = Math.max(1, Math.floor(arr.length / n));
    for (let i = 0; i < n && i * step < arr.length; i++) out.push(arr[i * step]);
    return out;
  };
  const samples = [...pick(buckets.H, 4), ...pick(buckets.M, 3), ...pick(buckets.L, 3)]
    .map((s) => ({ ...s, band: classify(s.title) }));
  log(`选定样本 ${samples.length} 条`);
  samples.forEach((s) => log(`  [${s.band}] ${s.id.slice(0, 8)} len=${s.textLen} ${(s.title || '').slice(0, 46)}`));

  // ===== 3. 阳性对照：历史有结果的 material 任务 =====
  const controls = db.prepare(`
    SELECT t.id, t.title, LENGTH(t.input_text) AS textLen
    FROM extraction_tasks t
    WHERE t.std_type='material'
      AND LENGTH(t.input_text) BETWEEN 3000 AND 30000
      AND EXISTS (SELECT 1 FROM extraction_results r WHERE r.task_id=t.id AND r.result_json <> '[]' AND LENGTH(r.result_json) > 20)
    LIMIT 2
  `).all() as any[];
  log(`阳性对照 ${controls.length} 条`);
  controls.forEach((c) => log(`  [CTRL] ${c.id.slice(0, 8)} len=${c.textLen} ${(c.title || '').slice(0, 46)}`));

  // ===== 4. 组装任务清单 =====
  const all: any[] = [];
  const textOf = (id: string) => {
    const row = db.prepare('SELECT input_text FROM extraction_tasks WHERE id=?').get(id) as any;
    const cleaned = sanitizeOcrText(row?.input_text || '');
    const trunc = truncateText(cleaned);
    let batches = splitText(trunc, { maxBatchSize: BATCH_SIZE, overlapSize: OVERLAP, splitByParagraph: true });
    if (batches.length < 2 && trunc.length > 2000) {
      const forced = Math.floor(trunc.length / 2) + 1;
      batches = splitText(trunc, { maxBatchSize: forced, overlapSize: OVERLAP, splitByParagraph: true });
    }
    return { textLen: trunc.length, batches };
  };

  for (const s of samples) {
    const t = textOf(s.id);
    for (const c of CONFIGS) {
      all.push({ kind: 'sample', band: s.band, sampleId: s.id, title: s.title, config: c.key, ...t });
    }
  }
  for (const c0 of controls) {
    const t = textOf(c0.id);
    all.push({ kind: 'control', band: 'CTRL', sampleId: c0.id, title: c0.title, config: 'A_material', ...t });
  }
  db.close();

  const manifest = {
    createdAt: new Date().toISOString(),
    model: MODEL,
    configs: CONFIGS.map((c) => ({ key: c.key, tplName: c.tplName, fcName: c.fcName, fieldCount: Array.isArray(c.fields) ? c.fields.length : 0 })),
    batchParams: { maxBatchSize: BATCH_SIZE, overlap: OVERLAP, maxTokens: MAX_TOKENS },
    jobs: all.map((j) => ({ kind: j.kind, band: j.band, sampleId: j.sampleId, config: j.config, textLen: j.textLen, batches: j.batches.length, title: j.title })),
  };
  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');
  log(`总调用单元 ${all.length} 个（含 ${all.reduce((a, j) => a + j.batches.length, 0)} 批次）`);

  if (DRY) { log('--dry 模式，结束'); return; }

  // ===== 5. 模型配置 =====
  const db2 = new Database(DB_PATH, { readonly: true });
  const mc = db2.prepare('SELECT api_key, base_url FROM model_configs WHERE provider=? AND model_id=? AND is_enabled=1 LIMIT 1')
    .get(MODEL.provider, MODEL.modelId) as any;
  db2.close();
  if (!mc) throw new Error(`未找到模型配置 ${MODEL.provider}/${MODEL.modelId}`);

  const provider = createProvider({
    provider: MODEL.provider, apiKey: mc.api_key, baseUrl: mc.base_url,
    modelId: MODEL.modelId, maxTokens: MAX_TOKENS,
  });

  const RAW = path.join(OUT_DIR, 'raw');
  fs.mkdirSync(RAW, { recursive: true });

  // ===== 6. 执行 =====
  const results: any[] = [];
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= all.length) return;
      const job = all[idx];
      const tag = `${job.config}__${job.sampleId.slice(0, 8)}`;
      const outFile = path.join(RAW, `${tag}.json`);
      if (fs.existsSync(outFile)) {
        const cached = JSON.parse(fs.readFileSync(outFile, 'utf-8'));
        results.push(cached);
        log(`跳过（已完成）${tag}`);
        continue;
      }

      const cfg = CONFIGS.find((c) => c.key === job.config)!;
      const t0 = Date.now();
      const batchOut: any[] = [];
      let bc = 0;
      async function bw() {
        while (true) {
          const bi = bc++;
          if (bi >= job.batches.length) return;
          const text = job.batches[bi];
          const messages = buildExtractionMessages(cfg.fields, cfg.template, text);
          let ok = false; let err = '';
          for (let attempt = 0; attempt <= MAX_RETRY; attempt++) {
            try {
              const res: any = await withTimeout(
                provider.chat({
                  model: MODEL.modelId, messages, temperature: 0.1,
                  responseFormat: 'json', maxTokens: MAX_TOKENS, disableThinking: true,
                }), CALL_TIMEOUT_MS, `${tag}#${bi}`);
              const records = extractJsonFromContent(res.content || '');
              batchOut[bi] = { index: bi, ok: true, ms: 0, recordCount: records.length, rawLen: (res.content || '').length, records };
              ok = true; break;
            } catch (e: any) {
              err = e.message || String(e);
              if (attempt < MAX_RETRY) await sleep(1500);
            }
          }
          if (!ok) batchOut[bi] = { index: bi, ok: false, error: err, recordCount: 0, records: [] };
        }
      }
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, job.batches.length) }, () => bw()));

      const flat = batchOut.flatMap((b) => b?.records || []);
      const nonEmptyFields = new Set<string>();
      for (const r of flat) {
        if (!r || typeof r !== 'object') continue;
        for (const [k, v] of Object.entries(r)) {
          if (v !== null && v !== undefined && String(v).trim() !== '' && String(v) !== 'null') nonEmptyFields.add(k);
        }
      }
      const grades = new Set<string>();
      for (const r of flat) {
        for (const k of ['gradeName', 'grade_name', 'steelGrade', '牌号', 'materialName']) {
          const v = (r as any)?.[k];
          if (v && String(v).trim()) grades.add(String(v).trim());
        }
      }

      const rec = {
        kind: job.kind, band: job.band, sampleId: job.sampleId, config: job.config, title: job.title,
        textLen: job.textLen, batchCount: job.batches.length,
        okBatches: batchOut.filter((b) => b?.ok).length,
        failBatches: batchOut.filter((b) => b && !b.ok).length,
        totalRecords: flat.length,
        nonEmptyFieldCount: nonEmptyFields.size,
        grades: [...grades],
        ms: Date.now() - t0,
        batches: batchOut.map((b) => ({ index: b.index, ok: b.ok, recordCount: b.recordCount, rawLen: b.rawLen, error: b.error })),
        records: flat,
      };
      fs.writeFileSync(outFile, JSON.stringify(rec, null, 2), 'utf-8');
      results.push(rec);
      log(`✓ ${tag}  记录=${flat.length} 字段=${nonEmptyFields.size} 牌号=${[...grades].join('/') || '-'} 批次=${rec.okBatches}/${rec.batchCount}`);
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, all.length) }, () => worker()));

  // ===== 7. 汇总 =====
  const byKey = new Map<string, any>();
  for (const r of results) byKey.set(`${r.band}|${r.sampleId.slice(0, 8)}|${r.config}`, r);

  const summary: any[] = [];
  for (const s of samples) {
    const row: any = { band: s.band, sampleId: s.id.slice(0, 8), title: s.title, textLen: textOfCache[s.id] };
    for (const c of CONFIGS) {
      const r = byKey.get(`${s.band}|${s.id.slice(0, 8)}|${c.key}`);
      row[c.key] = r ? { records: r.totalRecords, fields: r.nonEmptyFieldCount, grades: r.grades.length } : null;
    }
    summary.push(row);
  }
  for (const c0 of controls) {
    const r = byKey.get(`CTRL|${c0.id.slice(0, 8)}|A_material`);
    summary.push({ band: 'CTRL', sampleId: c0.id.slice(0, 8), title: c0.title, A_material: r ? { records: r.totalRecords, fields: r.nonEmptyFieldCount, grades: r.grades.length } : null });
  }

  const stat = (pred: (r: any) => boolean) => {
    const sel = results.filter(pred);
    return { n: sel.length, hit: sel.filter((r) => r.totalRecords > 0).length, records: sel.reduce((a, r) => a + r.totalRecords, 0) };
  };
  const finalOut = {
    createdAt: new Date().toISOString(),
    model: MODEL.label,
    overall: {
      A: stat((r) => r.config === 'A_material' && r.kind === 'sample'),
      B: stat((r) => r.config === 'B_hydrogen' && r.kind === 'sample'),
      CTRL: stat((r) => r.kind === 'control'),
    },
    byBand: {
      H: { A: stat((r) => r.config === 'A_material' && r.band === 'H'), B: stat((r) => r.config === 'B_hydrogen' && r.band === 'H') },
      M: { A: stat((r) => r.config === 'A_material' && r.band === 'M'), B: stat((r) => r.config === 'B_hydrogen' && r.band === 'M') },
      L: { A: stat((r) => r.config === 'A_material' && r.band === 'L'), B: stat((r) => r.config === 'B_hydrogen' && r.band === 'L') },
    },
    rows: summary,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'result.json'), JSON.stringify(finalOut, null, 2), 'utf-8');
  log('=== 汇总 ===');
  log(JSON.stringify(finalOut.overall));
  log(JSON.stringify(finalOut.byBand));
  log(`result.json → ${path.join(OUT_DIR, 'result.json')}`);
}

const textOfCache: Record<string, number> = {};
async function bootstrap() {
  // 预取文本长度，供汇总使用
  const db = new Database(DB_PATH, { readonly: true });
  const rows = db.prepare('SELECT id, LENGTH(input_text) n FROM extraction_tasks WHERE std_type=\'material\'').all() as any[];
  for (const r of rows) textOfCache[r.id] = r.n;
  db.close();
  await main();
}
bootstrap().catch((e) => { console.error(e); process.exit(1); });
