// 中英文同义字段映射表
// key 为标准字段名（英文驼峰），value 为可能的变体（包括中文、英文变体、snake_case等）
export const FIELD_NORMALIZATION_MAP: Record<string, string[]> = {
  // 基础信息
  gradeName: ['牌号', '牌号名称', '材料牌号', 'steelGrade', 'steel_grade', 'name', '名称', 'grade'],
  testGroupId: ['试验组别ID', '试验组ID', 'groupID', 'group_id', 'test_group_id'],
  testConditionType: ['试验条件类型', 'test_condition_type'],
  testType: ['试验类型', '测试类型', 'test_type', 'testType', '试验方法'],
  samplingPosition: ['取样位置', 'sampleLocation', 'sample_location', 'sampling_location', 'Sampling Location', 'samplingLocation', '取样部位'],
  testTemperature: ['试验温度', '温度', 'temperature', 'test_temperature'],
  
  // 力学性能
  tensileStrength: ['抗拉强度', '抗拉强度(MPa)', 'tensile_strength', 'tensileStrength', 'Rm', 'UTS'],
  yieldStrength: ['屈服强度', '屈服强度(MPa)', 'yield_strength', 'yieldStrength', 'Rp0.2', 'YS'],
  elongation: ['伸长率', '伸长率(%)', '断后伸长率', '延伸率', 'elongation_rate', 'elongation', 'A', 'EL'],
  reductionArea: ['断面收缩率', '断面收缩率(%)', 'reduction_of_area', 'reduction_area', 'reductionOfArea', 'Reduction Of Area', 'Z', 'RA'],
  impactEnergy: ['冲击功', '冲击功(J)', 'impact_energy', 'impactEnergy', 'Akv', 'Kv'],
  hardnessHb: ['硬度HB', '硬度', 'hardness', 'HB', 'hb', '布氏硬度'],
  hardnessHrc: ['硬度HRC', 'HRC', 'hrc', '洛氏硬度'],
  hardnessHv: ['硬度HV', 'HV', 'hv', '维氏硬度', 'Vickers hardness'],
  fractureToughnessKic: ['断裂韧性Kic', '断裂韧性', 'fracture_toughness_kic', 'Fracture Toughness Kic', 'kic', 'KIC', '平面应变断裂韧性'],
  fractureToughnessJic: ['断裂韧性Jic', 'J积分', 'jic', 'JIC', 'fracture_toughness_jic', 'J积分断裂韧性'],
  ctod: ['裂纹尖端张开位移', 'CTOD', 'Ctod', 'crack_tip_opening_displacement'],
  fatigueLimit: ['疲劳极限', '疲劳强度', 'fatigue_limit', 'fatigueLimit', 'endurance limit'],
  fatigueRatio: ['疲劳比', 'fatigue_ratio', 'fatigueRatio'],
  fatigueCrackGrowthRate: ['疲劳裂纹扩展速率', 'da/dN', 'fatigue_crack_growth_rate', 'fatigueCrackGrowthRate'],
  creepStrength: ['蠕变强度', 'creep_strength', 'creepStrength'],
  creepRuptureStrength: ['持久强度', '蠕变断裂强度', 'creep_rupture_strength', 'creepRuptureStrength', 'stress rupture strength'],
  creepRate: ['蠕变速率', 'creep_rate', 'creepRate', 'minimum creep rate'],
  shearStrength: ['剪切强度', 'shear_strength', 'shearStrength'],
  compressiveStrength: ['抗压强度', 'compressive_strength', 'compressiveStrength'],
  poissonRatio: ['泊松比', 'poisson_ratio', 'Poisson ratio', 'ν', 'poissonRatio'],
  elasticModulus: ['弹性模量', '杨氏模量', 'elastic_modulus', 'elasticModulus', 'Young modulus', 'E'],
  shearModulus: ['剪切模量', '切变模量', 'shear_modulus', 'shearModulus', 'G'],
  impactTemp: ['冲击温度', '冲击试验温度', 'impact_temp', 'impactTemp', 'impact test temperature'],

  // 氢脆相关
  hydrogenEmbrittlementIndex: ['氢脆指数', 'hydrogen_embrittlement_index', 'HEI', 'hei'],
  notchTensileStrength: ['缺口抗拉强度', 'notch_tensile_strength', 'Notch Tensile Strength'],
  notchTensileStrengthRatio: ['缺口抗拉强度比', 'notch_tensile_strength_ratio', 'Notch Tensile Strength Ratio'],
  elongationLossAfterHydrogen: ['充氢后伸长率损失', 'elongation_loss_after_hydrogen', 'Elongation Loss After Hydrogen'],
  reductionAreaLossAfterHydrogen: ['充氢后断面收缩率损失', 'reduction_area_loss_after_hydrogen', 'Reduction Area Loss After Hydrogen'],
  reductionAreaRatio: ['断面收缩率比', 'reduction_area_ratio', 'Reduction Area Ratio'],
  elongationRatio: ['伸长率比', 'elongation_ratio', 'Elongation Ratio'],
  ductileAreaRatio: ['韧性面积比', 'ductile_area_ratio', 'Ductile Area Ratio', 'Dimple Area Ratio', 'dimpleAreaRatio'],
  ctodRatio: ['CTOD比', 'ctod_ratio', 'Ctod Ratio'],

  // 氢环境
  hydrogenEnvironment: ['氢环境', 'hydrogen_environment', 'env'],
  hydrogenChargingMethod: ['充氢方法', '充氢方式', 'hydrogen_charging_method', 'Hydrogen Charging Method'],
  hydrogenChargingTime: ['充氢时间', 'hydrogen_charging_time', 'Hydrogen Charging Time'],
  hydrogenChargingTemp: ['充氢温度', 'hydrogen_charging_temp', 'Hydrogen Charging Temp', 'chargingTemperature', 'charging_temperature'],
  hydrogenDopingRatio: ['掺氢比例', 'hydrogen_doping_ratio', 'Hydrogen Doping Ratio', '掺氢比'],
  hydrogenConcentrationRatio: ['氢浓度比', 'hydrogen_concentration_ratio', 'Hydrogen Concentration Ratio'],

  // 氢渗透
  effectiveHydrogenDiffusivity: ['有效氢扩散系数', 'effective_hydrogen_diffusivity', 'Effective Hydrogen Diffusivity'],
  apparentHydrogenSolubility: ['表观氢溶解度', 'apparent_hydrogen_solubility', 'Apparent Hydrogen Solubility'],
  hydrogenPermeability: ['氢渗透率', 'hydrogen_permeability', 'Hydrogen Permeability'],
  hydrogenConcentrationProfile: ['氢浓度分布', 'hydrogen_concentration_profile', 'Hydrogen Concentration Profile'],
  surfaceAdsorbedHydrogenConcentration: ['表面吸附氢浓度', 'surface_adsorbed_hydrogen_concentration', 'Surface Adsorbed Hydrogen Concentration'],
  hicThresholdStress: ['HIC阈值应力', 'hic_threshold_stress', 'Hic Threshold Stress'],

  // 研究信息
  researchObject: ['研究对象', 'research_object', 'Research Object'],
  researchObjectType: ['研究对象类型', 'research_object_type', 'Research Object Type'],
  researchMethodName: ['研究方法名称', 'research_method_name', 'Research Method Name'],
  researchMethodType: ['研究方法类型', 'research_method_type', 'Research Method Type'],
  researchMethodDescription: ['研究方法描述', 'research_method_description', 'Research Method Description'],
  testConclusionDescription: ['试验结论描述', 'test_conclusion_description', 'Test Conclusion Description', '结论'],

  // 材料信息
  chemicalComposition: ['化学成分', 'chem_composition', 'Composition', 'chem_composition_json', '元素成分'],
  manufacturingProcessDescription: ['制备工艺描述', 'manufacturing_process_description', 'Manufacturing Process Description', '制备工艺'],
  microstructurePhaseComposition: ['相组成', 'microstructure_phase_composition', 'Microstructure Phase Composition', '相成分'],
  microstructurePhaseMorphology: ['相形貌', 'microstructure_phase_morphology', 'Microstructure Phase Morphology'],
  dislocationDensity: ['位错密度', 'dislocation_density', 'Dislocation Density'],
  hydrogenTrapType: ['氢陷阱类型', 'hydrogen_trap_type', 'Hydrogen Trap Type', '陷阱类型', '氢陷阱相关'],

  // 试样信息
  specimenOrientation: ['试样取向', 'specimen_orientation', 'Specimen Orientation', '取样方向'],
  weldingProcess: ['焊接工艺', 'welding_process', 'Welding Process', '焊接方法'],

  // 断口分析
  fractureFeatureDesc: ['断口特征描述', 'fracture_feature_desc', 'Fracture Feature Desc', '断口形貌'],

  // 工艺信息
  heatTreatmentProcess: ['热处理工艺', 'heat_treatment', 'heatTreatment', '热处理'],
  hotWorkingProcess: ['热加工工艺', 'hot_working_process', 'Hot Working Process', '热加工'],
  coolingMethod: ['冷却方式', 'cooling_method', 'Cooling Method', '冷却方法'],
  coolingRate: ['冷却速度', 'cooling_rate', 'Cooling Rate', '冷却速率'],
  rollingProcessDescription: ['轧制工艺描述', 'rolling_process', 'Rolling Process', '轧制工艺'],
  solutionTemp: ['固溶温度', '固溶处理温度', 'solution_temp', 'solutionTemp', 'solution temperature'],
  solutionTime: ['固溶时间', '固溶处理时间', 'solution_time', 'solutionTime', 'solution time'],
  quenchingTemp: ['淬火温度', '淬硬温度', 'quenching_temp', 'quenchingTemp', 'quenching temperature'],
  quenchingMedium: ['淬火介质', '冷却介质', 'quenching_medium', 'quenchingMedium', 'quenchant'],
  temperingTemp: ['回火温度', 'tempering_temp', 'temperingTemp', 'tempering temperature'],
  temperingTime: ['回火时间', 'tempering_time', 'temperingTime', 'tempering time'],
  agingTemp: ['时效温度', 'aging_temp', 'agingTemp', 'aging temperature'],
  agingTime: ['时效时间', 'aging_time', 'agingTime', 'aging time'],
  annealingTemp: ['退火温度', 'annealing_temp', 'annealingTemp', 'annealing temperature'],
  annealingTime: ['退火时间', 'annealing_time', 'annealingTime', 'annealing time'],
  normalizingTemp: ['正火温度', 'normalizing_temp', 'normalizingTemp', 'normalizing temperature'],
  normalizingTime: ['正火时间', 'normalizing_time', 'normalizingTime', 'normalizing time'],
  warmWorkingTemp: ['温加工温度', 'warm_working_temp', 'warmWorkingTemp'],
  coldWorkingRate: ['冷加工率', '冷变形量', 'cold_working_rate', 'coldWorkingRate', 'cold working reduction'],

  // 试验条件
  testStandard: ['试验标准', '测试标准', 'test_standard', 'testStandard', 'test method standard'],
  testEnvironment: ['试验环境', '环境条件', 'test_environment', 'testEnvironment', 'environment', 'atmosphere'],
  sampleOrientation: ['试样取向', 'specimen_orientation', 'Specimen Orientation', '取样方向', 'sample_orientation', 'sampleOrientation'],
  sampleThickness: ['试样厚度', '样厚', 'sample_thickness', 'sampleThickness', 'specimen thickness'],
  hydrogenPressure: ['氢气压力', '充氢压力', 'hydrogen_pressure', 'Hydrogen Pressure', '充氢压力MPa', 'H2 pressure'],
  hydrogenConcentration: ['氢浓度', 'hydrogen_concentration', 'Hydrogen Concentration', 'hydrogen content', '氢含量'],
  chargingMethod: ['charging_method', 'chargingMethod'],
  chargingTime: ['charging_time', 'chargingTime'],
  strainRate: ['应变速率', '应变率', 'strain_rate', 'strainRate', 'strain speed'],
  stressRatio: ['应力比', '应力幅比', 'stress_ratio', 'stressRatio', 'R ratio'],
  testDirection: ['试验方向', '测试方向', 'test_direction', 'testDirection', 'loading direction'],
  notchType: ['缺口类型', 'notch_type', 'notchType', 'notch shape'],

  // 微观组织
  microstructure: ['微观组织', '显微组织', 'microstructure', '金相组织'],
  grainSize: ['晶粒尺寸', 'grain_size', 'Grain Size', '晶粒度', 'average grain size'],
  phaseFraction: ['相占比', 'phase_fraction', 'Phase Fraction', '体积分数'],
  kamValue: ['KAM值', 'kam_value', 'KAM Value', 'Kernel Average Misorientation'],
  trapDensity: ['陷阱数密度', 'trap_density', 'Trap Density', '氢陷阱密度'],
  austeniteGrainSize: ['奥氏体晶粒度', 'austenite_grain_size', 'austeniteGrainSize', '奥氏体晶粒尺寸'],
  ferriteContent: ['铁素体含量', '铁素体体积分数', 'ferrite_content', 'ferriteContent', 'ferrite fraction', 'δ-ferrite content'],
  austeniteContent: ['奥氏体含量', '奥氏体体积分数', 'austenite_content', 'austeniteContent', 'austenite fraction'],
  martensiteContent: ['马氏体含量', '马氏体体积分数', 'martensite_content', 'martensiteContent', 'martensite fraction'],
  pearliteContent: ['珠光体含量', '珠光体体积分数', 'pearlite_content', 'pearliteContent', 'pearlite fraction'],
  bainiteContent: ['贝氏体含量', '贝氏体体积分数', 'bainite_content', 'bainiteContent', 'bainite fraction'],
  precipitatedPhase: ['析出相', '沉淀相', 'precipitated_phase', 'precipitatedPhase', 'precipitate'],
  inclusionRating: ['夹杂物评级', '夹杂物等级', 'inclusion_rating', 'inclusionRating', 'inclusion grade'],

  // 物理性能
  density: ['密度', 'density'],
  thermalConductivity: ['热导率', '导热系数', 'thermal_conductivity', 'thermalConductivity', 'k', 'λ'],
  thermalExpansionCoeff: ['热膨胀系数', '线膨胀系数', 'thermal_expansion_coeff', 'thermalExpansionCoeff', 'CTE', 'α'],
  specificHeat: ['比热容', '比热', 'specific_heat', 'specificHeat', 'Cp'],
  electricalResistivity: ['电阻率', '电阻系数', 'electrical_resistivity', 'electricalResistivity'],
  meltingPoint: ['熔点', '熔化温度', 'melting_point', 'meltingPoint', 'melting temperature', 'Tm'],
  curieTemperature: ['居里温度', '居里点', 'curie_temperature', 'curieTemperature', 'Tc'],
  magneticPermeability: ['磁导率', '导磁率', 'magnetic_permeability', 'magneticPermeability', 'μ'],

  // 腐蚀性能
  corrosionRate: ['腐蚀速率', '腐蚀速度', 'corrosion_rate', 'corrosionRate'],
  corrosionType: ['腐蚀类型', '腐蚀形态', 'corrosion_type', 'corrosionType'],
  intergranularCorrosion: ['晶间腐蚀', 'intergranular_corrosion', 'intergranularCorrosion', 'IGC', 'intergranular attack'],
  pittingCorrosionResistance: ['耐点蚀性能', '点蚀抗力', 'pitting_corrosion_resistance', 'pittingCorrosionResistance', 'pitting resistance', 'PREN'],
  stressCorrosionCracking: ['应力腐蚀开裂', '应力腐蚀', 'stress_corrosion_cracking', 'stressCorrosionCracking', 'SCC'],
  creviceCorrosion: ['缝隙腐蚀', 'crevice_corrosion', 'creviceCorrosion'],
  corrosionMedium: ['腐蚀介质', '腐蚀环境', 'corrosion_medium', 'corrosionMedium', 'corrosive medium'],
  corrosionTemp: ['腐蚀温度', 'corrosion_temp', 'corrosionTemp', 'corrosion temperature'],

  // 备注
  processRemark: ['工艺备注', '工艺说明', 'process_remark', 'processRemark'],
  microstructureRemark: ['显微组织备注', '微观组织说明', 'microstructure_remark', 'microstructureRemark'],
  
  // 文献信息
  literatureTitle: ['文献标题', 'literature_title', 'Literature Title', '论文标题', 'title'],
  literatureSource: ['文献来源', 'literature_source', 'Literature Source', '论文来源', '来源'],
  
  // 公式相关
  formulaName: ['公式名称', 'formula_name', 'Formula Name', '公式名'],
  formulaLatex: ['公式LaTeX', 'formula_latex', 'Formula LaTeX', 'LaTeX公式'],
  parameterDescription: ['参数描述', 'parameter_description', 'Parameter Description', '参数说明'],
  
  // 其他
  serialNo: ['序号', 'serial_no', '编号', 'No', 'no', 'number'],
  fileName: ['文件名', 'file_name', 'File Name'],
  keywords: ['关键词', 'keyword', 'Keyword', '关键字'],
};

// 反向映射：从任意变体找到标准字段名
let reverseMap: Map<string, string> | null = null;

function buildReverseMap() {
  const map = new Map<string, string>();
  for (const [standard, variants] of Object.entries(FIELD_NORMALIZATION_MAP)) {
    map.set(standard.toLowerCase(), standard);
    for (const variant of variants) {
      map.set(variant.toLowerCase().replace(/[_\s]/g, ''), standard);
      map.set(variant.toLowerCase(), standard);
    }
  }
  return map;
}

function getReverseMap() {
  if (!reverseMap) {
    reverseMap = buildReverseMap();
  }
  return reverseMap;
}

export function setFieldAliases(aliases: Array<{ alias: string; canonical: string }>) {
  // 获取现有 map，而不是重建（避免并发时丢失其他任务已添加的别名）
  const map = getReverseMap();
  for (const { alias, canonical } of aliases) {
    map.set(alias.toLowerCase().replace(/[_\s]/g, ''), canonical);
    map.set(alias.toLowerCase(), canonical);
  }
  // 不需要重新赋值 reverseMap，因为 getReverseMap() 返回的是同一个引用
}

export function normalizeFieldName(fieldName: string): string {
  if (!fieldName) return fieldName;
  
  const map = getReverseMap();
  
  // 精确匹配（不区分大小写）
  const lower = fieldName.toLowerCase();
  if (map.has(lower)) {
    return map.get(lower)!;
  }
  
  // 去除下划线和空格后匹配
  const normalized = lower.replace(/[_\s]/g, '');
  if (map.has(normalized)) {
    return map.get(normalized)!;
  }
  
  // 没有匹配的返回原名
  return fieldName;
}

export interface NormalizeOptions {
  mergeCustomFields?: boolean;
  keepOriginalFields?: boolean;
}

export function normalizeRecord(record: Record<string, any>, options: NormalizeOptions = {}): Record<string, any> {
  const { mergeCustomFields = true, keepOriginalFields = false } = options;
  
  const result: Record<string, any> = {};
  const originalFields = new Set(Object.keys(record));
  
  for (const [key, value] of Object.entries(record)) {
    // 跳过 customFields 单独处理
    if (key === 'customFields') continue;
    
    const standardKey = normalizeFieldName(key);
    
    // 如果标准字段已存在且有值，保留更完整的值
    if (result.hasOwnProperty(standardKey)) {
      const existing = result[standardKey];
      const existingEmpty = existing === null || existing === undefined || 
        (typeof existing === 'string' && existing.trim() === '') ||
        (Array.isArray(existing) && existing.length === 0) ||
        (typeof existing === 'object' && existing !== null && Object.keys(existing).length === 0);
      
      const newValueEmpty = value === null || value === undefined ||
        (typeof value === 'string' && value.trim() === '') ||
        (Array.isArray(value) && value.length === 0) ||
        (typeof value === 'object' && value !== null && Object.keys(value).length === 0);
      
      // 如果现有值为空，用新值
      if (existingEmpty && !newValueEmpty) {
        result[standardKey] = value;
      }
      // 如果都是对象，合并
      else if (typeof existing === 'object' && existing !== null && !Array.isArray(existing) &&
               typeof value === 'object' && value !== null && !Array.isArray(value)) {
        result[standardKey] = { ...value, ...existing };
      }
      // 否则保留现有值
    } else {
      result[standardKey] = value;
    }
    
    if (keepOriginalFields && standardKey !== key) {
      result[`_original_${key}`] = value;
    }
  }
  
  // 处理 customFields
  if (mergeCustomFields && record.customFields && typeof record.customFields === 'object') {
    const customFields = record.customFields as Record<string, any>;
    
    for (const [customKey, customValue] of Object.entries(customFields)) {
      const standardKey = normalizeFieldName(customKey);
      
      const resultEmpty = !result.hasOwnProperty(standardKey) || 
        result[standardKey] === null || result[standardKey] === undefined ||
        (typeof result[standardKey] === 'string' && result[standardKey].trim() === '');
      
      const customEmpty = customValue === null || customValue === undefined ||
        (typeof customValue === 'string' && customValue.trim() === '');
      
      if (resultEmpty && !customEmpty) {
        result[standardKey] = customValue;
      } else if (!resultEmpty && !customEmpty && typeof result[standardKey] === 'object' && result[standardKey] !== null && !Array.isArray(result[standardKey]) &&
                 typeof customValue === 'object' && customValue !== null && !Array.isArray(customValue)) {
        result[standardKey] = { ...customValue, ...result[standardKey] };
      }
    }
  }
  
  return result;
}

export function normalizeRecords(records: Record<string, any>[], options: NormalizeOptions = {}): Record<string, any>[] {
  return records.map(r => normalizeRecord(r, options));
}
