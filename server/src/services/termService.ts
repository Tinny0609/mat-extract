/**
 * 术语库服务层
 * 提供术语 CRUD、检索、关系查询。P0 聚焦词典底库的检索与关系查询。
 */

import { db } from '../db';
import { terms, termRelations } from '../db/schema';
import { eq, and, like, sql } from 'drizzle-orm';
import { randomUUID } from 'crypto';

export interface TermListQuery {
  page?: number;
  pageSize?: number;
  term?: string;
  category?: string;
  subcategory?: string;
  hasEnglish?: boolean;
}

export interface CreateTermInput {
  term: string;
  englishName?: string | null;
  aliases?: string[] | null;
  definition?: string | null;
  category?: string | null;
  subcategory?: string | null;
  confidence?: string | null;
  source?: string | null;
}

/** 术语列表 / 检索 */
export async function listTerms(query: TermListQuery) {
  const page = query.page && query.page >= 1 ? query.page : 1;
  const pageSize = query.pageSize && query.pageSize >= 1 ? Math.min(100, query.pageSize) : 20;
  const offset = (page - 1) * pageSize;

  const conditions = [];
  if (query.term) {
    conditions.push(like(terms.term, `%${query.term}%`));
  }
  if (query.category) {
    conditions.push(eq(terms.category, query.category));
  }
  if (query.subcategory) {
    conditions.push(eq(terms.subcategory, query.subcategory));
  }
  if (query.hasEnglish) {
    conditions.push(sql`${terms.englishName} IS NOT NULL AND ${terms.englishName} != ''`);
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const list = await db
    .select({
      id: terms.id,
      term: terms.term,
      englishName: terms.englishName,
      aliasesJson: terms.aliasesJson,
      definition: terms.definition,
      category: terms.category,
      subcategory: terms.subcategory,
      confidence: terms.confidence,
      source: terms.source,
    })
    .from(terms)
    .where(whereClause)
    .orderBy(terms.term)
    .limit(pageSize)
    .offset(offset);

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(terms)
    .where(whereClause);

  const data = list.map((t) => {
    const { aliasesJson, ...rest } = t;
    return {
      ...rest,
      aliases: aliasesJson ? safeParseArray(aliasesJson) : [],
    };
  });

  return {
    data,
    meta: { total: count, page, pageSize, totalPages: Math.ceil(count / pageSize) },
  };
}

/** 按 id 查询术语 */
export async function getTermById(id: string) {
  const [term] = await db.select().from(terms).where(eq(terms.id, id));
  if (!term) return null;
  return {
    ...term,
    aliases: term.aliasesJson ? safeParseArray(term.aliasesJson) : [],
  };
}

/** 单条新增术语（按 term 名去重） */
export async function createTerm(input: CreateTermInput) {
  const existing = await db
    .select({ id: terms.id })
    .from(terms)
    .where(eq(terms.term, input.term));

  if (existing.length > 0) {
    return { conflict: true, id: existing[0].id };
  }

  const id = randomUUID();
  await db.insert(terms).values({
    id,
    term: input.term,
    englishName: input.englishName ?? null,
    aliasesJson: input.aliases ? JSON.stringify(input.aliases) : null,
    definition: input.definition ?? null,
    category: input.category ?? null,
    subcategory: input.subcategory ?? null,
    confidence: input.confidence ?? 'medium',
    source: input.source ?? null,
  });

  return { conflict: false, id };
}

/** 查询术语关系（双向：作为别名 + 作为规范名） */
export async function getTermRelations(id: string) {
  // 作为别名（term_a_id），target 是规范名
  const asAlias = await db
    .select({
      relation: termRelations.relation,
      targetId: terms.id,
      targetTerm: terms.term,
      evidence: termRelations.evidence,
      confidence: termRelations.confidence,
    })
    .from(termRelations)
    .innerJoin(terms, eq(termRelations.termBId, terms.id))
    .where(eq(termRelations.termAId, id));

  // 作为规范名（term_b_id），target 是别名
  const asCanonical = await db
    .select({
      relation: termRelations.relation,
      targetId: terms.id,
      targetTerm: terms.term,
      evidence: termRelations.evidence,
      confidence: termRelations.confidence,
    })
    .from(termRelations)
    .innerJoin(terms, eq(termRelations.termAId, terms.id))
    .where(eq(termRelations.termBId, id));

  return [...asAlias, ...asCanonical];
}

function safeParseArray(json: string): string[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
