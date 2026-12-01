import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { extractionTasks, comparisonResults, fieldConfigs } from '../db/schema';
import { eq, or } from 'drizzle-orm';
import { normalizeRecords } from '../utils/fieldNormalization';

const FIELD_LABEL_MAP: Record<string, string> = {
  // ═══════════════════════════════════════════════════════
  // 1. 文件元数据（溯源信息）
  // ═══════════════════════════════════════════════════════
  sourceTaskId: '任务ID',
  source_task_id: '任务ID',
  sourceFileName: '源文件名',
  source_file_name: '源文件名',
  sourceFileId: '源文件ID',
  source_file_id: '源文件ID',
  sourceTaskTitle: '任务标题',
  source_task_title: '任务标题',
  sourceStdType: '标准类型',
  source_std_type: '标准类型',

  // ═══════════════════════════════════════════════════════
  // 2. 文献信息
  // ═══════════════════════════════════════════════════════
  serialNo: '序号',
  serial_no: '序号',
  fileName: '文件名',
  keywords: '关键词',
  researchObject: '研究对象',
  researchObjectType: '研究对象类型',
  researchMethodName: '研究方法名称',
  researchMethodType: '研究方法类型',
  researchMethodDesc: '研究方法描述',
  testGroupId: '实验组ID',
  test_group_id: '实验组ID',
  experimentGroupNo: '实验组编号',
  experiment_group_no: '实验组编号',
  parentGroupId: '父组ID',
  parent_group_id: '父组ID',
  processState: '工艺状态',
  process_state: '工艺状态',
  testConclusionDesc: '试验结论描述',

  // ═══════════════════════════════════════════════════════
  // 3. 材料牌号
  // ═══════════════════════════════════════════════════════
  gradeName: '牌号/钢种',
  grade_name: '牌号/钢种',
  materialType: '材料类型',
  standardNo: '对应标准号',
  stdNo: '标准号',
  std_no: '标准号',
  stdName: '标准名称',
  std_name: '标准名称',
  stdRemark: '标准备注',
  std_remark: '标准备注',
  systemName: '体系名称',
  system_name: '体系名称',
  systemCode: '体系代号',
  system_code: '体系代号',
  systemCountry: '体系国家',
  system_country: '体系国家',
  publishDate: '发布日期',
  publish_date: '发布日期',
  matNo: '材料号',
  mat_no: '材料号',
  matNoType: '材料号类型',
  mat_no_type: '材料号类型',
  baseElement: '基体元素',
  base_element: '基体元素',
  gradeDesc: '牌号说明',
  grade_desc: '牌号说明',
  matCategoryTech: '技术类别',
  mat_category_tech: '技术类别',
  matCategoryIndustry: '行业类别',
  mat_category_industry: '行业类别',
  productCategory: '产品类别',
  product_category: '产品类别',
  shape: '形状',
  usage: '用途',
  deliveryCondition: '交货状态',
  delivery_condition: '交货状态',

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
  chem_remark: '化学成分备注',

  // ═══════════════════════════════════════════════════════
  // 5. 制造工艺
  // ═══════════════════════════════════════════════════════
  smeltingProcess: '冶炼工艺',
  smelting_process: '冶炼工艺',
  formingProcess: '成型工艺',
  forming_process: '成型工艺',
  plateThickness: '钢板厚度(mm)',
  productForm: '产品形态',
  heatTreatmentDesc: '热处理工艺描述',
  normalizingTemp: '正火温度(℃)',
  normalizing_temp: '正火温度(℃)',
  normalizingTime: '正火保温时间(h)',
  normalizing_time: '正火保温时间(h)',
  quenchingTemp: '淬火温度(℃)',
  quenching_temp: '淬火温度(℃)',
  quenchingHoldTime: '淬火保温时间(min)',
  quenching_hold_time: '淬火保温时间(min)',
  quenchingMedium: '淬火介质',
  temperingTemp: '回火温度(℃)',
  tempering_temp: '回火温度(℃)',
  temperingHoldTime: '回火保温时间(min)',
  tempering_hold_time: '回火保温时间(min)',
  temperingCoolingMethod: '回火冷却方式',
  solutionTemp: '固溶温度(℃)',
  solution_temp: '固溶温度(℃)',
  solutionHoldTime: '固溶保温时间(min)',
  solution_hold_time: '固溶保温时间(min)',
  agingTemp: '时效温度(℃)',
  aging_temp: '时效温度(℃)',
  agingHoldTime: '时效保温时间(min)',
  aging_hold_time: '时效保温时间(min)',
  stabilizationTemp: '稳定化温度(℃)',
  stabilization_temp: '稳定化温度(℃)',
  stabilizationTime: '稳定化时间(min)',
  stabilization_time: '稳定化时间(min)',
  coolingRate: '冷却速度(℃/s)',
  cooling_rate: '冷却速度(℃/s)',
  weldingMethod: '焊接方法',
  welding_method: '焊接方法',
  weldingMaterial: '焊接材料/焊材',
  welding_material: '焊接材料/焊材',
  weldingMaterialGrade: '焊材牌号',
  welding_material_grade: '焊材牌号',
  preheatTemp: '预热温度(℃)',
  preheat_temp: '预热温度(℃)',
  interpassTemp: '层间温度(℃)',
  interpass_temp: '层间温度(℃)',
  pwhtTemp: '焊后热处理温度(℃)',
  pwht_temp: '焊后热处理温度(℃)',
  pwhtHoldTime: '焊后热处理保温时间(h)',
  pwht_hold_time: '焊后热处理保温时间(h)',
  pwhtCoolingMethod: '焊后热处理冷却方式',
  heatInput: '焊接热输入(kJ/cm)',
  heat_input: '焊接热输入(kJ/cm)',
  weldingPosition: '焊接位置',
  welding_position: '焊接位置',
  postWeldCondition: '焊后状态',
  post_weld_condition: '焊后状态',
  castingProcess: '铸造工艺',
  casting_process: '铸造工艺',
  heatTreatment: '热处理工艺',
  heat_treatment: '热处理工艺',
  surfaceTreatment: '表面处理工艺',
  surface_treatment: '表面处理工艺',
  hotWorkingProcess: '热加工工艺',
  hot_working_process: '热加工工艺',
  coolingMethod: '冷却方式',
  cooling_method: '冷却方式',
  rollingProcessDescription: '轧制工艺描述',
  manufacturingProcessDescription: '制备工艺描述',

  // ═══════════════════════════════════════════════════════
  // 6. 微观结构
  // ═══════════════════════════════════════════════════════
  microstructureDesc: '金相组织描述',
  phaseComposition: '相组成',
  ferriteFraction: '铁素体含量(%)',
  ferrite_fraction: '铁素体含量(%)',
  pearliteFraction: '珠光体含量(%)',
  pearlite_fraction: '珠光体含量(%)',
  martensiteFraction: '马氏体含量(%)',
  martensite_fraction: '马氏体含量(%)',
  bainiteFraction: '贝氏体含量(%)',
  bainite_fraction: '贝氏体含量(%)',
  austeniteFraction: '奥氏体含量(%)',
  austenite_fraction: '奥氏体含量(%)',
  deltaFerriteFraction: 'δ铁素体含量(%)',
  delta_ferrite_fraction: 'δ铁素体含量(%)',
  grainSize: '晶粒度/晶粒尺寸(μm)',
  grain_size: '晶粒度/晶粒尺寸(μm)',
  grainSizeNo: '晶粒度级别',
  grain_size_no: '晶粒度级别',
  precipitatePhase: '析出相类型',
  precipitate_phase: '析出相类型',
  precipitateSize: '析出相尺寸(nm)',
  precipitate_size: '析出相尺寸(nm)',
  carbideType: '碳化物类型',
  carbide_type: '碳化物类型',
  carbideDistribution: '碳化物分布',
  carbide_distribution: '碳化物分布',
  inclusionRating: '夹杂物评级',
  inclusion_rating: '夹杂物评级',
  dislocationDensity: '位错密度(m⁻²)',
  dislocation_density: '位错密度(m⁻²)',
  kamAverage: 'KAM平均值',
  kam_average: 'KAM平均值',
  phaseFraction: '相占比',
  kamValue: 'KAM值',
  trapDensity: '陷阱数密度',
  hydrogenTrapType: '氢陷阱类型',
  microstructurePhaseMorphology: '相形貌',

  // ═══════════════════════════════════════════════════════
  // 7. 试验条件
  // ═══════════════════════════════════════════════════════
  testConditionType: '试验条件类型',
  test_condition_type: '试验条件类型',
  samplingPosition: '取样位置',
  sampling_position: '取样位置',
  specimenOrientation: '试样取向',
  specimen_orientation: '试样取向',
  testTemperature: '试验温度(℃)',
  test_temperature: '试验温度(℃)',
  testEnvironment: '试验环境/介质',
  test_environment: '试验环境/介质',
  specimenSize: '试样尺寸(mm)',
  specimen_size: '试样尺寸(mm)',
  loadingMode: '加载方式',
  loading_mode: '加载方式',
  strainRate: '应变速率(s⁻¹)',
  strain_rate: '应变速率(s⁻¹)',
  hydrogenEnvironment: '环境条件',
  hydrogen_environment: '环境条件',
  hydrogenPressure: '氢气压力',
  hydrogen_pressure: '氢气压力',
  testType: '试验类型',
  test_type: '试验类型',

  // ═══════════════════════════════════════════════════════
  // 8. 力学性能
  // ═══════════════════════════════════════════════════════
  tensileStrength: '抗拉强度Rm(MPa)',
  tensile_strength: '抗拉强度Rm(MPa)',
  tensileStrengthMax: '抗拉强度上限(MPa)',
  tensile_strength_max: '抗拉强度上限(MPa)',
  yieldStrength: '屈服强度Rp0.2/Rel(MPa)',
  yield_strength: '屈服强度Rp0.2/Rel(MPa)',
  yieldStrengthMax: '屈服强度上限(MPa)',
  yield_strength_max: '屈服强度上限(MPa)',
  elongation: '伸长率A(%)',
  elongationA5: '伸长率A5(%)',
  elongationA: '伸长率A(%)',
  reductionArea: '断面收缩率Z(%)',
  reduction_area: '断面收缩率Z(%)',
  reductionOfArea: '断面收缩率(%)',
  youngModulus: '弹性模量E(GPa)',
  young_modulus: '弹性模量E(GPa)',
  poissonRatio: '泊松比',
  poisson_ratio: '泊松比',
  impactEnergy: '冲击功AkV/J(J)',
  impact_energy: '冲击功AkV/J(J)',
  impactEnergyAku: '冲击功Aku(J)',
  impact_energy_aku: '冲击功Aku(J)',
  impactEnergyAkv: '冲击功Akv(J)',
  impact_energy_akv: '冲击功Akv(J)',
  impactTemp: '冲击温度(℃)',
  impact_temp: '冲击温度(℃)',
  hardnessHb: '硬度HBW',
  hardness_hb: '硬度HBW',
  hardnessHv: '硬度HV',
  hardness_hv: '硬度HV',
  hardnessHrc: '硬度HRC',
  hardness_hrc: '硬度HRC',
  hardness: '硬度',
  bendDiameter: '弯曲直径(mm)',
  bend_diameter: '弯曲直径(mm)',
  bendAngle: '弯曲角度(°)',
  bend_angle: '弯曲角度(°)',

  // ═══════════════════════════════════════════════════════
  // 9. 断裂韧性
  // ═══════════════════════════════════════════════════════
  fractureToughnessKIC: '断裂韧性KIC(MPa·m^1/2)',
  fracture_toughness_kic: '断裂韧性KIC(MPa·m^1/2)',
  ctod: '裂纹尖端张开位移CTOD(mm)',
  jIntegral: 'J积分JIC(kJ/m²)',
  j_integral: 'J积分JIC(kJ/m²)',
  tensileStrengthRatio: '屈强比',
  tensile_strength_ratio: '屈强比',
  referenceTemperatureT0: '参考温度T0(℃)',
  reference_temperature_t0: '参考温度T0(℃)',
  masterCurveIndex: '主曲线索引',
  master_curve_index: '主曲线索引',
  fractureFeatureDesc: '断裂特征描述',
  fracture_feature_desc: '断裂特征描述',
  fractureToughness: '断裂韧性',
  fracture_toughness: '断裂韧性',

  // ═══════════════════════════════════════════════════════
  // 10. 蠕变性能
  // ═══════════════════════════════════════════════════════
  creepTemp: '蠕变试验温度(℃)',
  creep_temp: '蠕变试验温度(℃)',
  creepStress: '蠕变试验应力(MPa)',
  creep_stress: '蠕变试验应力(MPa)',
  creepRuptureLife: '蠕变断裂寿命(h)',
  creep_rupture_life: '蠕变断裂寿命(h)',
  minCreepRate: '最小蠕变速率(%/h或h⁻¹)',
  min_creep_rate: '最小蠕变速率(%/h或h⁻¹)',
  tertiaryCreepRate: '三阶段蠕变速率(%/h)',
  tertiary_creep_rate: '三阶段蠕变速率(%/h)',
  creepElongation: '蠕变延伸率(%)',
  creep_elongation: '蠕变延伸率(%)',
  creepReductionArea: '蠕变断面收缩率(%)',
  creep_reduction_area: '蠕变断面收缩率(%)',
  creepStrength: '蠕变强度/许用应力(MPa)',
  creep_strength: '蠕变强度/许用应力(MPa)',
  larsonMillerParam: 'Larson-Miller参数',
  larson_miller_param: 'Larson-Miller参数',

  // ═══════════════════════════════════════════════════════
  // 11. 疲劳性能
  // ═══════════════════════════════════════════════════════
  fatigueLife: '疲劳寿命(Nf/周次)',
  fatigue_life: '疲劳寿命(Nf/周次)',
  fatigueLimit: '疲劳极限(MPa)',
  fatigue_limit: '疲劳极限(MPa)',
  fatigueStrengthCoeff: '疲劳强度系数(MPa)',
  fatigue_strength_coeff: '疲劳强度系数(MPa)',
  fatigueStrengthExponent: '疲劳强度指数b',
  fatigue_strength_exponent: '疲劳强度指数b',
  fatigueDuctilityCoeff: '疲劳延性系数',
  fatigue_ductility_coeff: '疲劳延性系数',
  fatigueDuctilityExponent: '疲劳延性指数c',
  fatigue_ductility_exponent: '疲劳延性指数c',
  cyclicStressStrainCoeff: '循环强度系数K\'',
  cyclic_stress_strain_coeff: '循环强度系数K\'',
  cyclicStrainHardeningExp: '循环应变硬化指数n\'',
  cyclic_strain_hardening_exp: '循环应变硬化指数n\'',
  stressAmplitude: '应力幅(MPa)',
  stress_amplitude: '应力幅(MPa)',
  strainAmplitude: '应变幅(%)',
  strain_amplitude: '应变幅(%)',
  maxStress: '最大应力(MPa)',
  max_stress: '最大应力(MPa)',
  minStress: '最小应力(MPa)',
  min_stress: '最小应力(MPa)',
  stressRatio: '应力比R',
  stress_ratio: '应力比R',
  frequency: '加载频率(Hz)',

  // ═══════════════════════════════════════════════════════
  // 12. 耐腐蚀性能
  // ═══════════════════════════════════════════════════════
  corrosionType: '腐蚀类型',
  corrosion_type: '腐蚀类型',
  corrosionMedium: '腐蚀介质',
  corrosion_medium: '腐蚀介质',
  corrosionTemp: '腐蚀温度(℃)',
  corrosion_temp: '腐蚀温度(℃)',
  corrosionPressure: '腐蚀压力(MPa)',
  corrosion_pressure: '腐蚀压力(MPa)',
  corrosionRate: '腐蚀速率(mm/a)',
  corrosion_rate: '腐蚀速率(mm/a)',
  sccThresholdStress: 'SCC门槛应力(MPa)',
  scc_threshold_stress: 'SCC门槛应力(MPa)',
  sccThresholdKISCC: '应力腐蚀门槛值KISCC(MPa·m^1/2)',
  scc_threshold_kiscc: '应力腐蚀门槛值KISCC(MPa·m^1/2)',
  intergranularCorrosionResult: '晶间腐蚀结果',
  intergranular_corrosion_result: '晶间腐蚀结果',
  pittingPotential: '点蚀电位(V)',
  pitting_potential: '点蚀电位(V)',
  passivationCurrent: '钝化电流密度(A/cm²)',
  passivation_current: '钝化电流密度(A/cm²)',
  corrosionTestDuration: '腐蚀试验时间(h)',
  corrosion_test_duration: '腐蚀试验时间(h)',

  // ═══════════════════════════════════════════════════════
  // 13. 高温性能
  // ═══════════════════════════════════════════════════════
  highTempTensileStrength: '高温抗拉强度(MPa)',
  high_temp_tensile_strength: '高温抗拉强度(MPa)',
  highTempYieldStrength: '高温屈服强度(MPa)',
  high_temp_yield_strength: '高温屈服强度(MPa)',
  highTempElongation: '高温伸长率(%)',
  high_temp_elongation: '高温伸长率(%)',
  highTempReductionArea: '高温断面收缩率(%)',
  high_temp_reduction_area: '高温断面收缩率(%)',
  highTempYoungModulus: '高温弹性模量(GPa)',
  high_temp_young_modulus: '高温弹性模量(GPa)',
  highTempImpactEnergy: '高温冲击功(J)',
  high_temp_impact_energy: '高温冲击功(J)',
  highTempHardness: '高温硬度',
  high_temp_hardness: '高温硬度',
  hotTensileTemp: '高温拉伸温度(℃)',
  hot_tensile_temp: '高温拉伸温度(℃)',

  // ═══════════════════════════════════════════════════════
  // 14. 焊接接头性能
  // ═══════════════════════════════════════════════════════
  weldTensileStrength: '焊接接头抗拉强度(MPa)',
  weld_tensile_strength: '焊接接头抗拉强度(MPa)',
  weldYieldStrength: '焊接接头屈服强度(MPa)',
  weld_yield_strength: '焊接接头屈服强度(MPa)',
  weldElongation: '焊接接头伸长率(%)',
  weld_elongation: '焊接接头伸长率(%)',
  weldImpactEnergy: '焊接接头冲击功(J)',
  weld_impact_energy: '焊接接头冲击功(J)',
  weldImpactTemp: '焊接接头冲击温度(℃)',
  weld_impact_temp: '焊接接头冲击温度(℃)',
  weldHardnessMax: '焊接接头最大硬度(HV)',
  weld_hardness_max: '焊接接头最大硬度(HV)',
  weldBendTestResult: '焊接接头弯曲试验结果',
  weld_bend_test_result: '焊接接头弯曲试验结果',
  hazToughness: '热影响区韧性(J)',
  haz_toughness: '热影响区韧性(J)',
  weldCreepRuptureLife: '焊接接头蠕变断裂寿命(h)',
  weld_creep_rupture_life: '焊接接头蠕变断裂寿命(h)',
  weldFatigueLife: '焊接接头疲劳寿命(周次)',
  weld_fatigue_life: '焊接接头疲劳寿命(周次)',

  // ═══════════════════════════════════════════════════════
  // 15. 经验公式/本构模型
  // ═══════════════════════════════════════════════════════
  formulaName: '公式/模型名称',
  formula_name: '公式/模型名称',
  formulaLatex: '公式(LaTeX格式)',
  formula_latex: '公式(LaTeX格式)',
  formulaParamDesc: '参数描述',
  formula_param_desc: '参数描述',
  constitutiveModel: '本构模型',
  constitutive_model: '本构模型',
  creepLifeModel: '蠕变寿命模型',
  creep_life_model: '蠕变寿命模型',
  literatureTitle: '文献标题',
  literature_title: '文献标题',
  literatureSource: '文献来源',
  literature_source: '文献来源',
  parameterDescription: '参数描述',

  // ═══════════════════════════════════════════════════════
  // 16. 碳当量
  // ═══════════════════════════════════════════════════════
  ceqFormula: '碳当量公式',
  ceq_formula: '碳当量公式',
  ceqValue: '碳当量值',
  ceq_value: '碳当量值',
  pcmFormula: '冷裂纹敏感指数公式',
  pcm_formula: '冷裂纹敏感指数公式',
  pcmValue: '冷裂纹敏感指数',
  pcm_value: '冷裂纹敏感指数',

  // ═══════════════════════════════════════════════════════
  // 17. 备注
  // ═══════════════════════════════════════════════════════
  customFields: '自定义字段',
  remarks: '备注',
  mechRemark: '力学性能备注',
  mech_remark: '力学性能备注',
  otherRemark: '其他备注',
  other_remark: '其他备注',
  remark: '备注',

  // ═══════════════════════════════════════════════════════
  // 18. 氢相关性能
  // ═══════════════════════════════════════════════════════
  hydrogenPermeationRate: '氢渗透速率',
  hydrogen_permeation_rate: '氢渗透速率',
  hydrogenDiffusionCoeff: '氢扩散系数',
  hydrogen_diffusion_coeff: '氢扩散系数',

  // ═══════════════════════════════════════════════════════
  // 19. 物理性能
  // ═══════════════════════════════════════════════════════
  density: '密度',
  meltingPoint: '熔点',
  melting_point: '熔点',
  thermalConductivity: '热导率',
  thermal_conductivity: '热导率',
  elasticModulus: '弹性模量',
  elastic_modulus: '弹性模量',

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

function flattenValue(val: any): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function escapeCsvField(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return '"' + val.replace(/"/g, '""') + '"';
  }
  return val;
}

/**
 * 将字段名转换为中文标签
 * 优先使用映射表，未映射的字段保留原样或做简单转换
 */
function fieldToLabel(fieldName: string): string {
  // 1. 精确匹配映射表
  if (FIELD_LABEL_MAP[fieldName]) {
    return FIELD_LABEL_MAP[fieldName];
  }

  // 2. 中文字段直接返回
  if (/[\u4e00-\u9fa5]/.test(fieldName)) {
    return fieldName;
  }

  // 3. snake_case 转为空格分隔的大写格式
  if (fieldName.includes('_')) {
    return fieldName.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  // 4. camelCase 转为空格分隔
  const camelSplit = fieldName.replace(/([A-Z])/g, ' $1').trim();
  if (camelSplit !== fieldName) {
    return camelSplit.charAt(0).toUpperCase() + camelSplit.slice(1);
  }

  return fieldName;
}

function recordsToCsv(records: any[], fields?: string[]): string {
  const list = Array.isArray(records) ? records : [records];
  if (list.length === 0) return '';

  const allKeys = new Set<string>();
  if (fields) {
    fields.forEach(f => allKeys.add(f));
  }
  
  for (const rec of list) {
    if (rec && typeof rec === 'object') {
      if (rec.customFields && typeof rec.customFields === 'object' && !Array.isArray(rec.customFields)) {
        Object.keys(rec.customFields).forEach(k => allKeys.add(k));
      }
      Object.keys(rec).forEach(k => allKeys.add(k));
    }
  }
  
  const headers = Array.from(allKeys);

  const headerRow = headers.map(h => escapeCsvField(fieldToLabel(h))).join(',');

  const dataRows = list.map(rec => {
    return headers.map(h => {
      let val = rec?.[h];
      if (val === undefined && rec?.customFields && typeof rec.customFields === 'object') {
        val = rec.customFields[h];
      }
      return escapeCsvField(flattenValue(val));
    }).join(',');
  });

  return [headerRow, ...dataRows].join('\n');
}

export async function exportRoutes(fastify: FastifyInstance) {
  fastify.get('/api/tasks/:id/export', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { format } = request.query as { format?: string };

    const [task, comparison] = await Promise.all([
      db.select().from(extractionTasks).where(eq(extractionTasks.id, id)),
      db.select().from(comparisonResults).where(eq(comparisonResults.taskId, id)),
    ]);

    if (!task[0]) {
      return reply.status(404).send({ error: 'Task not found' });
    }

    const finalResult = comparison[0]?.finalJson ? JSON.parse(comparison[0].finalJson) : [];
    
    // 导出前做字段归一化，确保没有重复字段
    const normalizedResult = normalizeRecords(finalResult, { mergeCustomFields: true });

    if (format === 'csv') {
      const csv = recordsToCsv(normalizedResult);
      const filename = encodeURIComponent(task[0].title).replace(/'/g, '%27');
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename*=UTF-8''${filename}.csv`);
      return csv;
    } else {
      const filename = encodeURIComponent(task[0].title).replace(/'/g, '%27');
      reply.header('Content-Type', 'application/json; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename*=UTF-8''${filename}.json`);
      return {
        task: task[0],
        result: normalizedResult,
      };
    }
  });

  fastify.post('/api/export/batch', async (request, reply) => {
    const body = request.body as { task_ids: string[]; format: string; fields?: string[] };

    const tasks = await db.select().from(extractionTasks).where(or(...body.task_ids.map(id => eq(extractionTasks.id, id))));
    
    const allRecords: any[] = [];
    await Promise.all(body.task_ids.map(async taskId => {
      const [comparison] = await db.select().from(comparisonResults).where(eq(comparisonResults.taskId, taskId));
      const finalResult = comparison?.finalJson ? JSON.parse(comparison.finalJson) : [];
      const list = Array.isArray(finalResult) ? finalResult : [finalResult];
      list.forEach((rec: any) => allRecords.push(rec));
    }));

    if (body.format === 'csv') {
      const csv = recordsToCsv(allRecords, body.fields);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename*=UTF-8''batch_export.csv`);
      return csv;
    } else {
      reply.header('Content-Type', 'application/json; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename*=UTF-8''batch_export.json`);
      return {
        tasks,
        results: allRecords,
      };
    }
  });
}
