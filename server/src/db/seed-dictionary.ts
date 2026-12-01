/**
 * 词典种子数据导入脚本
 * 将《材料大辞典 第二版》术语数据集、同义关系表导入 terms / term_relations 表。
 * 幂等：按 term 名查重，存在则更新，不存在则插入；同义关系去重跳过。
 *
 * 运行：npm run db:seed-dictionary
 */

import { db } from './index';
import { terms, termRelations } from './schema';
import { eq, and, sql } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

interface DictTerm {
  term: string;
  english: string | null;
  definition: string | null;
  see_also: string | null;
  category: string | null;
  subcategory: string | null;
  source: string | null;
  confidence: string | null;
}

interface SynonymRelation {
  alias: string;
  canonical: string;
  relation: string;
  source: string | null;
  evidence: string | null;
  canonical_in_dict: boolean;
  alias_in_dict: boolean;
}

const DICT_DIR = path.join(__dirname, '..', '..', 'data', 'dictionary');
const SOURCE = '材料大辞典 第二版';

function readJson<T>(filename: string): T[] {
  const filePath = path.join(DICT_DIR, filename);
  const content = fs.readFileSync(filePath, 'utf-8');
  return JSON.parse(content);
}

async function seedDictionary() {
  console.log('=== 开始导入《材料大辞典》术语库 ===\n');

  // ========== 1. 导入词条 ==========
  const dictTerms = readJson<DictTerm>('材料大辞典术语数据集_20260929.json');
  console.log(`读取词条: ${dictTerms.length} 条`);

  // 一次性读取现有词条，构建 term -> id 映射
  const existingTerms = await db.select({ id: terms.id, term: terms.term }).from(terms);
  const termIdMap = new Map<string, string>();
  for (const t of existingTerms) {
    termIdMap.set(t.term, t.id);
  }
  console.log(`现有词条: ${termIdMap.size} 条`);

  const toInsert: Array<typeof terms.$inferInsert> = [];
  const toUpdate: Array<{ id: string; englishName: string | null; definition: string | null; category: string | null; subcategory: string | null }> = [];
  let skippedCount = 0;

  for (const item of dictTerms) {
    const termName = (item.term || '').trim();
    if (!termName) {
      skippedCount++;
      continue;
    }

    const existingId = termIdMap.get(termName);
    if (existingId) {
      // 已存在 -> 更新
      toUpdate.push({
        id: existingId,
        englishName: item.english ?? null,
        definition: item.definition ?? null,
        category: item.category ?? null,
        subcategory: item.subcategory ?? null,
      });
    } else {
      // 不存在 -> 插入
      const id = randomUUID();
      termIdMap.set(termName, id);
      toInsert.push({
        id,
        term: termName,
        englishName: item.english ?? null,
        definition: item.definition ?? null,
        category: item.category ?? null,
        subcategory: item.subcategory ?? null,
        confidence: 'high',
        source: item.source ?? SOURCE,
      });
    }
  }

  // 批量插入
  const BATCH = 500;
  for (let i = 0; i < toInsert.length; i += BATCH) {
    const batch = toInsert.slice(i, i + BATCH);
    await db.insert(terms).values(batch);
  }

  // 逐条更新（数量通常较少）
  for (const u of toUpdate) {
    await db.update(terms).set({
      englishName: u.englishName,
      definition: u.definition,
      category: u.category,
      subcategory: u.subcategory,
    }).where(eq(terms.id, u.id));
  }

  console.log(`词条导入完成: 新增 ${toInsert.length}, 更新 ${toUpdate.length}, 跳过 ${skippedCount}`);

  // ========== 2. 导入同义关系 + 反推别名 ==========
  const synonymRelations = readJson<SynonymRelation>('材料大辞典同义关系表_20260929.json');
  console.log(`\n读取同义关系: ${synonymRelations.length} 条`);

  let relationInserted = 0;
  let relationSkipped = 0;

  // 反推 aliases: canonical -> alias[]
  const aliasesMap = new Map<string, string[]>();

  for (const rel of synonymRelations) {
    const canonicalName = (rel.canonical || '').trim();
    const aliasName = (rel.alias || '').trim();
    if (!canonicalName || !aliasName) continue;

    const canonicalId = termIdMap.get(canonicalName);
    const aliasId = termIdMap.get(aliasName);

    // 写入关系（需要 alias 与 canonical 都在词典中有词条）
    if (canonicalId && aliasId) {
      const existingRel = await db.select({ id: termRelations.id }).from(termRelations)
        .where(and(
          eq(termRelations.termAId, aliasId),
          eq(termRelations.termBId, canonicalId),
          eq(termRelations.relation, 'synonym'),
        ));

      if (existingRel.length === 0) {
        await db.insert(termRelations).values({
          id: randomUUID(),
          termAId: aliasId,
          termBId: canonicalId,
          relation: 'synonym',
          evidence: rel.evidence ?? null,
          confidence: 'high',
          source: rel.source ?? SOURCE,
        });
        relationInserted++;
      } else {
        relationSkipped++;
      }
    } else {
      relationSkipped++;
    }

    // 反推别名（canonical 在词典中即可，alias 是否独立成词不影响）
    if (canonicalId) {
      if (!aliasesMap.has(canonicalName)) {
        aliasesMap.set(canonicalName, []);
      }
      aliasesMap.get(canonicalName)!.push(aliasName);
    }
  }

  console.log(`同义关系导入完成: 新增 ${relationInserted}, 跳过 ${relationSkipped}`);

  // ========== 3. 写入 aliases_json ==========
  let aliasUpdated = 0;
  for (const [canonicalName, aliasList] of aliasesMap.entries()) {
    const canonicalId = termIdMap.get(canonicalName);
    if (!canonicalId) continue;
    const uniqueAliases = Array.from(new Set(aliasList));
    await db.update(terms).set({
      aliasesJson: JSON.stringify(uniqueAliases),
    }).where(eq(terms.id, canonicalId));
    aliasUpdated++;
  }

  console.log(`别名反推写入: ${aliasUpdated} 个规范词条`);

  // ========== 汇总 ==========
  const [{ count: totalTerms }] = await db.select({ count: sql<number>`count(*)` }).from(terms);
  const [{ count: totalRelations }] = await db.select({ count: sql<number>`count(*)` }).from(termRelations);

  console.log('\n=== 术语库导入完成 ===');
  console.log(`terms 表总计: ${totalTerms} 条`);
  console.log(`term_relations 表总计: ${totalRelations} 条`);
}

seedDictionary()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ 导入失败:', err);
    process.exit(1);
  });
