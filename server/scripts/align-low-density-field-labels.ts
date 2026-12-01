/**
 * 字段设置结构对齐脚本：低密度钢文献数据字段集v3
 *
 * 背景：该配置是唯一未遵循统一结构的配置——
 *   - fields 为纯字符串数组 ["keyword", ...]，缺少中文名 label；
 *   - categories 为 {A:{name,fields}, ...} 异构形式。
 * 目标：对齐其余 7 套配置的规范结构——
 *   - fields 为 [{name, label, type, category}, ...]
 *   - categories 为 {类别名: [字段key], ...}（保持 A→O 类别顺序）
 *
 * 幂等：可重复执行，每次都按本文件定义覆盖写回。
 * label 与「压力容器文献数据字段集」同义字段逐字对齐，保证跨配置命名一致。
 */

import Database from 'better-sqlite3';
import * as path from 'path';

const DB_PATH = path.join(__dirname, '..', 'data', 'mat-extract.db');
const CONFIG_NAME = '低密度钢文献数据字段集v3';

type FieldType = 'text' | 'number' | 'json';

/** [字段key, 中文名, 类型] */
const CATEGORIES: Array<{ category: string; fields: Array<[string, string, FieldType]> }> = [
  {
    category: '数据来源信息',
    fields: [
      ['keyword', '关键词', 'text'],
      ['title', '标题', 'text'],
      ['doi', 'DOI', 'text'],
      ['author', '作者', 'text'],
      ['journal', '期刊', 'text'],
      ['year', '年份', 'number'],
      ['research_method', '研究方法', 'text'],
      ['research_content', '研究内容', 'text'],
      ['main_conclusion', '主要结论', 'text'],
      ['funding', '基金项目', 'text'],
      ['affiliation', '作者单位', 'text'],
      ['corresponding_author', '通讯作者', 'text'],
      ['language', '语言', 'text'],
      ['document_type', '文献类型', 'text'],
      ['volume', '卷', 'text'],
      ['issue', '期', 'text'],
      ['pages', '页码', 'text'],
      ['abstract', '摘要', 'text'],
    ],
  },
  {
    category: '材料基本信息',
    fields: [
      ['sci_category', '科技分类', 'text'],
      ['ind_category', '产业分类', 'text'],
      ['steel_grade', '牌号', 'text'],
      ['standard_no', '标准号', 'text'],
    ],
  },
  {
    category: '化学成分',
    fields: [
      ['C', 'C (%)', 'number'],
      ['Mn', 'Mn (%)', 'number'],
      ['Al', 'Al (%)', 'number'],
      ['Si', 'Si (%)', 'number'],
      ['Cr', 'Cr (%)', 'number'],
      ['Ni', 'Ni (%)', 'number'],
      ['Cu', 'Cu (%)', 'number'],
      ['V', 'V (%)', 'number'],
      ['Nb', 'Nb (%)', 'number'],
      ['Ti', 'Ti (%)', 'number'],
      ['Mo', 'Mo (%)', 'number'],
      ['P', 'P (%)', 'number'],
      ['S', 'S (%)', 'number'],
      ['N', 'N (%)', 'number'],
      ['Fe', 'Fe (%)', 'number'],
      ['other_elements', '其他元素', 'json'],
      ['chem_remark', '化学成分备注', 'text'],
    ],
  },
  {
    category: '工艺条件',
    fields: [
      ['heat_treatment_type', '热处理类型', 'text'],
      ['solution_treatment_temp', '固溶温度(℃)', 'number'],
      ['solution_treatment_time', '固溶时间(min)', 'number'],
      ['aging_temp', '时效温度(℃)', 'number'],
      ['aging_time', '时效时间(h)', 'number'],
      ['cooling_method', '冷却方式', 'text'],
      ['cooling_rate', '冷却速度(℃/s)', 'number'],
      ['cold_deformation', '冷变形量(%)', 'number'],
      ['casting_method', '铸造方式', 'text'],
      ['rolling_process', '轧制工艺', 'text'],
      ['forging_process', '锻造工艺', 'text'],
      ['welding_process', '焊接工艺', 'text'],
      ['annealing_temp', '退火温度(℃)', 'number'],
      ['annealing_time', '退火时间(h)', 'number'],
      ['tempering_temp', '回火温度(℃)', 'number'],
      ['tempering_time', '回火时间(h)', 'number'],
      ['heat_treatment_remark', '热处理备注', 'text'],
      ['other_processing', '其他工艺', 'text'],
    ],
  },
  {
    category: '结构信息',
    fields: [
      ['grain_size', '晶粒度/晶粒尺寸(μm)', 'number'],
      ['microstructure', '显微组织', 'text'],
      ['ferrite_fraction', '铁素体含量(%)', 'number'],
      ['austenite_fraction', '奥氏体含量(%)', 'number'],
      ['kappa_carbide', 'κ碳化物', 'text'],
      ['kappa_carbide_size', 'κ碳化物尺寸(nm)', 'number'],
      ['kappa_carbide_fraction', 'κ碳化物含量(%)', 'number'],
      ['precipitation_phase', '析出相', 'text'],
      ['deformation_mechanism', '变形机制', 'text'],
      ['stacking_fault_energy', '层错能(mJ/m²)', 'number'],
      ['other_structure', '其他结构信息', 'text'],
    ],
  },
  {
    category: '试验条件',
    fields: [
      ['test_temp', '试验温度(℃)', 'number'],
      ['test_medium', '试验介质', 'text'],
      ['stress_ratio', '应力比R', 'number'],
      ['loading_frequency', '加载频率(Hz)', 'number'],
      ['strain_rate', '应变速率(s⁻¹)', 'number'],
      ['specimen_size', '试样尺寸(mm)', 'text'],
      ['specimen_orientation', '试样取向', 'text'],
      ['test_standard', '试验标准', 'text'],
      ['test_atmosphere', '试验气氛', 'text'],
      ['test_pressure', '试验压力(MPa)', 'number'],
      ['other_test_conditions', '其他试验条件', 'text'],
    ],
  },
  {
    category: '力学性能',
    fields: [
      ['yield_strength', '屈服强度Rp0.2/Rel(MPa)', 'number'],
      ['tensile_strength', '抗拉强度Rm(MPa)', 'number'],
      ['elongation', '伸长率A(%)', 'number'],
      ['reduction_of_area', '断面收缩率Z(%)', 'number'],
      ['hardness', '硬度', 'text'],
      ['impact_energy', '冲击功AkV/J(J)', 'number'],
      ['elastic_modulus', '弹性模量E(GPa)', 'number'],
      ['poissons_ratio', '泊松比', 'number'],
      ['work_hardening_rate', '加工硬化率', 'number'],
      ['true_fracture_strength', '真断裂强度(MPa)', 'number'],
      ['uniform_elongation', '均匀伸长率(%)', 'number'],
      ['strain_hardening_exponent', '应变硬化指数n', 'number'],
      ['strength_coefficient', '强度系数K', 'number'],
      ['lankford_coefficient', 'Lankford系数r', 'number'],
      ['other_mechanical', '其他力学性能', 'text'],
    ],
  },
  {
    category: '断裂韧性',
    fields: [
      ['KIC', '断裂韧性KIC(MPa·m^1/2)', 'number'],
      ['HEI', '氢脆指数', 'number'],
    ],
  },
  {
    category: '腐蚀与疲劳',
    fields: [
      ['corrosion_rate', '腐蚀速率(mm/a)', 'number'],
      ['pitting_potential', '点蚀电位(V)', 'number'],
      ['SCC_threshold', 'SCC门槛应力(MPa)', 'number'],
      ['fatigue_strength', '疲劳强度(MPa)', 'number'],
      ['fatigue_limit', '疲劳极限(MPa)', 'number'],
      ['S_N_curve', 'S-N曲线', 'json'],
      ['creep_rate', '最小蠕变速率(h⁻¹)', 'number'],
      ['creep_rupture_time', '蠕变断裂寿命(h)', 'number'],
      ['electrochemical_potential', '电化学电位(V)', 'number'],
      ['corrosion_current', '腐蚀电流密度(A/cm²)', 'number'],
      ['polarization_resistance', '极化电阻(Ω·cm²)', 'number'],
      ['critical_pitting_temp', '临界点蚀温度(℃)', 'number'],
      ['intergranular_corrosion', '晶间腐蚀', 'text'],
      ['crevice_corrosion', '缝隙腐蚀', 'text'],
      ['galvanic_corrosion', '电偶腐蚀', 'text'],
      ['erosion_corrosion', '冲刷腐蚀', 'text'],
      ['other_corrosion_fatigue', '其他腐蚀/疲劳性能', 'text'],
    ],
  },
  {
    category: '物理性能',
    fields: [
      ['friction_coefficient', '摩擦系数', 'number'],
      ['wear_rate', '磨损率', 'number'],
      ['density', '密度(g/cm³)', 'number'],
      ['density_reduction', '密度降低量(%)', 'number'],
      ['theoretical_density', '理论密度(g/cm³)', 'number'],
      ['density_method', '密度测量方法', 'text'],
      ['thermal_conductivity', '热导率(W/(m·K))', 'number'],
      ['thermal_expansion', '热膨胀系数(10⁻⁶/K)', 'number'],
      ['electrical_resistivity', '电阻率(μΩ·cm)', 'number'],
      ['surface_roughness', '表面粗糙度Ra(μm)', 'number'],
      ['specific_heat', '比热容(J/(kg·K))', 'number'],
      ['magnetic_property', '磁性能', 'text'],
      ['wear_resistance', '耐磨性', 'text'],
      ['thermal_diffusivity', '热扩散系数(mm²/s)', 'number'],
      ['emissivity', '发射率', 'number'],
      ['oxidation_resistance', '抗氧化性', 'text'],
      ['adhesion_strength', '结合强度(MPa)', 'number'],
      ['other_physical', '其他物理性能', 'text'],
    ],
  },
  {
    category: '氢扩散',
    fields: [
      ['Deff', '有效氢扩散系数(m²/s)', 'number'],
      ['hydrogen_concentration', '氢浓度(wppm)', 'number'],
      ['hydrogen_embrittlement_resistance', '抗氢脆性能', 'text'],
      ['hydrogen_trap_energy', '氢陷阱激活能(kJ/mol)', 'number'],
    ],
  },
  {
    category: '其他',
    fields: [
      ['other_properties', '其他性能', 'text'],
      ['test_method_standard', '试验方法标准', 'text'],
    ],
  },
  {
    category: '时效行为',
    fields: [
      ['aging_behavior', '时效行为', 'text'],
      ['aging_response', '时效响应', 'text'],
      ['age_hardening_curve', '时效硬化曲线', 'text'],
      ['peak_aging_temp', '峰值时效温度(℃)', 'number'],
      ['peak_aging_time', '峰值时效时间(h)', 'number'],
      ['over_aging_behavior', '过时效行为', 'text'],
    ],
  },
  {
    category: '沉淀相',
    fields: [
      ['precipitation_type', '析出相类型', 'text'],
      ['precipitation_size', '析出相尺寸(nm)', 'number'],
      ['precipitation_fraction', '析出相含量(%)', 'number'],
      ['precipitation_morphology', '析出相形貌', 'text'],
      ['precipitation_coherency', '析出相共格关系', 'text'],
      ['precipitation_distribution', '析出相分布', 'text'],
    ],
  },
  {
    category: '轻量化',
    fields: [
      ['weight_reduction', '减重率(%)', 'number'],
      ['density_comparison', '密度对比', 'text'],
      ['specific_strength', '比强度', 'number'],
      ['specific_modulus', '比模量', 'number'],
      ['lightweight_efficiency', '轻量化效率', 'number'],
    ],
  },
];

function main() {
  // 构建规范结构
  const fields: Array<{ name: string; label: string; type: FieldType; category: string }> = [];
  const categories: Record<string, string[]> = {};
  for (const cat of CATEGORIES) {
    categories[cat.category] = cat.fields.map((f) => f[0]);
    for (const [name, label, type] of cat.fields) {
      fields.push({ name, label, type, category: cat.category });
    }
  }

  // 自检
  const names = new Set<string>();
  for (const f of fields) {
    if (names.has(f.name)) throw new Error(`字段 key 重复: ${f.name}`);
    if (!f.label.trim()) throw new Error(`字段缺少中文名: ${f.name}`);
    names.add(f.name);
  }
  console.log(`字段总数: ${fields.length}  类别数: ${Object.keys(categories).length}`);
  console.log(`类别顺序: ${Object.keys(categories).join(' → ')}`);

  const db = new Database(DB_PATH);
  try {
    const row = db.prepare('SELECT id, name FROM field_configs WHERE name = ?').get(CONFIG_NAME) as
      | { id: string; name: string }
      | undefined;
    if (!row) throw new Error(`未找到字段配置: ${CONFIG_NAME}`);

    const fieldsJson = JSON.stringify(fields);
    const categoriesJson = JSON.stringify(categories);
    const info = db
      .prepare(
        `UPDATE field_configs
            SET fields = ?, fields_json = ?, categories = ?, categories_json = ?, updated_at = ?
          WHERE id = ?`
      )
      .run(fieldsJson, fieldsJson, categoriesJson, categoriesJson, new Date().toISOString(), row.id);

    console.log(`已更新配置 ${row.name}（${row.id}），影响行数 ${info.changes}`);

    // 回读校验
    const after = db
      .prepare('SELECT fields, categories FROM field_configs WHERE id = ?')
      .get(row.id) as { fields: string; categories: string };
    const aFields = JSON.parse(after.fields) as any[];
    const aCats = JSON.parse(after.categories) as Record<string, string[]>;
    const isObj = aFields.length > 0 && typeof aFields[0] === 'object';
    const catCount = Object.keys(aCats).length;
    const firstVal = aCats[Object.keys(aCats)[0]];
    console.log(
      `回读: fields=${aFields.length} 条, 首项为对象=${isObj}, categories=${catCount} 类, 首类名为数组=${Array.isArray(
        firstVal
      )}`
    );
    console.log(`回读首字段: ${JSON.stringify(aFields[0])}`);
  } finally {
    db.close();
  }
}

main();