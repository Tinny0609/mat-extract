/**
 * 资料类型知识结构预设服务
 *
 * 职责：
 *  - knowledge_presets 的 CRUD
 *  - 按 presetType 查询解析后的预设（chapterRules / stagePrompts / zoneMapping）
 *  - 资料类型识别（detectPresetType）：基于章节特征词的轻量规则匹配
 */

import { db } from '../db';
import { knowledgePresets } from '../db/schema';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';

export interface PresetStagePrompts {
  stageA: string;
  stageB: string;
}

export interface PresetChapterRule {
  key: string;
  patterns: string[];
  stage?: 'A' | 'B';
  mapToZone?: string;
}

export interface ResolvedPreset {
  id: string;
  presetType: string;
  name: string;
  chapterRules: { sections: PresetChapterRule[] };
  stagePrompts: PresetStagePrompts;
  zoneMapping: Record<string, unknown> | null;
  enabled: number;
}

export interface CreatePresetInput {
  presetType: string;
  name: string;
  chapterRulesJson?: string;
  promptTemplate?: string;
  zoneMappingJson?: string;
  enabled?: number;
}

/** 列出所有预设（可选仅启用） */
export async function listPresets(enabledOnly = false) {
  const rows = await db.select().from(knowledgePresets).orderBy(knowledgePresets.presetType);
  return rows
    .filter((r) => (enabledOnly ? r.enabled === 1 : true))
    .map((r) => ({
      id: r.id,
      presetType: r.presetType,
      name: r.name,
      enabled: r.enabled,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
}

/** 按 presetType 查询并解析预设 */
export async function getPresetByType(presetType: string): Promise<ResolvedPreset | null> {
  const [row] = await db
    .select()
    .from(knowledgePresets)
    .where(eq(knowledgePresets.presetType, presetType));
  if (!row) return null;
  return resolvePreset(row);
}

/** 按 id 查询并解析预设 */
export async function getPresetById(id: string): Promise<ResolvedPreset | null> {
  const [row] = await db.select().from(knowledgePresets).where(eq(knowledgePresets.id, id));
  if (!row) return null;
  return resolvePreset(row);
}

/** 新增预设（presetType 唯一） */
export async function createPreset(input: CreatePresetInput) {
  const existing = await db
    .select({ id: knowledgePresets.id })
    .from(knowledgePresets)
    .where(eq(knowledgePresets.presetType, input.presetType));
  if (existing.length > 0) {
    return { conflict: true, id: existing[0].id };
  }
  const id = randomUUID();
  await db.insert(knowledgePresets).values({
    id,
    presetType: input.presetType,
    name: input.name,
    chapterRulesJson: input.chapterRulesJson ?? null,
    promptTemplate: input.promptTemplate ?? null,
    zoneMappingJson: input.zoneMappingJson ?? null,
    enabled: input.enabled ?? 1,
  });
  return { conflict: false, id };
}

/** 更新预设 */
export async function updatePreset(id: string, input: Partial<CreatePresetInput>) {
  const [existing] = await db
    .select({ id: knowledgePresets.id })
    .from(knowledgePresets)
    .where(eq(knowledgePresets.id, id));
  if (!existing) return false;

  await db.update(knowledgePresets).set({
    ...(input.name !== undefined && { name: input.name }),
    ...(input.chapterRulesJson !== undefined && { chapterRulesJson: input.chapterRulesJson }),
    ...(input.promptTemplate !== undefined && { promptTemplate: input.promptTemplate }),
    ...(input.zoneMappingJson !== undefined && { zoneMappingJson: input.zoneMappingJson }),
    ...(input.enabled !== undefined && { enabled: input.enabled }),
    updatedAt: new Date().toISOString(),
  }).where(eq(knowledgePresets.id, id));
  return true;
}

/**
 * 资料类型识别（轻量规则）：按预设的章节特征词匹配，命中最多者胜出。
 * 用于流水线 Step 0，识别不确定时可回退到调用方给定的默认值。
 */
export async function detectPresetType(text: string): Promise<{ presetType: string; score: number } | null> {
  if (!text || !text.trim()) return null;

  const presets = await db
    .select({ presetType: knowledgePresets.presetType, chapterRulesJson: knowledgePresets.chapterRulesJson })
    .from(knowledgePresets)
    .where(eq(knowledgePresets.enabled, 1));

  let best: { presetType: string; score: number } | null = null;

  for (const p of presets) {
    let rules: { sections?: PresetChapterRule[] } = {};
    try {
      rules = p.chapterRulesJson ? JSON.parse(p.chapterRulesJson) : {};
    } catch {
      continue;
    }
    const sections = rules.sections || [];
    let score = 0;
    for (const sec of sections) {
      for (const pattern of sec.patterns || []) {
        let hit = false;
        try {
          hit = new RegExp(pattern, 'i').test(text);
        } catch {
          hit = text.includes(pattern);
        }
        if (hit) {
          score += 1;
          break; // 同一章节命中一次即可
        }
      }
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { presetType: p.presetType, score };
    }
  }

  return best;
}

/** 将数据库行解析为结构化预设 */
function resolvePreset(row: typeof knowledgePresets.$inferSelect): ResolvedPreset {
  let chapterRules: { sections: PresetChapterRule[] } = { sections: [] };
  try {
    chapterRules = row.chapterRulesJson ? JSON.parse(row.chapterRulesJson) : { sections: [] };
  } catch {
    chapterRules = { sections: [] };
  }

  let stagePrompts: PresetStagePrompts = { stageA: '', stageB: '' };
  if (row.promptTemplate) {
    try {
      const parsed = JSON.parse(row.promptTemplate);
      stagePrompts = { stageA: parsed.stageA || '', stageB: parsed.stageB || '' };
    } catch {
      // 兼容纯文本模板：仅作为 stageA
      stagePrompts = { stageA: row.promptTemplate, stageB: '' };
    }
  }

  let zoneMapping: Record<string, unknown> | null = null;
  if (row.zoneMappingJson) {
    try {
      zoneMapping = JSON.parse(row.zoneMappingJson);
    } catch {
      zoneMapping = null;
    }
  }

  return {
    id: row.id,
    presetType: row.presetType,
    name: row.name,
    chapterRules,
    stagePrompts,
    zoneMapping,
    enabled: row.enabled,
  };
}