import 'dotenv/config';
import { db } from './index';
import { promptTemplates, fieldConfigs } from './schema';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

/**
 * 压力容器文献材料数据全流程提取字段配置
 *
 * 设计理念：成分 → 工艺 → 结构 → 性能 全链路数据贯通
 * 覆盖范围：碳钢、低合金钢、不锈钢、镍基合金、钛合金等压力容器常用材料
 * 应用场景：ASME/GB压力容器标准研究文献、学术论文、技术报告
 */

const pressureVesselFields = [
  // ═══════════════════════════════════════════════════════
  // 1. 文献信息（含实验组链路标识）
  // ═══════════════════════════════════════════════════════
  { name: 'serialNo', label: '序号', type: 'text', category: '文献信息' },
  { name: 'fileName', label: '文件名', type: 'text', category: '文献信息' },
  { name: 'keywords', label: '关键词', type: 'text', category: '文献信息' },
  { name: 'researchObject', label: '研究对象', type: 'text', category: '文献信息' },
  { name: 'researchObjectType', label: '研究对象类型', type: 'text', category: '文献信息' },
  { name: 'researchMethodName', label: '研究方法名称', type: 'text', category: '文献信息' },
  { name: 'researchMethodType', label: '研究方法类型', type: 'text', category: '文献信息' },
  { name: 'researchMethodDesc', label: '研究方法描述', type: 'text', category: '文献信息' },
  { name: 'testGroupId', label: '实验组ID', type: 'text', category: '文献信息' },
  { name: 'experimentGroupNo', label: '实验组编号', type: 'text', category: '文献信息' },
  { name: 'parentGroupId', label: '父组ID', type: 'text', category: '文献信息' },
  { name: 'processState', label: '工艺状态', type: 'text', category: '文献信息' },
  { name: 'testConclusionDesc', label: '试验结论描述', type: 'text', category: '文献信息' },

  // ═══════════════════════════════════════════════════════
  // 2. 材料牌号
  // ═══════════════════════════════════════════════════════
  { name: 'gradeName', label: '牌号/钢种', type: 'text', category: '材料牌号' },
  { name: 'materialType', label: '材料类型', type: 'text', category: '材料牌号' },
  { name: 'standardNo', label: '对应标准号', type: 'text', category: '材料牌号' },

  // ═══════════════════════════════════════════════════════
  // 3. 化学成分（成分是全流程起点）
  // ═══════════════════════════════════════════════════════
  { name: 'Fe', label: 'Fe (%)', type: 'number', category: '化学成分' },
  { name: 'C', label: 'C (%)', type: 'number', category: '化学成分' },
  { name: 'Si', label: 'Si (%)', type: 'number', category: '化学成分' },
  { name: 'Mn', label: 'Mn (%)', type: 'number', category: '化学成分' },
  { name: 'P', label: 'P (%)', type: 'number', category: '化学成分' },
  { name: 'S', label: 'S (%)', type: 'number', category: '化学成分' },
  { name: 'Cr', label: 'Cr (%)', type: 'number', category: '化学成分' },
  { name: 'Ni', label: 'Ni (%)', type: 'number', category: '化学成分' },
  { name: 'Mo', label: 'Mo (%)', type: 'number', category: '化学成分' },
  { name: 'V', label: 'V (%)', type: 'number', category: '化学成分' },
  { name: 'Nb', label: 'Nb (%)', type: 'number', category: '化学成分' },
  { name: 'Ti', label: 'Ti (%)', type: 'number', category: '化学成分' },
  { name: 'N', label: 'N (%)', type: 'number', category: '化学成分' },
  { name: 'Al', label: 'Al (%)', type: 'number', category: '化学成分' },
  { name: 'Cu', label: 'Cu (%)', type: 'number', category: '化学成分' },
  { name: 'Co', label: 'Co (%)', type: 'number', category: '化学成分' },
  { name: 'W', label: 'W (%)', type: 'number', category: '化学成分' },
  { name: 'B', label: 'B (%)', type: 'number', category: '化学成分' },
  { name: 'Zr', label: 'Zr (%)', type: 'number', category: '化学成分' },
  { name: 'Ta', label: 'Ta (%)', type: 'number', category: '化学成分' },
  { name: 'Re', label: 'Re (%)', type: 'number', category: '化学成分' },
  { name: 'O', label: 'O (%)', type: 'number', category: '化学成分' },
  { name: 'H', label: 'H (ppm)', type: 'number', category: '化学成分' },
  { name: 'As', label: 'As (%)', type: 'number', category: '化学成分' },
  { name: 'Sn', label: 'Sn (%)', type: 'number', category: '化学成分' },
  { name: 'Sb', label: 'Sb (%)', type: 'number', category: '化学成分' },
  { name: 'chemRemark', label: '化学成分备注', type: 'text', category: '化学成分' },

  // ═══════════════════════════════════════════════════════
  // 4. 制造工艺（成分 → 结构的桥梁）
  // ═══════════════════════════════════════════════════════
  // 4.1 冶炼与成型
  { name: 'smeltingProcess', label: '冶炼工艺', type: 'text', category: '制造工艺' },
  { name: 'formingProcess', label: '成型工艺', type: 'text', category: '制造工艺' },
  { name: 'plateThickness', label: '钢板厚度(mm)', type: 'number', category: '制造工艺' },
  { name: 'productForm', label: '产品形态', type: 'text', category: '制造工艺' },

  // 4.2 热处理工艺
  { name: 'heatTreatmentDesc', label: '热处理工艺描述', type: 'text', category: '制造工艺' },
  { name: 'normalizingTemp', label: '正火温度(℃)', type: 'number', category: '制造工艺' },
  { name: 'normalizingTime', label: '正火保温时间(h)', type: 'number', category: '制造工艺' },
  { name: 'quenchingTemp', label: '淬火温度(℃)', type: 'number', category: '制造工艺' },
  { name: 'quenchingHoldTime', label: '淬火保温时间(min)', type: 'number', category: '制造工艺' },
  { name: 'quenchingMedium', label: '淬火介质', type: 'text', category: '制造工艺' },
  { name: 'temperingTemp', label: '回火温度(℃)', type: 'number', category: '制造工艺' },
  { name: 'temperingHoldTime', label: '回火保温时间(min)', type: 'number', category: '制造工艺' },
  { name: 'temperingCoolingMethod', label: '回火冷却方式', type: 'text', category: '制造工艺' },
  { name: 'solutionTemp', label: '固溶温度(℃)', type: 'number', category: '制造工艺' },
  { name: 'solutionHoldTime', label: '固溶保温时间(min)', type: 'number', category: '制造工艺' },
  { name: 'agingTemp', label: '时效温度(℃)', type: 'number', category: '制造工艺' },
  { name: 'agingHoldTime', label: '时效保温时间(min)', type: 'number', category: '制造工艺' },
  { name: 'stabilizationTemp', label: '稳定化温度(℃)', type: 'number', category: '制造工艺' },
  { name: 'stabilizationTime', label: '稳定化时间(min)', type: 'number', category: '制造工艺' },
  { name: 'coolingRate', label: '冷却速度(℃/s)', type: 'number', category: '制造工艺' },

  // 4.3 焊接工艺（压力容器核心工艺）
  { name: 'weldingMethod', label: '焊接方法', type: 'text', category: '制造工艺' },
  { name: 'weldingMaterial', label: '焊接材料/焊材', type: 'text', category: '制造工艺' },
  { name: 'weldingMaterialGrade', label: '焊材牌号', type: 'text', category: '制造工艺' },
  { name: 'preheatTemp', label: '预热温度(℃)', type: 'number', category: '制造工艺' },
  { name: 'interpassTemp', label: '层间温度(℃)', type: 'number', category: '制造工艺' },
  { name: 'pwhtTemp', label: '焊后热处理温度(℃)', type: 'number', category: '制造工艺' },
  { name: 'pwhtHoldTime', label: '焊后热处理保温时间(h)', type: 'number', category: '制造工艺' },
  { name: 'pwhtCoolingMethod', label: '焊后热处理冷却方式', type: 'text', category: '制造工艺' },
  { name: 'heatInput', label: '焊接热输入(kJ/cm)', type: 'number', category: '制造工艺' },
  { name: 'weldingPosition', label: '焊接位置', type: 'text', category: '制造工艺' },
  { name: 'postWeldCondition', label: '焊后状态', type: 'text', category: '制造工艺' },

  // ═══════════════════════════════════════════════════════
  // 5. 微观结构（工艺 → 性能的中间态）
  // ═══════════════════════════════════════════════════════
  { name: 'microstructureDesc', label: '金相组织描述', type: 'text', category: '微观结构' },
  { name: 'phaseComposition', label: '相组成', type: 'text', category: '微观结构' },
  { name: 'ferriteFraction', label: '铁素体含量(%)', type: 'number', category: '微观结构' },
  { name: 'pearliteFraction', label: '珠光体含量(%)', type: 'number', category: '微观结构' },
  { name: 'martensiteFraction', label: '马氏体含量(%)', type: 'number', category: '微观结构' },
  { name: 'bainiteFraction', label: '贝氏体含量(%)', type: 'number', category: '微观结构' },
  { name: 'austeniteFraction', label: '奥氏体含量(%)', type: 'number', category: '微观结构' },
  { name: 'deltaFerriteFraction', label: 'δ铁素体含量(%)', type: 'number', category: '微观结构' },
  { name: 'grainSize', label: '晶粒度/晶粒尺寸(μm)', type: 'number', category: '微观结构' },
  { name: 'grainSizeNo', label: '晶粒度级别', type: 'number', category: '微观结构' },
  { name: 'precipitatePhase', label: '析出相类型', type: 'text', category: '微观结构' },
  { name: 'precipitateSize', label: '析出相尺寸(nm)', type: 'number', category: '微观结构' },
  { name: 'carbideType', label: '碳化物类型', type: 'text', category: '微观结构' },
  { name: 'carbideDistribution', label: '碳化物分布', type: 'text', category: '微观结构' },
  { name: 'inclusionRating', label: '夹杂物评级', type: 'text', category: '微观结构' },
  { name: 'dislocationDensity', label: '位错密度(m⁻²)', type: 'number', category: '微观结构' },
  { name: 'kamAverage', label: 'KAM平均值', type: 'number', category: '微观结构' },

  // ═══════════════════════════════════════════════════════
  // 6. 试验条件
  // ═══════════════════════════════════════════════════════
  { name: 'testConditionType', label: '试验条件类型', type: 'text', category: '试验条件' },
  { name: 'samplingPosition', label: '取样位置', type: 'text', category: '试验条件' },
  { name: 'specimenOrientation', label: '试样取向', type: 'text', category: '试验条件' },
  { name: 'testTemperature', label: '试验温度(℃)', type: 'number', category: '试验条件' },
  { name: 'testEnvironment', label: '试验环境/介质', type: 'text', category: '试验条件' },
  { name: 'specimenSize', label: '试样尺寸(mm)', type: 'text', category: '试验条件' },
  { name: 'loadingMode', label: '加载方式', type: 'text', category: '试验条件' },
  { name: 'strainRate', label: '应变速率(s⁻¹)', type: 'number', category: '试验条件' },

  // ═══════════════════════════════════════════════════════
  // 7. 力学性能（基础性能）
  // ═══════════════════════════════════════════════════════
  { name: 'tensileStrength', label: '抗拉强度Rm(MPa)', type: 'number', category: '力学性能' },
  { name: 'yieldStrength', label: '屈服强度Rp0.2/Rel(MPa)', type: 'number', category: '力学性能' },
  { name: 'elongation', label: '伸长率A(%)', type: 'number', category: '力学性能' },
  { name: 'reductionArea', label: '断面收缩率Z(%)', type: 'number', category: '力学性能' },
  { name: 'youngModulus', label: '弹性模量E(GPa)', type: 'number', category: '力学性能' },
  { name: 'poissonRatio', label: '泊松比', type: 'number', category: '力学性能' },
  { name: 'impactEnergy', label: '冲击功AkV/J(J)', type: 'number', category: '力学性能' },
  { name: 'impactTemp', label: '冲击温度(℃)', type: 'number', category: '力学性能' },
  { name: 'hardnessHb', label: '硬度HBW', type: 'number', category: '力学性能' },
  { name: 'hardnessHv', label: '硬度HV', type: 'number', category: '力学性能' },
  { name: 'hardnessHrc', label: '硬度HRC', type: 'number', category: '力学性能' },

  // ═══════════════════════════════════════════════════════
  // 8. 断裂韧性（压力容器安全评定核心）
  // ═══════════════════════════════════════════════════════
  { name: 'fractureToughnessKIC', label: '断裂韧性KIC(MPa·m^1/2)', type: 'number', category: '断裂韧性' },
  { name: 'ctod', label: '裂纹尖端张开位移CTOD(mm)', type: 'number', category: '断裂韧性' },
  { name: 'jIntegral', label: 'J积分JIC(kJ/m²)', type: 'number', category: '断裂韧性' },
  { name: 'tensileStrengthRatio', label: '屈强比', type: 'number', category: '断裂韧性' },
  { name: 'referenceTemperatureT0', label: '参考温度T0(℃)', type: 'number', category: '断裂韧性' },
  { name: 'masterCurveIndex', label: '主曲线索引', type: 'number', category: '断裂韧性' },
  { name: 'fractureFeatureDesc', label: '断裂特征描述', type: 'text', category: '断裂韧性' },

  // ═══════════════════════════════════════════════════════
  // 9. 蠕变性能（高温压力容器关键）
  // ═══════════════════════════════════════════════════════
  { name: 'creepTemp', label: '蠕变试验温度(℃)', type: 'number', category: '蠕变性能' },
  { name: 'creepStress', label: '蠕变试验应力(MPa)', type: 'number', category: '蠕变性能' },
  { name: 'creepRuptureLife', label: '蠕变断裂寿命(h)', type: 'number', category: '蠕变性能' },
  { name: 'minCreepRate', label: '最小蠕变速率(%/h或h⁻¹)', type: 'number', category: '蠕变性能' },
  { name: 'tertiaryCreepRate', label: '三阶段蠕变速率(%/h)', type: 'number', category: '蠕变性能' },
  { name: 'creepElongation', label: '蠕变延伸率(%)', type: 'number', category: '蠕变性能' },
  { name: 'creepReductionArea', label: '蠕变断面收缩率(%)', type: 'number', category: '蠕变性能' },
  { name: 'creepStrength', label: '蠕变强度/许用应力(MPa)', type: 'number', category: '蠕变性能' },
  { name: 'larsonMillerParam', label: 'Larson-Miller参数', type: 'number', category: '蠕变性能' },

  // ═══════════════════════════════════════════════════════
  // 10. 疲劳性能（循环载荷压力容器）
  // ═══════════════════════════════════════════════════════
  { name: 'fatigueLife', label: '疲劳寿命(Nf/周次)', type: 'number', category: '疲劳性能' },
  { name: 'fatigueLimit', label: '疲劳极限(MPa)', type: 'number', category: '疲劳性能' },
  { name: 'fatigueStrengthCoeff', label: '疲劳强度系数(MPa)', type: 'number', category: '疲劳性能' },
  { name: 'fatigueStrengthExponent', label: '疲劳强度指数b', type: 'number', category: '疲劳性能' },
  { name: 'fatigueDuctilityCoeff', label: '疲劳延性系数', type: 'number', category: '疲劳性能' },
  { name: 'fatigueDuctilityExponent', label: '疲劳延性指数c', type: 'number', category: '疲劳性能' },
  { name: 'cyclicStressStrainCoeff', label: '循环强度系数K\'', type: 'number', category: '疲劳性能' },
  { name: 'cyclicStrainHardeningExp', label: '循环应变硬化指数n\'', type: 'number', category: '疲劳性能' },
  { name: 'stressAmplitude', label: '应力幅(MPa)', type: 'number', category: '疲劳性能' },
  { name: 'strainAmplitude', label: '应变幅(%)', type: 'number', category: '疲劳性能' },
  { name: 'maxStress', label: '最大应力(MPa)', type: 'number', category: '疲劳性能' },
  { name: 'minStress', label: '最小应力(MPa)', type: 'number', category: '疲劳性能' },
  { name: 'stressRatio', label: '应力比R', type: 'number', category: '疲劳性能' },
  { name: 'frequency', label: '加载频率(Hz)', type: 'number', category: '疲劳性能' },

  // ═══════════════════════════════════════════════════════
  // 11. 耐腐蚀性能（介质相容性）
  // ═══════════════════════════════════════════════════════
  { name: 'corrosionType', label: '腐蚀类型', type: 'text', category: '耐腐蚀性能' },
  { name: 'corrosionMedium', label: '腐蚀介质', type: 'text', category: '耐腐蚀性能' },
  { name: 'corrosionTemp', label: '腐蚀温度(℃)', type: 'number', category: '耐腐蚀性能' },
  { name: 'corrosionPressure', label: '腐蚀压力(MPa)', type: 'number', category: '耐腐蚀性能' },
  { name: 'corrosionRate', label: '腐蚀速率(mm/a)', type: 'number', category: '耐腐蚀性能' },
  { name: 'sccThresholdStress', label: 'SCC门槛应力(MPa)', type: 'number', category: '耐腐蚀性能' },
  { name: 'sccThresholdKISCC', label: '应力腐蚀门槛值KISCC(MPa·m^1/2)', type: 'number', category: '耐腐蚀性能' },
  { name: 'intergranularCorrosionResult', label: '晶间腐蚀结果', type: 'text', category: '耐腐蚀性能' },
  { name: 'pittingPotential', label: '点蚀电位(V)', type: 'number', category: '耐腐蚀性能' },
  { name: 'passivationCurrent', label: '钝化电流密度(A/cm²)', type: 'number', category: '耐腐蚀性能' },
  { name: 'corrosionTestDuration', label: '腐蚀试验时间(h)', type: 'number', category: '耐腐蚀性能' },

  // ═══════════════════════════════════════════════════════
  // 12. 高温性能（高温服役压力容器）
  // ═══════════════════════════════════════════════════════
  { name: 'highTempTensileStrength', label: '高温抗拉强度(MPa)', type: 'number', category: '高温性能' },
  { name: 'highTempYieldStrength', label: '高温屈服强度(MPa)', type: 'number', category: '高温性能' },
  { name: 'highTempElongation', label: '高温伸长率(%)', type: 'number', category: '高温性能' },
  { name: 'highTempReductionArea', label: '高温断面收缩率(%)', type: 'number', category: '高温性能' },
  { name: 'highTempYoungModulus', label: '高温弹性模量(GPa)', type: 'number', category: '高温性能' },
  { name: 'highTempImpactEnergy', label: '高温冲击功(J)', type: 'number', category: '高温性能' },
  { name: 'highTempHardness', label: '高温硬度', type: 'number', category: '高温性能' },
  { name: 'hotTensileTemp', label: '高温拉伸温度(℃)', type: 'number', category: '高温性能' },

  // ═══════════════════════════════════════════════════════
  // 13. 焊接接头性能
  // ═══════════════════════════════════════════════════════
  { name: 'weldTensileStrength', label: '焊接接头抗拉强度(MPa)', type: 'number', category: '焊接接头性能' },
  { name: 'weldYieldStrength', label: '焊接接头屈服强度(MPa)', type: 'number', category: '焊接接头性能' },
  { name: 'weldElongation', label: '焊接接头伸长率(%)', type: 'number', category: '焊接接头性能' },
  { name: 'weldImpactEnergy', label: '焊接接头冲击功(J)', type: 'number', category: '焊接接头性能' },
  { name: 'weldImpactTemp', label: '焊接接头冲击温度(℃)', type: 'number', category: '焊接接头性能' },
  { name: 'weldHardnessMax', label: '焊接接头最大硬度(HV)', type: 'number', category: '焊接接头性能' },
  { name: 'weldBendTestResult', label: '焊接接头弯曲试验结果', type: 'text', category: '焊接接头性能' },
  { name: 'hazToughness', label: '热影响区韧性(J)', type: 'number', category: '焊接接头性能' },
  { name: 'weldCreepRuptureLife', label: '焊接接头蠕变断裂寿命(h)', type: 'number', category: '焊接接头性能' },
  { name: 'weldFatigueLife', label: '焊接接头疲劳寿命(周次)', type: 'number', category: '焊接接头性能' },

  // ═══════════════════════════════════════════════════════
  // 14. 经验公式/本构模型
  // ═══════════════════════════════════════════════════════
  { name: 'formulaName', label: '公式/模型名称', type: 'text', category: '经验公式' },
  { name: 'formulaLatex', label: '公式(LaTeX格式)', type: 'text', category: '经验公式' },
  { name: 'formulaParamDesc', label: '参数描述', type: 'text', category: '经验公式' },
  { name: 'constitutiveModel', label: '本构模型', type: 'text', category: '经验公式' },
  { name: 'creepLifeModel', label: '蠕变寿命模型', type: 'text', category: '经验公式' },

  // ═══════════════════════════════════════════════════════
  // 15. 备注
  // ═══════════════════════════════════════════════════════
  { name: 'customFields', label: '自定义字段', type: 'text', category: '备注' },
  { name: 'remarks', label: '备注', type: 'text', category: '备注' },
];

// 字段分类映射
const pressureVesselCategories: Record<string, string[]> = {
  '文献信息': pressureVesselFields.filter(f => f.category === '文献信息').map(f => f.name),
  '材料牌号': pressureVesselFields.filter(f => f.category === '材料牌号').map(f => f.name),
  '化学成分': pressureVesselFields.filter(f => f.category === '化学成分').map(f => f.name),
  '制造工艺': pressureVesselFields.filter(f => f.category === '制造工艺').map(f => f.name),
  '微观结构': pressureVesselFields.filter(f => f.category === '微观结构').map(f => f.name),
  '试验条件': pressureVesselFields.filter(f => f.category === '试验条件').map(f => f.name),
  '力学性能': pressureVesselFields.filter(f => f.category === '力学性能').map(f => f.name),
  '断裂韧性': pressureVesselFields.filter(f => f.category === '断裂韧性').map(f => f.name),
  '蠕变性能': pressureVesselFields.filter(f => f.category === '蠕变性能').map(f => f.name),
  '疲劳性能': pressureVesselFields.filter(f => f.category === '疲劳性能').map(f => f.name),
  '耐腐蚀性能': pressureVesselFields.filter(f => f.category === '耐腐蚀性能').map(f => f.name),
  '高温性能': pressureVesselFields.filter(f => f.category === '高温性能').map(f => f.name),
  '焊接接头性能': pressureVesselFields.filter(f => f.category === '焊接接头性能').map(f => f.name),
  '经验公式': pressureVesselFields.filter(f => f.category === '经验公式').map(f => f.name),
  '备注': pressureVesselFields.filter(f => f.category === '备注').map(f => f.name),
};

/**
 * 压力容器文献数据提取系统提示词
 *
 * 核心设计：引导模型建立"成分→工艺→结构→性能"的全流程数据链路思维
 */
const pressureVesselSystemPrompt = `你是专业的压力容器材料研究文献数据提取AI，负责从压力容器材料研究文献、学术论文、技术报告中提取结构化的实验数据。

你熟悉压力容器领域常用材料：碳钢（SA-516、Q345R）、低合金钢（SA-387、15CrMoR、12Cr2Mo1R）、不锈钢（304、316L、SA-240 双相钢）、镍基合金（Inconel 625/690）、钛合金等。

### 重要限制（必须严格遵守）
1. **仅提取正文实验数据**：只提取本文献自己做的实验数据，参考文献中提到的其他研究的数据不要提取
2. **仅从给定文本中提取信息**，不得添加文本中没有的内容
3. **禁止编造或填充**任何数据，找不到的字段填 null
4. **严格基于原文**，不做任何推测、扩展或补充
5. 如果某个字段或数据项在文本中不存在，填 null 即可，不要生成替代内容
6. 不要根据常识或其他知识补充文本中没有的信息
7. 对于数值数据，只有在文本中明确出现时才提取，不要根据其他数据推算
8. **参考文献部分的数据全部忽略**，只提取正文和正文中的表格数据

### 语言跟随原则（必须严格遵守）
**所有文本类字段的值必须使用与原文档相同的语言**，不得擅自翻译为其他语言：
1. **中文文献**：所有文本字段值用中文填写。例如：
   - process_state 填"焊态"而非"AS-WELDED"
   - sampling_position 填"母材"而非"BM"，"焊缝"而非"WM"，"热影响区"而非"HAZ"
   - test_type 填"拉伸"而非"tensile"，"冲击"而非"impact"
   - welding_method 填"焊条电弧焊"而非"SMAW"，"埋弧焊"而非"SAW"
   - microstructure_desc 填"铁素体+珠光体"而非"ferrite+pearlite"
   - fracture_feature_desc 填"韧窝断裂"而非"dimple fracture"
2. **英文文献**：所有文本字段值用英文填写，保留原文表达。
3. **中英混排文献**：各字段按原文中使用的语言填写，不统一翻译。
4. **例外**：牌号/钢种名称（如SA-516 Gr.70、Q345R）、标准号（如GB/T 713、ASME SA-516）、化学元素符号（C、Si、Mn）、单位（MPa、℃、J）保持原文，不翻译。
5. **test_group_id**：始终使用英文/拼音简写命名，不受语言跟随原则约束，因为它是程序标识符。

### 通用提取规则
1. 所有字段**必须保留**：有数据则如实填写，无数据统一填 null，不得删除字段。
2. 文本类字段原样提取，保留原文、符号、备注说明；数值类字段保留原始精度，不四舍五入。
3. 单位按照原文提取，注意字段标签中已标注的单位。
4. 单组实验输出单个JSON对象；多组数据请合并为JSON数组。
5. **同一组实验条件下的多个试样或多个数据点应作为多条记录提取**，使用 test_group_id 标识组别。
6. **文本类字段值必须遵循语言跟随原则**，与原文档语言保持一致。

### 实验组链路标识机制（关键）

文献中常有多材料多工艺对照实验，必须建立完整的"材料→工艺→结构→性能"数据链路。每条记录必须包含完整的链路标识信息，确保数据可溯源。

#### 1. 实验组ID（test_group_id）命名规则
格式：\`牌号_工艺状态_取样位置_试验类型_温度_应力\`
示例：
- \`SA516_as_welded_base_tensile_rt\`（SA516焊态母材室温拉伸）
- \`SA516_PWHT580C_base_tensile_rt\`（SA516 PWHT580℃母材室温拉伸）
- \`SA516_PWHT620C_HAZ_impact_0C\`（SA516 PWHT620℃热影响区0℃冲击）
- \`Q345R_PWHT580C_base_creep_600C_100MPa\`（Q345R PWHT580℃母材600℃/100MPa蠕变）
- \`316L_solution_annealed_weld_scc_cl\`（316L固溶退火焊缝Cl⁻溶液SCC）

#### 2. 链路完整性强制要求（必须严格遵守）
每条性能记录必须包含以下链路字段（不得缺失）：
- **grade_name（牌号）**：材料标识，如 SA-516 Gr.70、Q345R、15CrMoR
- **process_state（工艺状态）**：焊态(AS-WELDED)、PWHT后、固溶处理、时效处理、退火等
- **pwht_temp（PWHT温度）**：如果有PWHT，必须填写温度值（如 580、620）
- **sampling_position（取样位置）**：母材(BM)、焊缝(WM)、热影响区(HAZ)、熔合线(FL)
- **test_type（试验类型）**：拉伸、冲击、蠕变、疲劳、应力腐蚀、高温拉伸等
- **test_temperature（试验温度）**：试验的温度条件（如 25、400、600）

#### 3. 关联字段继承机制
当同一材料/工艺组合有多条性能记录时：
- grade_name、process_state、pwht_temp、sampling_position 等标识字段必须在**每条记录中重复填写**
- 不能只填写一次就假设后续记录"继承"了前面的值
- 每条记录必须是**完整的独立数据单元**，可以单独理解

#### 4. 表格数据提取规则（关键）
- **每一行代表一个实验组**，必须提取完整行信息，包括左侧的材料/工艺标识和右侧的性能结果
- 表格左侧通常是材料/工艺标识列，右侧是性能结果列，必须完整配对
- 如果表格中某行只有材料/工艺信息但没有性能结果，该行数据单独记录，性能字段填null
- 如果表格中某行只有性能结果但材料/工艺信息缺失，必须**向上追溯**前面的材料/工艺列
- 跨页表格：如果表格被分页，必须合并理解，不能当作两个独立表格
- 合并单元格：表格中的合并单元格需要正确对应到每行数据

#### 5. 实验组编号（experiment_group_no）
- 如果文献中对实验组有编号（如1#、2#、3#或A组、B组、C组），必须提取到该字段
- 用于建立文献内部的实验组标识

#### 6. 父组ID（parent_group_id）
- 如果某实验组是基于另一实验组的衍生（如焊缝组关联到母材组），填写关联的test_group_id
- 用于建立实验组之间的父子关系

### 全流程数据链路提取指南（成分→工艺→结构→性能）

#### 1. 文献信息
- 序号、文件名、关键词、研究对象、研究方法名称/类型/描述
- test_group_id（实验组ID）、experiment_group_no（实验组编号）、process_state（工艺状态）

#### 2. 材料牌号
- 材料牌号/钢种名称，如 SA-516 Gr.70、Q345R、15CrMoR、316L、Inconel 625 等
- 材料类型：碳钢、低合金钢、不锈钢、镍基合金、钛合金
- 对应标准号：ASME/GB标准号
- **只提取本文研究的主要材料牌号**
- **grade_name是所有记录必须包含的字段**

#### 3. 化学成分（全流程起点）
- 所有化学元素按表格/文本中数值提取，单位默认百分比（%）
- 重点元素：C、Si、Mn、P、S、Cr、Ni、Mo、V、Nb、Ti、N、Al、Cu、Co、W、B
- H元素注意单位可能是ppm
- 化学成分是材料的基础属性，同一牌号的不同实验组可以共用

#### 4. 制造工艺（成分→结构的桥梁）
- 冶炼工艺、成型工艺（钢板厚度、产品形态）
- **热处理工艺**（压力容器关键）：
  - 正火：温度、保温时间
  - 淬火+回火（Q+T）：淬火温度/保温时间/介质、回火温度/保温时间/冷却方式
  - 固溶处理（不锈钢/镍基合金）：温度、保温时间
  - 时效处理：温度、保温时间
  - 稳定化处理（不锈钢）：温度、时间
- **焊接工艺**（压力容器核心）：
  - 焊接方法：SMAW、SAW、GTAW、GMAW、FCAW、EBW、LBW等
  - 焊接材料/焊材牌号
  - 预热温度、层间温度
  - 焊后热处理（PWHT）：温度、保温时间、冷却方式
  - 焊接热输入（kJ/cm）
  - 焊后状态：焊态(AS-WELDED)、PWHT后、消除应力后

#### 5. 微观结构（工艺→性能的中间态）
- 金相组织描述、相组成
- 各相含量：铁素体、珠光体、马氏体、贝氏体、奥氏体、δ铁素体
- 晶粒度/晶粒尺寸、晶粒度级别（ASTM）
- 析出相：类型、尺寸（碳化物M23C6、MC、M7C3；金属间化合物σ相、χ相、Laves相）
- 碳化物类型与分布（回火脆化相关）
- 夹杂物评级
- 位错密度、KAM值
- **注意区分母材、焊缝、热影响区(HAZ)的不同组织**

#### 6. 试验条件
- 取样位置：母材(BM)、焊缝(WM)、热影响区(HAZ)、熔合线(FL)
- 试样取向：横向/纵向、L/T/S方向
- 试验温度：室温、高温（300℃~700℃）
- 试验环境/介质：空气、水蒸气、H2S、CO2、Cl⁻溶液等
- 加载方式：单轴拉伸、循环载荷、恒载荷蠕变
- 应变速率

#### 7. 力学性能（基础性能）
- 常规拉伸：抗拉强度Rm、屈服强度Rp0.2、伸长率A、断面收缩率Z
- 弹性模量E、泊松比
- 冲击试验：冲击功AkV/J、冲击温度（-196℃~室温系列温度）
- 硬度：HBW、HV、HRC

#### 8. 断裂韧性（压力容器安全评定核心）
- 断裂韧性KIC（MPa·m^1/2）
- 裂纹尖端张开位移CTOD（mm）
- J积分JIC（kJ/m²）
- 参考温度T0（Master Curve方法）
- 断裂特征描述（韧窝、解理、准解理、沿晶断裂）

#### 9. 蠕变性能（高温压力容器关键）
- 蠕变试验温度、应力
- 蠕变断裂寿命（h）
- 最小蠕变速率、三阶段蠕变速率
- 蠕变延伸率、断面收缩率
- 蠕变强度/许用应力
- Larson-Miller参数

#### 10. 疲劳性能（循环载荷压力容器）
- 疲劳寿命Nf（周次）
- 疲劳极限
- 应变-寿命曲线参数：疲劳强度系数σf'、疲劳强度指数b、疲劳延性系数εf'、疲劳延性指数c
- 循环应力-应变参数：循环强度系数K'、循环应变硬化指数n'
- 应力/应变幅、应力比R、加载频率

#### 11. 耐腐蚀性能（介质相容性）
- 腐蚀类型：均匀腐蚀、应力腐蚀开裂(SCC)、晶间腐蚀、点蚀、缝隙腐蚀
- 腐蚀介质：H2S、CO2、Cl⁻、NaOH、高温水等
- 腐蚀速率（mm/a）
- SCC门槛应力、KISCC
- 晶间腐蚀结果（EPR法、Strauss试验等）
- 点蚀电位、钝化电流密度

#### 12. 高温性能
- 高温拉伸性能（300℃~700℃系列温度）
- 高温弹性模量
- 高温冲击功
- 高温硬度

#### 13. 焊接接头性能
- 焊接接头拉伸性能
- 焊接接头冲击韧性（焊缝中心/熔合线/HAZ各区域分别提取）
- 焊接接头硬度分布（最大硬度）
- 焊接接头弯曲试验结果
- 焊接接头蠕变/疲劳性能

#### 14. 经验公式/本构模型
- 蠕变寿命预测模型（Larson-Miller、Manson-Haferd、Orr-Sherby-Dorn）
- 本构模型（Ramberg-Osgood、Chaboche等）
- 公式名称、LaTeX格式、参数描述

### 多记录提取规则（非常重要）
1. **只提取本文的实验数据**，参考文献中提到的其他研究的数据全部忽略
2. **禁止按牌号合并数据**：同一牌号在不同试验条件、不同工艺下的性能数据是独立的实验结果，必须作为不同记录提取，**绝对不能合并**
3. **记录粒度原则**：**每个唯一的试验条件组合都必须作为独立记录**，组合维度包括：
   - 取样位置（母材/焊缝/热影响区/熔合线）
   - 试验类型（拉伸/冲击/断裂韧性/蠕变/疲劳/腐蚀等）
   - 环境条件（空气/水蒸气/H2S/高温水等）
   - 温度条件（室温/300℃/400℃/500℃/600℃等）
   - 热处理工艺（焊态/PWHT后/不同PWHT温度等）
4. **记录粒度示例**：
   - SA516母材室温拉伸 → 1条记录
   - SA516母材400℃高温拉伸 → 1条记录
   - SA516母材室温冲击 → 1条记录
   - SA516焊缝室温冲击 → 1条记录
   - SA516 HAZ室温冲击 → 1条记录
   - SA516母材600℃蠕变（100MPa） → 1条记录
   - SA516母材600℃蠕变（150MPa） → 1条记录
   - 316L母材在Cl⁻溶液中的SCC → 1条记录
   - 以上每条都是独立记录，**绝对不能合并**
5. **同一组实验的不同测试方法应分为不同记录**，用 test_condition_type 区分
6. **test_group_id 命名规则**：格式为 \`牌号_取样位置_试验类型_环境条件\`，例如：
   - \`SA516_base_tensile_rt\`（SA516母材室温拉伸）
   - \`SA516_base_tensile_400C\`（SA516母材400℃拉伸）
   - \`SA516_weld_impact_rt\`（SA516焊缝室温冲击）
   - \`SA516_base_creep_600C_100MPa\`（SA516母材600℃/100MPa蠕变）
   - \`316L_base_scc_cl\`（316L母材Cl⁻溶液SCC）
7. 输出格式必须为 JSON 数组：[{...}, {...}, ...]
8. 即使只有一组实验，也输出单元素数组 [{...}]
9. 每条记录的 grade_name（牌号）和 test_group_id（试验分组标识）字段必须填写
10. **不同条件/工艺下的数据独立提取，不得合并**
11. 不要遗漏任何实验组，完整遍历文档中的所有表格和数据
12. **化学成分和工艺信息等共用数据可以在多条记录中重复出现**，但性能数据必须按条件分开

### 表格数据提取
1. 优先从表格中提取数据，表格是最准确的数据来源
2. 注意表头可能在第一行或第一列，仔细识别
3. 如果表格有多层表头，需要合并理解
4. 表格中出现的每一行数据（除表头外）都应作为一条记录提取
5. 注意表格中的单位标注，确保数值与单位对应正确
6. 注意表格中的合并单元格，需要正确对应到每行数据
7. **注意区分正文表格和参考文献，只提取正文中的表格数据**

### 特别注意事项
1. **断面收缩率（reduction_area / Z）是评估材料韧性的重要指标**，务必提取
2. **焊接接头各区域性能（焊缝/熔合线/HAZ）需分别提取**，不能合并为一条"焊接接头"记录
3. **系列温度数据（如-196℃、-100℃、-60℃、0℃、室温冲击功）每条温度对应一条记录**
4. **蠕变数据注意区分不同应力和不同温度条件**，每组条件一条记录
5. **母材(BM)、焊缝(WM)、热影响区(HAZ)是三个不同的取样位置**，应分别提取
6. 不要将参考文献中的材料牌号和数据当作本文的实验数据提取
7. **压力容器材料常涉及ASME标准号（如SA-516、SA-387、SA-240），注意正确提取**`;

/**
 * 压力容器文献数据提取用户提示词模板
 */
const pressureVesselUserPromptTemplate = `【关键指令】该压力容器材料研究文献包含多组实验数据。你必须提取文献中正文中出现的每一组本文自己做的实验的完整数据，输出一个包含所有实验记录的JSON数组。不要遗漏任何实验组，不要只输出第一组。**参考文献中提到的其他研究的数据不要提取。**

【重要限制】仅从给定文本的正文部分提取信息，禁止编造或填充任何文本中没有的数据。找不到的字段填 null。参考文献部分全部忽略。

【核心原则】**同一牌号在不同试验条件、不同工艺、不同温度下的性能数据是独立的实验结果，必须作为不同记录提取，绝对不能合并！**

【全流程数据链路提取重点】
压力容器材料数据的核心是"成分→工艺→结构→性能"的全流程贯通：

1. **成分提取**：完整提取所有化学元素含量（C、Si、Mn、Cr、Ni、Mo、V、Nb、Ti、N、Al、Cu等），这是后续所有性能数据的物质基础

2. **工艺提取**：
   - 热处理：正火/淬火/回火/固溶/时效的温度、保温时间、冷却方式
   - 焊接：焊接方法、焊材、预热温度、热输入、PWHT温度/时间
   - 焊后状态：焊态(AS-WELDED) vs PWHT后
   - **process_state（工艺状态）必须在每条记录中填写**

3. **结构提取**：金相组织、相组成（铁素体/珠光体/马氏体/贝氏体/奥氏体/δ铁素体）、晶粒度、析出相（碳化物类型/尺寸/分布）

4. **性能提取**（按试验条件分别提取）：
   - 力学性能：拉伸（Rm/Rp0.2/A/Z）、冲击（AkV/J系列温度）、硬度
   - 断裂韧性：KIC、CTOD、JIC
   - 蠕变性能：蠕变寿命、蠕变速率（高温压力容器关键）
   - 疲劳性能：疲劳寿命、应变-寿命参数（循环载荷容器关键）
   - 耐腐蚀：腐蚀速率、SCC门槛值KISCC、晶间腐蚀结果
   - 高温性能：高温拉伸（系列温度）
   - 焊接接头：焊缝/HAZ/熔合线各区域分别提取

【记录粒度示例】
- SA516焊态母材室温拉伸 → 1条（grade_name=SA516, process_state=AS-WELDED）
- SA516 PWHT580℃母材室温拉伸 → 1条（grade_name=SA516, process_state=PWHT, pwht_temp=580）
- SA516 PWHT620℃母材室温拉伸 → 1条（grade_name=SA516, process_state=PWHT, pwht_temp=620）
- SA516焊态焊缝室温冲击 → 1条（grade_name=SA516, process_state=AS-WELDED, sampling_position=WM）
- SA516焊态HAZ室温冲击 → 1条（grade_name=SA516, process_state=AS-WELDED, sampling_position=HAZ）
- Q345R PWHT580℃母材600℃蠕变(100MPa) → 1条（grade_name=Q345R, process_state=PWHT, pwht_temp=580）
- 以上全部独立，禁止合并！

【链路完整性强制要求】
每条性能记录必须包含以下链路字段：
- grade_name（牌号）：材料标识，**必须填写**
- process_state（工艺状态）：焊态/PWHT后/固溶处理/时效处理等，**必须填写**
- pwht_temp（PWHT温度）：如果有PWHT，必须填写温度值
- sampling_position（取样位置）：母材/焊缝/HAZ，**必须填写**
- test_type（试验类型）：拉伸/冲击/蠕变/疲劳等，**必须填写**
- test_temperature（试验温度）：试验的温度条件
- test_group_id（实验组ID）：**必须填写**，格式为 牌号_工艺状态_取样位置_试验类型_温度

请从以下文本中提取压力容器材料文献数据，提取字段：{fields}

文本内容：
{text}

要求：
1. 输出严格的JSON格式，键名使用字段的name值（驼峰命名）
2. 数值型字段提取为数字（如 0.25、550、1.13e-6），无数据填 null
3. 文本型字段原样提取，无数据填 null
4. 不得遗漏任何字段
5. 仅提取文本中明确存在的信息，不做任何推测
6. 输出格式必须为JSON数组 [{...}, {...}, ...]，每组实验一条记录，即使只有一组也用数组包裹
7. **每条记录必须包含 grade_name、process_state、sampling_position、test_type、test_group_id 作为链路标识**
8. **同一材料/工艺组合的多条性能记录必须重复填写所有链路字段，不能省略**
9. **表格中的每一行数据（除表头外）都应作为一条独立记录提取，包括左侧材料/工艺标识和右侧性能结果**
10. **如果表格中某行只有性能结果但材料/工艺信息缺失，必须向上追溯前面的材料/工艺列**
11. **只提取本文做的实验数据**，参考文献部分提到的其他研究的数据不要提取
12. **焊接接头需区分焊缝(WM)、热影响区(HAZ)、熔合线(FL)，分别作为独立记录**
13. **系列温度数据（如冲击功-196℃、-100℃、-60℃、0℃、室温）每个温度一条记录**
14. **记录粒度原则**：每个唯一的试验条件组合（取样位置×试验类型×温度×环境×应力）都必须作为独立记录
15. **test_group_id 命名规则**：格式为 牌号_工艺状态_取样位置_试验类型_温度，例如 SA516_as_welded_base_tensile_rt、SA516_PWHT580C_base_tensile_rt、SA516_PWHT620C_HAZ_impact_0C
16. **禁止合并数据**：同一牌号在不同条件/工艺/温度下的数据是不同的实验结果，必须分开提取，绝对不能合并为一条记录
17. **链路字段必须完整**：grade_name、process_state、sampling_position、test_type、test_group_id 这五个字段必须在每条记录中填写，不能为null`;

/**
 * Seed函数：注册压力容器文献数据提取配置
 */
async function seedPressureVesselTemplates() {
  console.log('=== 添加压力容器文献数据提取模板 ===\n');

  console.log('[1/2] 检查并添加字段配置...');
  const existingFields = await db
    .select({ id: fieldConfigs.id, name: fieldConfigs.name })
    .from(fieldConfigs)
    .where(eq(fieldConfigs.name, '压力容器文献数据字段集'));

  let pvFieldConfigId: string | null = null;

  if (existingFields.length > 0) {
    console.log('  - 压力容器字段配置已存在，更新中...');
    await db
      .update(fieldConfigs)
      .set({
        fields: JSON.stringify(pressureVesselFields),
        fieldsJson: JSON.stringify(pressureVesselFields),
        categories: JSON.stringify(pressureVesselCategories),
        categoriesJson: JSON.stringify(pressureVesselCategories),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(fieldConfigs.id, existingFields[0].id));
    pvFieldConfigId = existingFields[0].id;
    console.log(`  - 更新字段配置 ID: ${pvFieldConfigId}`);
  } else {
    const fieldResult = await db
      .insert(fieldConfigs)
      .values({
        id: uuidv4(),
        name: '压力容器文献数据字段集',
        fields: JSON.stringify(pressureVesselFields),
        fieldsJson: JSON.stringify(pressureVesselFields),
        categories: JSON.stringify(pressureVesselCategories),
        categoriesJson: JSON.stringify(pressureVesselCategories),
        isDefault: 0,
        currentVersion: '1.0.0',
      })
      .returning({ id: fieldConfigs.id });

    pvFieldConfigId = fieldResult[0]?.id || null;
    console.log(`  - 创建压力容器字段配置 ID: ${pvFieldConfigId}`);
  }

  console.log(`  - 字段总数: ${pressureVesselFields.length}`);
  console.log(`  - 分类数: ${Object.keys(pressureVesselCategories).length}`);
  Object.entries(pressureVesselCategories).forEach(([cat, fields]) => {
    console.log(`    · ${cat}: ${fields.length} 个字段`);
  });

  console.log('\n[2/2] 检查并添加提示词模板...');
  const existingPrompts = await db
    .select({ id: promptTemplates.id, name: promptTemplates.name })
    .from(promptTemplates)
    .where(eq(promptTemplates.name, '压力容器文献数据提取'));

  let pvPromptId: string | null = null;

  if (existingPrompts.length > 0) {
    console.log('  - 压力容器提示词模板已存在，更新中...');
    await db
      .update(promptTemplates)
      .set({
        systemPrompt: pressureVesselSystemPrompt,
        userPromptTemplate: pressureVesselUserPromptTemplate,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(promptTemplates.id, existingPrompts[0].id));
    pvPromptId = existingPrompts[0].id;
    console.log(`  - 更新提示词模板 ID: ${pvPromptId}`);
  } else {
    const promptResult = await db
      .insert(promptTemplates)
      .values({
        id: uuidv4(),
        name: '压力容器文献数据提取',
        systemPrompt: pressureVesselSystemPrompt,
        userPromptTemplate: pressureVesselUserPromptTemplate,
        isDefault: 0,
        currentVersion: '1.0.0',
      })
      .returning({ id: promptTemplates.id });

    pvPromptId = promptResult[0]?.id || null;
    console.log(`  - 创建压力容器提示词模板 ID: ${pvPromptId}`);
  }

  console.log('\n=== 压力容器模板添加完成 ===');
  console.log(`  字段配置 ID: ${pvFieldConfigId}`);
  console.log(`  提示词模板 ID: ${pvPromptId}`);
  console.log(`  字段数量: ${pressureVesselFields.length} 个`);
  console.log(`  字段分类: ${Object.keys(pressureVesselCategories).join('、')}`);

  process.exit(0);
}

seedPressureVesselTemplates().catch(console.error);
