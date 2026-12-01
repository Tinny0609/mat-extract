// 字段名展示归一化工具
//
// 名称来源优先级（统一以「字段设置」为权威）：
//   1. 任务所用字段设置的字段名 label（由 buildFieldLabelMap 从 fieldsJson 构建）
//   2. 系统元数据字段名（SYSTEM_FIELD_LABELS，非提取字段，不落在字段设置内）
//   3. 兼容映射表 FIELD_LABEL_MAP（历史 camelCase 键，供合并视图等使用）
//   4. 已是中文字段名则原样返回
// 不输出英文可读化结果，避免中英混杂（覆盖率由 F4 校验保证）

/** 提取结果中的系统元数据字段（不在「字段设置」内，由流水线注入） */
export const SYSTEM_FIELD_LABELS: Record<string, string> = {
  pdf_name: 'PDF文件名',
  text_source: '文本来源',
  ocr_used: '是否启用OCR',
  extract_stage: '提取阶段',
  extract_time: '提取时间',
  model_id: '提取模型',
  prompt_version: '提示词版本',
  config_version: '配置版本',
};

/** 由任务所用字段设置构建「字段key → 中文名」映射 */
export function buildFieldLabelMap(
  fields: unknown
): Record<string, string> {
  const map: Record<string, string> = {};
  if (!Array.isArray(fields)) return map;
  for (const f of fields) {
    if (typeof f === 'string') continue;
    const item = f as { name?: string; label?: string };
    if (item?.name && item?.label) map[item.name] = item.label;
  }
  return map;
}

const FIELD_LABEL_MAP: Record<string, string> = {
  // ═══════════════════════════════════════════════════════
  // 1. 文件元数据（溯源信息）
  // ═══════════════════════════════════════════════════════
  sourceTaskId: '任务ID',
  sourceFileName: '源文件名',
  sourceFileId: '源文件ID',
  sourceTaskTitle: '任务标题',
  sourceStdType: '标准类型',

  // ═══════════════════════════════════════════════════════
  // 2. 文献信息
  // ═══════════════════════════════════════════════════════
  serialNo: '序号',
  fileName: '文件名',
  keywords: '关键词',
  researchObject: '研究对象',
  researchObjectType: '研究对象类型',
  researchMethodName: '研究方法名称',
  researchMethodType: '研究方法类型',
  researchMethodDesc: '研究方法描述',
  testGroupId: '实验组ID',
  experimentGroupNo: '实验组编号',
  parentGroupId: '父组ID',
  processState: '工艺状态',
  testConclusionDesc: '试验结论描述',

  // ═══════════════════════════════════════════════════════
  // 3. 材料牌号
  // ═══════════════════════════════════════════════════════
  gradeName: '牌号/钢种',
  materialType: '材料类型',
  standardNo: '对应标准号',
  stdNo: '标准号',
  stdName: '标准名称',
  stdRemark: '标准备注',
  systemName: '体系名称',
  systemCode: '体系代号',
  systemCountry: '体系国家',
  publishDate: '发布日期',
  matNo: '材料号',
  matNoType: '材料号类型',
  baseElement: '基体元素',
  gradeDesc: '牌号说明',
  matCategoryTech: '技术类别',
  matCategoryIndustry: '行业类别',
  productCategory: '产品类别',
  shape: '形状',
  usage: '用途',
  deliveryCondition: '交货状态',

  // ═══════════════════════════════════════════════════════
  // 4. 化学成分
  // ═══════════════════════════════════════════════════════
  Fe: 'Fe (%)',
  C: 'C (%)',
  Si: 'Si (%)',
  Mn: 'Mn (%)',
  P: 'P (%)',
  S: 'S (%)',
  Cr: 'Cr (%)',
  Ni: 'Ni (%)',
  Mo: 'Mo (%)',
  V: 'V (%)',
  Nb: 'Nb (%)',
  Ti: 'Ti (%)',
  N: 'N (%)',
  Al: 'Al (%)',
  Cu: 'Cu (%)',
  Co: 'Co (%)',
  W: 'W (%)',
  B: 'B (%)',
  Zr: 'Zr (%)',
  Ta: 'Ta (%)',
  Re: 'Re (%)',
  O: 'O (%)',
  H: 'H (ppm)',
  As: 'As (%)',
  Sn: 'Sn (%)',
  Sb: 'Sb (%)',
  chemRemark: '化学成分备注',

  // ═══════════════════════════════════════════════════════
  // 5. 制造工艺
  // ═══════════════════════════════════════════════════════
  smeltingProcess: '冶炼工艺',
  formingProcess: '成型工艺',
  plateThickness: '钢板厚度(mm)',
  productForm: '产品形态',
  heatTreatmentDesc: '热处理工艺描述',
  normalizingTemp: '正火温度(℃)',
  normalizingTime: '正火保温时间(h)',
  quenchingTemp: '淬火温度(℃)',
  quenchingHoldTime: '淬火保温时间(min)',
  quenchingMedium: '淬火介质',
  temperingTemp: '回火温度(℃)',
  temperingHoldTime: '回火保温时间(min)',
  temperingCoolingMethod: '回火冷却方式',
  solutionTemp: '固溶温度(℃)',
  solutionHoldTime: '固溶保温时间(min)',
  agingTemp: '时效温度(℃)',
  agingHoldTime: '时效保温时间(min)',
  stabilizationTemp: '稳定化温度(℃)',
  stabilizationTime: '稳定化时间(min)',
  coolingRate: '冷却速度(℃/s)',
  weldingMethod: '焊接方法',
  weldingMaterial: '焊接材料/焊材',
  weldingMaterialGrade: '焊材牌号',
  preheatTemp: '预热温度(℃)',
  interpassTemp: '层间温度(℃)',
  pwhtTemp: '焊后热处理温度(℃)',
  pwhtHoldTime: '焊后热处理保温时间(h)',
  pwhtCoolingMethod: '焊后热处理冷却方式',
  heatInput: '焊接热输入(kJ/cm)',
  weldingPosition: '焊接位置',
  postWeldCondition: '焊后状态',
  castingProcess: '铸造工艺',
  heatTreatment: '热处理工艺',
  surfaceTreatment: '表面处理工艺',

  // ═══════════════════════════════════════════════════════
  // 6. 微观结构
  // ═══════════════════════════════════════════════════════
  microstructureDesc: '金相组织描述',
  phaseComposition: '相组成',
  ferriteFraction: '铁素体含量(%)',
  pearliteFraction: '珠光体含量(%)',
  martensiteFraction: '马氏体含量(%)',
  bainiteFraction: '贝氏体含量(%)',
  austeniteFraction: '奥氏体含量(%)',
  deltaFerriteFraction: 'δ铁素体含量(%)',
  grainSize: '晶粒度/晶粒尺寸(μm)',
  grainSizeNo: '晶粒度级别',
  precipitatePhase: '析出相类型',
  precipitateSize: '析出相尺寸(nm)',
  carbideType: '碳化物类型',
  carbideDistribution: '碳化物分布',
  inclusionRating: '夹杂物评级',
  dislocationDensity: '位错密度(m⁻²)',
  kamAverage: 'KAM平均值',

  // ═══════════════════════════════════════════════════════
  // 7. 试验条件
  // ═══════════════════════════════════════════════════════
  testConditionType: '试验条件类型',
  samplingPosition: '取样位置',
  specimenOrientation: '试样取向',
  testTemperature: '试验温度(℃)',
  testEnvironment: '试验环境/介质',
  specimenSize: '试样尺寸(mm)',
  loadingMode: '加载方式',
  strainRate: '应变速率(s⁻¹)',
  hydrogenEnvironment: '环境条件',
  hydrogenPressure: '氢气压力',
  testType: '试验类型',

  // ═══════════════════════════════════════════════════════
  // 8. 力学性能
  // ═══════════════════════════════════════════════════════
  tensileStrength: '抗拉强度Rm(MPa)',
  tensileStrengthMax: '抗拉强度上限(MPa)',
  yieldStrength: '屈服强度Rp0.2/Rel(MPa)',
  yieldStrengthMax: '屈服强度上限(MPa)',
  elongation: '伸长率A(%)',
  elongationA5: '伸长率A5(%)',
  elongationA: '伸长率A(%)',
  reductionArea: '断面收缩率Z(%)',
  reductionOfArea: '断面收缩率(%)',
  youngModulus: '弹性模量E(GPa)',
  poissonRatio: '泊松比',
  impactEnergy: '冲击功AkV/J(J)',
  impactEnergyAku: '冲击功Aku(J)',
  impactEnergyAkv: '冲击功Akv(J)',
  impactTemp: '冲击温度(℃)',
  hardnessHb: '硬度HBW',
  hardnessHv: '硬度HV',
  hardnessHrc: '硬度HRC',
  hardness: '硬度',
  bendDiameter: '弯曲直径(mm)',
  bendAngle: '弯曲角度(°)',

  // ═══════════════════════════════════════════════════════
  // 9. 断裂韧性
  // ═══════════════════════════════════════════════════════
  fractureToughnessKIC: '断裂韧性KIC(MPa·m^1/2)',
  ctod: '裂纹尖端张开位移CTOD(mm)',
  jIntegral: 'J积分JIC(kJ/m²)',
  tensileStrengthRatio: '屈强比',
  referenceTemperatureT0: '参考温度T0(℃)',
  masterCurveIndex: '主曲线索引',
  fractureFeatureDesc: '断裂特征描述',
  fractureToughness: '断裂韧性',

  // ═══════════════════════════════════════════════════════
  // 10. 蠕变性能
  // ═══════════════════════════════════════════════════════
  creepTemp: '蠕变试验温度(℃)',
  creepStress: '蠕变试验应力(MPa)',
  creepRuptureLife: '蠕变断裂寿命(h)',
  minCreepRate: '最小蠕变速率(%/h或h⁻¹)',
  tertiaryCreepRate: '三阶段蠕变速率(%/h)',
  creepElongation: '蠕变延伸率(%)',
  creepReductionArea: '蠕变断面收缩率(%)',
  creepStrength: '蠕变强度/许用应力(MPa)',
  larsonMillerParam: 'Larson-Miller参数',

  // ═══════════════════════════════════════════════════════
  // 11. 疲劳性能
  // ═══════════════════════════════════════════════════════
  fatigueLife: '疲劳寿命(Nf/周次)',
  fatigueLimit: '疲劳极限(MPa)',
  fatigueStrengthCoeff: '疲劳强度系数(MPa)',
  fatigueStrengthExponent: '疲劳强度指数b',
  fatigueDuctilityCoeff: '疲劳延性系数',
  fatigueDuctilityExponent: '疲劳延性指数c',
  cyclicStressStrainCoeff: '循环强度系数K\'',
  cyclicStrainHardeningExp: '循环应变硬化指数n\'',
  stressAmplitude: '应力幅(MPa)',
  strainAmplitude: '应变幅(%)',
  maxStress: '最大应力(MPa)',
  minStress: '最小应力(MPa)',
  stressRatio: '应力比R',
  frequency: '加载频率(Hz)',

  // ═══════════════════════════════════════════════════════
  // 12. 耐腐蚀性能
  // ═══════════════════════════════════════════════════════
  corrosionType: '腐蚀类型',
  corrosionMedium: '腐蚀介质',
  corrosionTemp: '腐蚀温度(℃)',
  corrosionPressure: '腐蚀压力(MPa)',
  corrosionRate: '腐蚀速率(mm/a)',
  sccThresholdStress: 'SCC门槛应力(MPa)',
  sccThresholdKISCC: '应力腐蚀门槛值KISCC(MPa·m^1/2)',
  intergranularCorrosionResult: '晶间腐蚀结果',
  pittingPotential: '点蚀电位(V)',
  passivationCurrent: '钝化电流密度(A/cm²)',
  corrosionTestDuration: '腐蚀试验时间(h)',

  // ═══════════════════════════════════════════════════════
  // 13. 高温性能
  // ═══════════════════════════════════════════════════════
  highTempTensileStrength: '高温抗拉强度(MPa)',
  highTempYieldStrength: '高温屈服强度(MPa)',
  highTempElongation: '高温伸长率(%)',
  highTempReductionArea: '高温断面收缩率(%)',
  highTempYoungModulus: '高温弹性模量(GPa)',
  highTempImpactEnergy: '高温冲击功(J)',
  highTempHardness: '高温硬度',
  hotTensileTemp: '高温拉伸温度(℃)',

  // ═══════════════════════════════════════════════════════
  // 14. 焊接接头性能
  // ═══════════════════════════════════════════════════════
  weldTensileStrength: '焊接接头抗拉强度(MPa)',
  weldYieldStrength: '焊接接头屈服强度(MPa)',
  weldElongation: '焊接接头伸长率(%)',
  weldImpactEnergy: '焊接接头冲击功(J)',
  weldImpactTemp: '焊接接头冲击温度(℃)',
  weldHardnessMax: '焊接接头最大硬度(HV)',
  weldBendTestResult: '焊接接头弯曲试验结果',
  hazToughness: '热影响区韧性(J)',
  weldCreepRuptureLife: '焊接接头蠕变断裂寿命(h)',
  weldFatigueLife: '焊接接头疲劳寿命(周次)',

  // ═══════════════════════════════════════════════════════
  // 15. 经验公式/本构模型
  // ═══════════════════════════════════════════════════════
  formulaName: '公式/模型名称',
  formulaLatex: '公式(LaTeX格式)',
  formulaParamDesc: '参数描述',
  constitutiveModel: '本构模型',
  creepLifeModel: '蠕变寿命模型',

  // ═══════════════════════════════════════════════════════
  // 16. 碳当量
  // ═══════════════════════════════════════════════════════
  ceqFormula: '碳当量公式',
  ceqValue: '碳当量值',
  pcmFormula: '冷裂纹敏感指数公式',
  pcmValue: '冷裂纹敏感指数',

  // ═══════════════════════════════════════════════════════
  // 17. 备注
  // ═══════════════════════════════════════════════════════
  customFields: '自定义字段',
  remarks: '备注',
  mechRemark: '力学性能备注',
  otherRemark: '其他备注',

  // ═══════════════════════════════════════════════════════
  // 18. 氢相关性能
  // ═══════════════════════════════════════════════════════
  hydrogenPermeationRate: '氢渗透速率',
  hydrogenDiffusionCoeff: '氢扩散系数',

  // ═══════════════════════════════════════════════════════
  // 19. 物理性能
  // ═══════════════════════════════════════════════════════
  density: '密度',
  meltingPoint: '熔点',
  thermalConductivity: '热导率',

  // ═══════════════════════════════════════════════════════
  // 20. 其他化学元素
  // ═══════════════════════════════════════════════════════
  Pb: 'Pb (%)',
  Zn: 'Zn (%)',
  Ca: 'Ca (%)',
  Mg: 'Mg (%)',
  Bi: 'Bi (%)',
  Se: 'Se (%)',
  Te: 'Te (%)',
  Als: 'Als (%)',
  Alr: 'Alr (%)',
};

// 化学成分_* → 元素名
function stripChemicalPrefix(str: string): string {
  return str.replace(/^(化学成分|化学成分_|chem_|chemical_)/, '');
}

/**
 * 字段名展示
 * 优先级：1. 字段设置 label  2. 系统元数据  3. 兼容映射表  4. 中文字段原样  5. 原 key
 */
export function formatFieldLabel(
  fieldName: string,
  labelMap?: Record<string, string>
): string {
  if (!fieldName) return fieldName;

  // 0. 化学成分前缀剥离（化学成分_C → C），供后续各级查找
  const stripped = stripChemicalPrefix(fieldName);

  // 1. 字段设置的名称（权威来源）
  if (labelMap) {
    if (labelMap[fieldName]) return labelMap[fieldName];
    if (stripped !== fieldName && labelMap[stripped]) return labelMap[stripped];
  }

  // 2. 系统元数据字段名
  if (SYSTEM_FIELD_LABELS[fieldName]) return SYSTEM_FIELD_LABELS[fieldName];
  if (stripped !== fieldName && SYSTEM_FIELD_LABELS[stripped]) return SYSTEM_FIELD_LABELS[stripped];

  // 3. 兼容映射表（历史 camelCase 键 / 合并视图中文键）
  if (FIELD_LABEL_MAP[fieldName]) return FIELD_LABEL_MAP[fieldName];
  if (stripped !== fieldName && FIELD_LABEL_MAP[stripped]) return FIELD_LABEL_MAP[stripped];

  // 4. 已是中文字段名
  if (/[\u4e00-\u9fa5]/.test(fieldName)) return fieldName;

  // 5. 兜底：返回原 key（理论上不可达，字段覆盖率由 F4 校验保证 100%）
  return fieldName;
}

/**
 * 字段名归一化（与后端对应，轻量版）
 * 只做 snake_case → camelCase 和化学成分前缀剥离
 */
export function normalizeFieldName(fieldName: string): string {
  if (!fieldName) return fieldName;

  // 化学成分前缀剥离
  const chemMatch = fieldName.match(/^(化学成分|化学成分_|chem_|chemical_)([A-Za-z]+)$/);
  if (chemMatch) {
    const element = chemMatch[2];
    return element.charAt(0).toUpperCase() + element.slice(1).toLowerCase();
  }

  // snake_case → camelCase
  if (fieldName.includes('_') && /^[a-z_]+$/.test(fieldName)) {
    return fieldName.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
  }

  return fieldName;
}
