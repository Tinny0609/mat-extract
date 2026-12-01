import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { fieldConfigs } from '../db/schema';
import { v4 as uuidv4 } from 'uuid';
import { eq } from 'drizzle-orm';
import { FIELD_NORMALIZATION_MAP } from '../utils/fieldNormalization';

// 字段分类映射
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

export async function fieldRoutes(fastify: FastifyInstance) {
  // 获取字段归一化映射表
  fastify.get('/api/field-mappings', async () => {
    const mappings = Object.entries(FIELD_NORMALIZATION_MAP).map(([standard, variants]) => ({
      standardField: standard,
      category: FIELD_CATEGORY_MAP[standard] || '其他',
      variants,
      variantCount: variants.length,
    }));
    return { mappings, total: mappings.length };
  });
  fastify.get('/api/fields', async () => {
    const configs = await db.select().from(fieldConfigs).orderBy(fieldConfigs.createdAt);
    return {
      configs: configs.map(c => ({
        ...c,
        fields: (() => { try { return JSON.parse(c.fields || '[]'); } catch { return []; } })(),
        categories: c.categories ? (() => { try { return JSON.parse(c.categories); } catch { return null; } })() : null,
        isDefault: c.isDefault === 1,
      })),
    };
  });

  fastify.post('/api/fields', async (request, reply) => {
    const body = request.body as { name: string; fields: string[]; categories?: Record<string, string[]>; is_default?: boolean };

    const id = uuidv4();
    
    await db.insert(fieldConfigs).values({
      id,
      name: body.name,
      fields: JSON.stringify(body.fields),
      categories: body.categories ? JSON.stringify(body.categories) : undefined,
      isDefault: body.is_default ? 1 : 0,
    });

    return reply.status(201).send({ id });
  });

  fastify.put('/api/fields/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as { name?: string; fields?: string[]; categories?: Record<string, string[]>; is_default?: boolean };

    await db.update(fieldConfigs).set({
      ...(body.name && { name: body.name }),
      ...(body.fields && { fields: JSON.stringify(body.fields) }),
      ...(body.categories && { categories: JSON.stringify(body.categories) }),
      ...(body.is_default !== undefined && { isDefault: body.is_default ? 1 : 0 }),
      updatedAt: new Date().toISOString(),
    }).where(eq(fieldConfigs.id, id));

    return reply.send({ success: true });
  });

  fastify.delete('/api/fields/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    await db.delete(fieldConfigs).where(eq(fieldConfigs.id, id));
    return reply.status(204).send();
  });
}