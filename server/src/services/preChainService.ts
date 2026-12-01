/**
 * 前置知识链路（pre_chain）服务
 *
 * 在结构化提取之前，为每个文件产出个性化知识脉络 chainJson（nodes[] + edges[]）。
 * 两阶段梳理（对齐整体设计文档 §5.2）：
 *   阶段 A — 意图链：Scenario → Problem → Hypothesis → Goal → Conclusion
 *   阶段 B — 方案细化链：Scheme / Experiment / Result + Composition / Process / Structure / Property
 *
 * 节点/边严格使用 researchChainTypes 的受控词表（12 节点 / 16 边）。
 * 每个 fileId 仅保留一条链路（按 fileId 幂等 upsert）。
 */

import { db } from '../db';
import { preChains, modelConfigs } from '../db/schema';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { createProvider, ModelConfig as ProviderModelConfig } from './llm';
import { getPresetByType } from './presetService';
import { isValidNodeType, isValidEdgeType, NODE_TYPES, EDGE_TYPES } from './researchChainTypes';
import { logger } from '../utils/logger';

export interface ChainNode {
  id: string;
  type: string;
  label: string;
  role?: string | null;
  category?: string | null;
  material_role?: 'target' | 'comparison' | 'unknown';
  confidence?: string;
  source_anchor?: string;
}

export interface ChainEdge {
  source: string;
  target: string;
  type: string;
  derivation?: string;
}

export interface ChainJson {
  nodes: ChainNode[];
  edges: ChainEdge[];
}

export interface GeneratePreChainInput {
  fileId: string;
  taskId?: string;
  presetType?: string;
  inputText: string;
  modelId?: string;
}

/** 单阶段文本上限（字符），避免超出上下文 */
const STAGE_A_CHAR_LIMIT = 8000;
const STAGE_B_CHAR_LIMIT = 12000;

/**
 * 单阶段输出 token 上限。
 * 思考模式下一阶段实际输出可达 1.5 万 token（含思考），16384 会被截断导致 JSON 不完整，
 * 故统一放宽到 32768。
 */
const STAGE_MAX_TOKENS = 32768;

/**
 * 生成前置知识链路。
 * 异步执行（由路由以 202 受理），完成后 pre_chains 表有记录。
 */
export async function generatePreChain(input: GeneratePreChainInput): Promise<{ id: string }> {
  const { fileId, taskId, inputText } = input;

  // 1. 解析预设（缺省用 paper 的通用提示词）
  let presetType = input.presetType;
  if (!presetType) {
    presetType = 'paper';
  }
  const preset = await getPresetByType(presetType);
  const stagePrompts = preset?.stagePrompts ?? { stageA: '', stageB: '' };

  // 2. 解析模型
  const modelConfig = await resolveModelConfig(input.modelId);
  const isMock = input.modelId === 'mock';

  // 3. 阶段 A：意图链
  let stageANodes: ChainNode[] = [];
  let stageAEdges: ChainEdge[] = [];
  let intentSummary = '';
  try {
    const contentA = await callStage({
      stage: 'A',
      promptTemplate: stagePrompts.stageA,
      text: sliceForStage(inputText, 'A'),
      modelConfig,
      isMock,
    });
    const parsedA = parseJsonObject(contentA);
    stageANodes = normalizeNodes(parsedA.nodes);
    stageAEdges = normalizeEdges(parsedA.edges, stageANodes);
    intentSummary = typeof parsedA.intent_summary === 'string' ? parsedA.intent_summary : '';
  } catch (err: any) {
    logger.error(`[pre_chain] 阶段A失败 fileId=${fileId}: ${(err as Error)?.message || err}`);
  }

  // 4. 阶段 B：方案细化链
  let stageBNodes: ChainNode[] = [];
  let stageBEdges: ChainEdge[] = [];
  let stageBFailed = false;
  try {
    const contentB = await callStage({
      stage: 'B',
      promptTemplate: stagePrompts.stageB,
      text: sliceForStage(inputText, 'B'),
      modelConfig,
      isMock,
    });
    const parsedB = parseJsonObject(contentB);
    stageBNodes = normalizeNodes(parsedB.nodes);
    stageBEdges = normalizeEdges(parsedB.edges, stageBNodes);
  } catch (err: any) {
    stageBFailed = true;
    logger.error(`[pre_chain] 阶段B失败 fileId=${fileId}: ${(err as Error)?.message || err}`);
  }

  // 5. 合并（节点按 id 去重）
  const nodeMap = new Map<string, ChainNode>();
  for (const n of [...stageANodes, ...stageBNodes]) {
    if (!nodeMap.has(n.id)) nodeMap.set(n.id, n);
  }
  const mergedNodes = Array.from(nodeMap.values());

  const edgeKeySet = new Set<string>();
  const mergedEdges: ChainEdge[] = [];
  for (const e of [...stageAEdges, ...stageBEdges]) {
    const key = `${e.source}->${e.target}::${e.type}`;
    if (!edgeKeySet.has(key)) {
      edgeKeySet.add(key);
      mergedEdges.push(e);
    }
  }

  // 6. 置信度：两阶段都成功且节点非空为 high，否则 medium/low
  let confidence = 'high';
  if (mergedNodes.length === 0) {
    confidence = 'low';
  } else if (stageBFailed || mergedNodes.length < 3) {
    confidence = 'medium';
  }

  const chainJson: ChainJson = { nodes: mergedNodes, edges: mergedEdges };

  // 7. 按 fileId 幂等 upsert
  const [existing] = await db
    .select({ id: preChains.id })
    .from(preChains)
    .where(eq(preChains.fileId, fileId));

  const id = existing?.id ?? randomUUID();
  if (existing) {
    await db.update(preChains).set({
      taskId: taskId ?? null,
      chainJson: JSON.stringify(chainJson),
      intentSummary: intentSummary || null,
      confidence,
    }).where(eq(preChains.id, id));
  } else {
    await db.insert(preChains).values({
      id,
      fileId,
      taskId: taskId ?? null,
      chainJson: JSON.stringify(chainJson),
      intentSummary: intentSummary || null,
      confidence,
    });
  }

  logger.info(`[pre_chain] 完成 fileId=${fileId}, 节点=${mergedNodes.length}, 边=${mergedEdges.length}, 置信度=${confidence}`);
  return { id };
}

/** 按 fileId 查询前置链路 */
export async function getPreChainByFileId(fileId: string) {
  const [row] = await db.select().from(preChains).where(eq(preChains.fileId, fileId));
  if (!row) return null;
  let chainJson: ChainJson = { nodes: [], edges: [] };
  try {
    chainJson = JSON.parse(row.chainJson);
  } catch {
    chainJson = { nodes: [], edges: [] };
  }
  return {
    id: row.id,
    fileId: row.fileId,
    taskId: row.taskId,
    chainJson,
    intentSummary: row.intentSummary,
    confidence: row.confidence,
    createdAt: row.createdAt,
  };
}

// ================================================================
// 内部实现
// ================================================================

interface StageCallInput {
  stage: 'A' | 'B';
  promptTemplate: string;
  text: string;
  modelConfig: ProviderModelConfig | null;
  isMock: boolean;
}

/** 调用模型执行单阶段梳理，返回原始文本 */
async function callStage(input: StageCallInput): Promise<string> {
  if (input.isMock) {
    return mockStageContent(input.stage);
  }
  if (!input.modelConfig) {
    throw new Error('无可用的模型配置，请先在模型管理中配置并启用模型');
  }

  const prompt = buildPrompt(input.stage, input.promptTemplate, input.text);
  const provider = createProvider(input.modelConfig);
  const result = await provider.chat({
    model: input.modelConfig.modelId,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.1,
    responseFormat: 'json',
    // 关闭思考模式：链路梳理属结构化抽取，无需思维链；可省去 70%+ 的输出 token 成本
    disableThinking: true,
    maxTokens: STAGE_MAX_TOKENS,
  });
  return result.content;
}

/** 组装提示词：优先用预设模板，缺省走内置兜底模板 */
function buildPrompt(stage: 'A' | 'B', presetTemplate: string, text: string): string {
  const template = (presetTemplate && presetTemplate.trim())
    ? presetTemplate
    : (stage === 'A' ? DEFAULT_STAGE_A : DEFAULT_STAGE_B);

  // 注入受控词表说明（保证模型用对类型名）
  const vocab = stage === 'A'
    ? `可选节点类型：Scenario, Problem, Hypothesis, Goal, Conclusion\n可选边类型：${EDGE_TYPES.filter(e => e.kind === 'narration').map(e => e.type).join(', ')}`
    : `可选节点类型：Scheme, Experiment, Result, Composition, Process, Structure, Property\n可选边类型：${EDGE_TYPES.filter(e => e.kind !== 'narration').map(e => e.type).join(', ')}`;

  const prompt = `${template}\n\n### 受控词表\n${vocab}`;
  return prompt.includes('{text}') ? prompt.replace('{text}', text) : `${prompt}\n\n### 待梳理文本\n${text}`;
}

/** 按阶段截取文本：A 取首尾（摘要/前言/结论），B 取中段（方法/实验/结果） */
function sliceForStage(text: string, stage: 'A' | 'B'): string {
  const t = (text || '').trim();
  if (!t) return '';
  if (stage === 'A') {
    if (t.length <= STAGE_A_CHAR_LIMIT) return t;
    const head = t.slice(0, Math.floor(STAGE_A_CHAR_LIMIT * 0.65));
    const tail = t.slice(t.length - Math.floor(STAGE_A_CHAR_LIMIT * 0.35));
    return `${head}\n\n……（中间省略）……\n\n${tail}`;
  }
  if (t.length <= STAGE_B_CHAR_LIMIT) return t;
  const start = Math.floor(t.length * 0.2);
  return t.slice(start, start + STAGE_B_CHAR_LIMIT);
}

/** 容错解析 JSON 对象（兼容 markdown 代码块 / 前后噪声 / 尾逗号） */
function parseJsonObject(content: string): any {
  if (!content || typeof content !== 'string') return {};

  let str = content.trim();
  const codeBlock = str.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlock) str = codeBlock[1].trim();

  try {
    return JSON.parse(str);
  } catch {
    // 提取首个 { 到末个 } 的片段
    const start = str.indexOf('{');
    const end = str.lastIndexOf('}');
    if (start >= 0 && end > start) {
      let candidate = str.slice(start, end + 1);
      candidate = candidate.replace(/,\s*([\]}])/g, '$1'); // 去尾逗号
      try {
        return JSON.parse(candidate);
      } catch {
        return {};
      }
    }
    return {};
  }
}

/** 校验并规范化节点数组（丢弃非法类型、补 id） */
function normalizeNodes(raw: unknown): ChainNode[] {
  if (!Array.isArray(raw)) return [];
  const nodes: ChainNode[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const type = String((item as any).type || '').trim();
    if (!isValidNodeType(type)) continue;
    const label = String((item as any).label || (item as any).text || '').trim();
    if (!label) continue;
    const id = String((item as any).id || `${type}_${label.slice(0, 30)}`).trim();
    nodes.push({
      id,
      type,
      label,
      role: (item as any).role ?? null,
      category: (item as any).category ?? null,
      material_role: (item as any).material_role ?? undefined,
      confidence: (item as any).confidence ?? undefined,
      source_anchor: (item as any).source_anchor ?? undefined,
    });
  }
  return nodes;
}

/** 校验并规范化边数组（丢弃非法类型与悬空引用的边） */
function normalizeEdges(raw: unknown, nodes: ChainNode[]): ChainEdge[] {
  if (!Array.isArray(raw)) return [];
  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges: ChainEdge[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const type = String((item as any).type || '').trim();
    if (!isValidEdgeType(type)) continue;
    const source = String((item as any).source || '').trim();
    const target = String((item as any).target || '').trim();
    if (!source || !target) continue;
    if (!nodeIds.has(source) || !nodeIds.has(target)) continue;
    edges.push({
      source,
      target,
      type,
      derivation: (item as any).derivation ?? undefined,
    });
  }
  return edges;
}

/** 解析用于 pre_chain 的模型配置：优先指定 id，其次默认启用的 DeepSeek Flash，最后任一启用模型 */
async function resolveModelConfig(modelId?: string): Promise<ProviderModelConfig | null> {
  if (modelId && modelId !== 'mock') {
    const [row] = await db.select().from(modelConfigs).where(eq(modelConfigs.id, modelId));
    if (row) return toProviderConfig(row);
  }

  const enabled = await db
    .select()
    .from(modelConfigs)
    .where(eq(modelConfigs.isEnabled, 1));

  if (enabled.length === 0) return null;
  // 链路梳理为轻量结构化抽取，优先用 Flash 档控制成本；无 Flash 时回退到其他 DeepSeek
  const preferred =
    enabled.find((m) => m.provider === 'deepseek' && /flash/i.test(m.modelId)) ||
    enabled.find((m) => m.provider === 'deepseek') ||
    enabled[0];
  return toProviderConfig(preferred);
}

function toProviderConfig(row: typeof modelConfigs.$inferSelect): ProviderModelConfig {
  return {
    provider: row.provider,
    apiKey: row.apiKey,
    secretKey: row.secretKey || undefined,
    baseUrl: row.baseUrl || undefined,
    modelId: row.modelId,
    maxTokens: row.maxTokens || undefined,
  };
}

/** mock 阶段的确定性输出，用于无 API 时验证链路流程 */
function mockStageContent(stage: 'A' | 'B'): string {
  if (stage === 'A') {
    return JSON.stringify({
      nodes: [
        { id: 'Scenario_mock', type: 'Scenario', label: 'mock 应用场景', source_anchor: 'mock' },
        { id: 'Problem_mock', type: 'Problem', label: 'mock 待解决问题', source_anchor: 'mock' },
        { id: 'Goal_mock', type: 'Goal', label: 'mock 研究目标', source_anchor: 'mock' },
        { id: 'Conclusion_mock', type: 'Conclusion', label: 'mock 结论', source_anchor: 'mock' },
      ],
      edges: [
        { source: 'Scenario_mock', target: 'Goal_mock', type: 'SETS_GOAL' },
        { source: 'Problem_mock', target: 'Goal_mock', type: 'SETS_GOAL' },
        { source: 'Goal_mock', target: 'Conclusion_mock', type: 'CONCLUDES' },
      ],
      intent_summary: '为了研究 mock 场景，针对 mock 问题，确定 mock 目标，得到 mock 结论。',
    });
  }
  return JSON.stringify({
    nodes: [
      { id: 'Composition_mock', type: 'Composition', label: 'mock 成分', material_role: 'target', source_anchor: 'mock' },
      { id: 'Process_mock', type: 'Process', label: 'mock 工艺', material_role: 'target', source_anchor: 'mock' },
      { id: 'Structure_mock', type: 'Structure', label: 'mock 结构', material_role: 'target', source_anchor: 'mock' },
      { id: 'Property_mock', type: 'Property', label: 'mock 性能', material_role: 'target', source_anchor: 'mock' },
    ],
    edges: [
      { source: 'Composition_mock', target: 'Process_mock', type: 'CONSTRAINS' },
      { source: 'Process_mock', target: 'Structure_mock', type: 'GENERATES' },
      { source: 'Structure_mock', target: 'Property_mock', type: 'DETERMINES' },
    ],
  });
}

/** 兜底提示词（预设缺失时使用） */
const DEFAULT_STAGE_A = `你是材料科学知识链路梳理专家。请从文本中提取"意图链"节点（Scenario/Problem/Hypothesis/Goal/Conclusion）。
输出 JSON：{"nodes":[{"id","type","label","source_anchor"}],"edges":[{"source","target","type"}],"intent_summary":"..."}
仅提取原文明确存在的信息，不得编造。

### 待梳理文本
{text}`;

const DEFAULT_STAGE_B = `你是材料科学知识链路梳理专家。请从文本中提取"方案细化链"与材料因果节点（Scheme/Experiment/Result/Composition/Process/Structure/Property）。
输出 JSON：{"nodes":[{"id","type","label","material_role","source_anchor"}],"edges":[{"source","target","type"}]}
仅提取原文明确存在的信息，不得编造。

### 待梳理文本
{text}`;

/** 词表导出（供前端展示/校验） */
export function getVocabulary() {
  return { nodeTypes: NODE_TYPES, edgeTypes: EDGE_TYPES };
}