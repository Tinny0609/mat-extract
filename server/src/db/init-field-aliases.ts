import { FIELD_NORMALIZATION_MAP } from '../utils/fieldNormalization';
import { db } from '../db';
import { knowledgeEntries } from '../db/schema';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

const FIELD_CATEGORY_MAP: Record<string, string> = {
  gradeName: '基础信息', testGroupId: '基础信息', testConditionType: '基础信息',
  samplingPosition: '基础信息', testTemperature: '基础信息',
  tensileStrength: '力学性能', yieldStrength: '力学性能', elongation: '力学性能',
  reductionArea: '力学性能', impactEnergy: '力学性能', hardnessHb: '力学性能',
  fractureToughnessKic: '力学性能', ctod: '力学性能',
  hydrogenEmbrittlementIndex: '氢脆相关', notchTensileStrength: '氢脆相关',
  notchTensileStrengthRatio: '氢脆相关', elongationLossAfterHydrogen: '氢脆相关',
  reductionAreaLossAfterHydrogen: '氢脆相关', reductionAreaRatio: '氢脆相关',
  elongationRatio: '氢脆相关', ductileAreaRatio: '氢脆相关', ctodRatio: '氢脆相关',
  hydrogenEnvironment: '氢环境', hydrogenPressure: '氢环境',
  hydrogenChargingMethod: '氢环境', hydrogenChargingTemp: '氢环境',
  hydrogenChargingTime: '氢环境', hydrogenDopingRatio: '氢环境',
  hydrogenConcentration: '氢环境', hydrogenConcentrationRatio: '氢环境',
  effectiveHydrogenDiffusivity: '氢渗透', apparentHydrogenSolubility: '氢渗透',
  hydrogenPermeability: '氢渗透', hydrogenConcentrationProfile: '氢渗透',
  surfaceAdsorbedHydrogenConcentration: '氢渗透', hicThresholdStress: '氢渗透',
  researchObject: '研究信息', researchObjectType: '研究信息',
  researchMethodName: '研究信息', researchMethodType: '研究信息',
  researchMethodDescription: '研究信息', testConclusionDescription: '研究信息',
  chemicalComposition: '材料信息', manufacturingProcessDescription: '材料信息',
  microstructure: '材料信息', microstructurePhaseComposition: '材料信息',
  microstructurePhaseMorphology: '材料信息', dislocationDensity: '材料信息',
  hydrogenTrapType: '材料信息',
  specimenOrientation: '试样信息', weldingProcess: '试样信息',
  fractureFeatureDesc: '断口分析',
  grainSize: '微观组织', phaseFraction: '微观组织', kamValue: '微观组织', trapDensity: '微观组织',
  heatTreatmentProcess: '工艺信息', hotWorkingProcess: '工艺信息',
  coolingMethod: '工艺信息', coolingRate: '工艺信息', rollingProcessDescription: '工艺信息',
  literatureTitle: '文献信息', literatureSource: '文献信息',
  formulaName: '公式相关', formulaLatex: '公式相关', parameterDescription: '公式相关',
  serialNo: '其他', fileName: '其他', keywords: '其他',
};

export async function initFieldAliasKnowledgeBase() {
  const existing = await db.select()
    .from(knowledgeEntries)
    .where(eq(knowledgeEntries.entryType, 'field_alias'));

  const aliases: Array<{ alias: string; canonical: string }> = [];
  const categoryCount: Record<string, number> = {};

  for (const [canonical, variants] of Object.entries(FIELD_NORMALIZATION_MAP)) {
    const category = FIELD_CATEGORY_MAP[canonical] || '其他';
    for (const variant of variants) {
      aliases.push({ alias: variant, canonical });
    }
    categoryCount[category] = (categoryCount[category] || 0) + variants.length;
  }

  const totalCanonical = Object.keys(FIELD_NORMALIZATION_MAP).length;
  const totalAliases = aliases.length;

  if (existing.length > 0) {
    // 检查是否需要更新（别名数量差异大于5个时更新）
    let needUpdate = false;
    for (const entry of existing) {
      try {
        const content = JSON.parse(entry.content);
        if (Array.isArray(content) && Math.abs(content.length - totalAliases) > 5) {
          needUpdate = true;
          break;
        }
      } catch {
        needUpdate = true;
      }
    }

    if (needUpdate) {
      // 更新所有 field_alias 条目
      for (const entry of existing) {
        await db.update(knowledgeEntries)
          .set({
            title: '文献提取字段别名映射表',
            content: JSON.stringify(aliases),
            metadataJson: JSON.stringify({
              category: '系统内置',
              source: 'builtin',
              totalAliases,
              totalCanonical,
              categories: categoryCount,
              updatedFromOldEntry: true,
            }),
          })
          .where(eq(knowledgeEntries.id, entry.id));
      }
      return {
        initialized: true,
        message: '字段别名知识库已更新',
        totalCanonical,
        totalAliases,
        categories: categoryCount,
        updated: true,
      };
    }

    return { initialized: false, message: '字段别名知识库已存在且无需更新' };
  }

  await db.insert(knowledgeEntries).values({
    id: uuidv4(),
    entryType: 'field_alias',
    title: '文献提取字段别名映射表',
    content: JSON.stringify(aliases),
    metadataJson: JSON.stringify({
      category: '系统内置',
      source: 'builtin',
      totalAliases,
      totalCanonical,
      categories: categoryCount,
    }),
  });

  return {
    initialized: true,
    totalCanonical,
    totalAliases,
    categories: categoryCount,
    updated: false,
  };
}
