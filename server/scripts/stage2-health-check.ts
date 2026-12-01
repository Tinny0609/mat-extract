/**
 * 阶段2a-前置：7 模型连通性与速度体检
 * 每个模型发 1 次最小请求，确认可用 + 关闭思考是否生效
 */
import Database from 'better-sqlite3';
import { createProvider } from '../src/services/llm';

const DB_PATH = 'D:/TRAE/mat-extract/server/data/mat-extract.db';

const TARGETS = [
  { label: 'qwen3.8-max', provider: 'dashscope', modelId: 'qwen3.8-max' },
  { label: 'qwen3.8-flash', provider: 'dashscope', modelId: 'qwen3.8-flash' },
  { label: 'glm-5.3', provider: 'dashscope', modelId: 'glm-5.3' },
  { label: 'deepseek-v4-pro', provider: 'deepseek', modelId: 'deepseek-v4-pro' },
  { label: 'deepseek-v4-flash', provider: 'deepseek', modelId: 'deepseek-v4-flash' },
  { label: 'kimi-k3', provider: 'moonshot', modelId: 'kimi-k3' },
  { label: 'hy4-preview', provider: 'hunyuan', modelId: 'hy4-preview' },
];

async function main() {
  const db = new Database(DB_PATH, { readonly: true });
  console.log('模型\t状态\t耗时\tprompt\tcompletion\t内容');
  console.log('-'.repeat(90));

  for (const t of TARGETS) {
    const row = db
      .prepare('SELECT api_key, base_url FROM model_configs WHERE provider=? AND model_id=? AND is_enabled=1 LIMIT 1')
      .get(t.provider, t.modelId) as any;
    if (!row) {
      console.log(`${t.label}\t配置缺失`);
      continue;
    }
    const p = createProvider({
      provider: t.provider,
      apiKey: row.api_key,
      baseUrl: row.base_url,
      modelId: t.modelId,
      maxTokens: 256,
    });
    const t0 = Date.now();
    try {
      const res: any = await Promise.race([
        p.chat({
          model: t.modelId,
          messages: [
            { role: 'system', content: '你是数据助手，只输出JSON。' },
            { role: 'user', content: '输出 {"ok":true,"name":"' + t.label + '"}' },
          ],
          temperature: 0.1,
          responseFormat: 'json',
          maxTokens: 256,
          disableThinking: true,
          reasoningEffort: t.modelId.startsWith('glm') ? 'low' : undefined,
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT(90s)')), 90000)),
      ]);
      const ms = Date.now() - t0;
      const content = (res.content || '').replace(/\n/g, ' ').slice(0, 60);
      console.log(
        `${t.label}\tOK\t${(ms / 1000).toFixed(1)}s\t${res.usage?.promptTokens ?? '?'}\t${res.usage?.completionTokens ?? '?'}\t${content}`
      );
    } catch (e: any) {
      console.log(`${t.label}\tFAIL(${Date.now() - t0}ms)\t${(e.message || String(e)).slice(0, 100)}`);
    }
  }
  db.close();
}

main().catch((e) => {
  console.error('FATAL: ' + (e?.message || e));
  process.exit(1);
});