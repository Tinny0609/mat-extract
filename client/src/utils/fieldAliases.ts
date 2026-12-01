// 字段 key 别名归一
//
// 目标：把模型输出的字段 key 归一到「字段设置」中的字段名，
//      使展示名、所属类别、排序都落到字段设置上，消除中英混杂。
//
// 归一策略（按优先级）：
//   1. 精确命中字段设置字段名；
//   2. 去分隔符 + 小写后命中（覆盖大小写、snake_case/camelCase 差异，
//      如 fractureToughnessKic → fractureToughnessKIC、n → N）；
//   3. 显式同义词候选（真同义/拼写差异，如 ferriteContent → ferriteFraction）。
// 无法归一时原样返回（配置缺字段情形，留待提取升级阶段处理）。

/** 归一化：小写 + 去除分隔符 */
export function normalizeFieldKey(key: string): string {
  return key.toLowerCase().replace(/[_\s\-.]/g, '');
}

/**
 * 显式同义词：变体（归一化后） → 候选标准字段名（按优先级尝试）
 * 仅收录高置信度的语义等价 / 拼写差异，不做臆测映射。
 */
const SYNONYM_CANDIDATES: Record<string, string[]> = {
  // 组织相含量：content ↔ fraction
  ferritecontent: ['ferriteFraction'],
  pearlitecontent: ['pearliteFraction'],
  martensitecontent: ['martensiteFraction'],
  bainitecontent: ['bainiteFraction'],
  austenitecontent: ['austeniteFraction'],
  // 弹性模量 / 泊松比
  elasticmodulus: ['youngModulus', 'elasticModulus'],
  youngsmodulus: ['youngModulus', 'elasticModulus'],
  poisonratio: ['poissonRatio'],
  // 试样取向
  sampleorientation: ['specimenOrientation', 'samplingPosition'],
  // 断裂韧性
  fracturetoughnesskic: ['fractureToughnessKIC', 'KIC'],
  kic: ['KIC', 'fractureToughnessKIC'],
  fracturetoughnessjic: ['fractureToughnessJIC', 'JIC'],
  // 硬度
  hardnesshrb: ['hardnessHb', 'hardnessHv'],
  hardnesshrc: ['hardnessHrc'],
  hardnesshv: ['hardnessHv'],
  // 标准相关
  standardname: ['stdName', 'std_name'],
  stdno: ['stdNo', 'std_no'],
  standardno: ['standard_no', 'stdNo'],
  remark: ['stdRemark', 'std_remark'],
  // 组织描述
  microstructure: ['microstructureDesc', 'microstructure'],
  chemicalcomposition: ['chem_remark', 'composition'],
  // 其他工艺
  heattreatmentprocess: ['heatTreatment', 'heat_treatment_type'],
};

/** 可安全剥离的单位后缀（归一化后形式） */
const UNIT_SUFFIXES = ['unit', 'percent', 'pct', 'mpa', 'gpa'];

/** 成分前缀（归一化后形式）：composition_C → C */
const CHEM_PREFIX_RE = /^(?:chemicalcomposition|composition|chem|chemical)(.+)$/;

/**
 * 创建字段 key 归一器
 * @param configFieldNames 任务所用「字段设置」的字段名列表
 */
export function createFieldKeyResolver(
  configFieldNames: string[]
): (key: string) => string {
  const normIndex = new Map<string, string>();
  for (const name of configFieldNames) {
    if (name) normIndex.set(normalizeFieldKey(name), name);
  }
  const cfg = (n: string): string | undefined => normIndex.get(n);

  /** 剥离单位后缀后查找 */
  const lookupStripped = (n: string): string | undefined => {
    for (const suf of UNIT_SUFFIXES) {
      if (n.length > suf.length && n.endsWith(suf)) {
        const hit = cfg(n.slice(0, -suf.length));
        if (hit) return hit;
      }
    }
    return undefined;
  };

  return (key: string): string => {
    if (!key) return key;
    const n = normalizeFieldKey(key);

    // 1/2. 精确或归一化命中
    const direct = cfg(n);
    if (direct) return direct;

    // 2b. 单位后缀剥离（wearRateUnit → wearRate、tensile_strength_MPa → tensile_strength）
    const stripped = lookupStripped(n);
    if (stripped) return stripped;

    // 2c. 保温时间后缀（normalizingHoldTime → normalizingTime）
    if (n.length > 8 && n.endsWith('holdtime')) {
      const hit = cfg(`${n.slice(0, -8)}time`);
      if (hit) return hit;
    }

    // 2d. 成分前缀剥离（composition_C → C）
    const chem = n.match(CHEM_PREFIX_RE);
    if (chem) {
      const inner = chem[1];
      const hit = cfg(inner) || lookupStripped(inner);
      if (hit) return hit;
    }

    // 3. 显式同义词候选
    const candidates = SYNONYM_CANDIDATES[n];
    if (candidates) {
      for (const cand of candidates) {
        const hit = cfg(normalizeFieldKey(cand));
        if (hit) return hit;
      }
    }
    return key;
  };
}