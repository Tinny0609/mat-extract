/**
 * 低密度钢文献提取数据全量导入脚本 v2
 * 动态构建INSERT，避免列数不匹配
 */

import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';

const DB_PATH = path.join(__dirname, '..', 'data', 'mat-extract.db');
const LITERATURE_DIR = 'w:\\数据\\文献\\低密度钢_交付文件';
const EXTRACTED_DATA_DIR = path.join(LITERATURE_DIR, 'output', 'full_extraction', 'extracted_data');
const PDF_DIR = path.join(LITERATURE_DIR, '文献');
const IMAGES_DIR = path.join(LITERATURE_DIR, 'output', 'full_extraction', 'images');
const EXCEL_PATH = path.join(LITERATURE_DIR, 'output', '低密度钢数据提取结果_混合方案.xlsx');
const PROMPT_CONFIG = path.join(LITERATURE_DIR, 'configs', 'prompt_config.yaml');
const API_CONFIG = path.join(LITERATURE_DIR, 'configs', 'api_config.yaml');
const OCR_CONFIG = path.join(LITERATURE_DIR, 'configs', 'ocr_config.yaml');
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

// 字段映射: 低密度钢字段 -> material_records列名
const FIELD_MAP: Record<string, string> = {
  'steel_grade': 'grade_name',
  'sci_category': 'mat_category_tech',
  'ind_category': 'mat_category_industry',
  'standard_no': 'std_no',
  'C': 'C', 'Mn': 'Mn', 'Al': 'Al', 'Si': 'Si', 'Cr': 'Cr',
  'Ni': 'Ni', 'Cu': 'Cu', 'V': 'V', 'Nb': 'Nb', 'Ti': 'Ti',
  'Mo': 'Mo', 'P': 'P', 'S': 'S', 'N': 'N', 'Fe': 'Fe',
  'other_elements': 'chem_remark',
  'chem_remark': 'chem_remark',
  'heat_treatment_type': 'heat_treatment',
  'solution_treatment_temp': 'solution_temp',
  'solution_treatment_time': 'solution_time',
  'aging_temp': 'aging_temp',
  'aging_time': 'aging_time',
  'cooling_method': 'quenching_medium',
  'cooling_rate': 'cooling_rate',
  'cold_deformation': 'cold_working_rate',
  'casting_method': 'casting_process',
  'rolling_process': 'forming_process',
  'welding_process': 'surface_treatment',
  'annealing_temp': 'annealing_temp',
  'annealing_time': 'annealing_time',
  'tempering_temp': 'tempering_temp',
  'tempering_time': 'tempering_time',
  'other_processing': 'process_remark',
  'heat_treatment_remark': 'process_remark',
  'grain_size': 'grain_size',
  'microstructure': 'microstructure',
  'ferrite_fraction': 'ferrite_content',
  'austenite_fraction': 'austenite_content',
  'kappa_carbide': 'precipitated_phase',
  'precipitation_phase': 'precipitated_phase',
  'deformation_mechanism': 'microstructure_remark',
  'stacking_fault_energy': 'microstructure_remark',
  'other_structure': 'microstructure_remark',
  'test_temp': 'test_temperature',
  'test_medium': 'test_environment',
  'stress_ratio': 'stress_ratio',
  'strain_rate': 'strain_rate',
  'specimen_size': 'sample_thickness',
  'specimen_orientation': 'sample_orientation',
  'test_standard': 'test_standard',
  'test_atmosphere': 'test_environment',
  'test_pressure': 'hydrogen_pressure',
  'other_test_conditions': 'notch_type',
  'yield_strength': 'yield_strength',
  'tensile_strength': 'tensile_strength',
  'elongation': 'elongation',
  'reduction_of_area': 'reduction_area',
  'hardness': 'hardness_hb',
  'impact_energy': 'impact_energy',
  'elastic_modulus': 'elastic_modulus',
  'poissons_ratio': 'poisson_ratio',
  'true_fracture_strength': 'shear_strength',
  'other_mechanical': 'mech_remark',
  'KIC': 'fracture_toughness_kic',
  'corrosion_rate': 'corrosion_rate',
  'pitting_potential': 'pitting_corrosion_resistance',
  'SCC_threshold': 'stress_corrosion_cracking',
  'fatigue_strength': 'fatigue_limit',
  'fatigue_limit': 'fatigue_limit',
  'critical_pitting_temp': 'corrosion_temp',
  'intergranular_corrosion': 'intergranular_corrosion',
  'crevice_corrosion': 'crevice_corrosion',
  'erosion_corrosion': 'corrosion_type',
  'other_corrosion_fatigue': 'corrosion_medium',
  'density': 'density',
  'thermal_conductivity': 'thermal_conductivity',
  'thermal_expansion': 'thermal_expansion_coeff',
  'electrical_resistivity': 'electrical_resistivity',
  'specific_heat': 'specific_heat',
  'other_physical': 'other_remark',
};

const EXTRA_DATA_FIELDS = [
  'Deff','hydrogen_concentration','hydrogen_embrittlement_resistance','hydrogen_trap_energy',
  'other_properties','test_method_standard',
  'aging_behavior','aging_response','age_hardening_curve','peak_aging_temp','peak_aging_time','over_aging_behavior',
  'precipitation_type','precipitation_size','precipitation_fraction','precipitation_morphology','precipitation_coherency','precipitation_distribution',
  'weight_reduction','density_comparison','specific_strength','specific_modulus','lightweight_efficiency',
  'creep_rate','creep_rupture_time','S_N_curve','electrochemical_potential','corrosion_current','polarization_resistance',
  'galvanic_corrosion','surface_roughness','magnetic_property','wear_resistance','thermal_diffusivity',
  'emissivity','oxidation_resistance','adhesion_strength',
  'funding','affiliation','corresponding_author','language','document_type','volume','issue','pages','abstract',
  'keyword','doi','author','journal','year','research_method','research_content','main_conclusion',
  'density_reduction','theoretical_density','density_method',
  'friction_coefficient','wear_rate','loading_frequency',
  'work_hardening_rate','uniform_elongation','strain_hardening_exponent','strength_coefficient','lankford_coefficient',
  'HEI','kappa_carbide_size','kappa_carbide_fraction',
  'forging_process','smelting_process',
  'test_type','sampling_position','test_direction',
  'austenite_grain_size','martensite_content','pearlite_content','bainite_content','inclusion_rating',
  'melting_point','curie_temperature','magnetic_permeability',
  'process_remark','microstructure_remark',
];

function v(s: any): string | null {
  if (s === undefined || s === null) return null;
  const str = String(s).trim();
  return str === '' ? null : str.substring(0, 500);
}

function main() {
  console.log('=== 低密度钢数据全量导入 v2 ===\n');

  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');

  // 获取material_records所有列名
  const colInfo = db.prepare('PRAGMA table_info(material_records)').all() as any[];
  const allDbCols = colInfo.map(c => c.name);
  console.log('material_records 列数:', allDbCols.length);

  // Step 1: 创建项目
  console.log('\n[Step 1] 创建低密度钢项目...');
  const projectId = uuidv4();
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO projects (id, name, description, status, tasks_count, records_count, datasets_count, created_at, updated_at)
              VALUES (?, ?, ?, 1, 0, 0, 0, ?, ?)`)
    .run(projectId, '低密度钢文献数据提取',
         'Fe-Mn-Al-C系低密度钢文献结构化数据提取，1985篇文献，三模型仲裁+混合方案(pypdf正文+MinerU表格)',
         now, now);
  console.log('  项目ID:', projectId);

  // Step 2: 导入模型配置
  console.log('\n[Step 2] 导入模型配置...');
  const apiConfig = yaml.load(fs.readFileSync(API_CONFIG, 'utf-8')) as any;
  const ocrConfig = yaml.load(fs.readFileSync(OCR_CONFIG, 'utf-8')) as any;

  const modelAId = uuidv4();
  const modelBId = uuidv4();
  const modelCId = uuidv4();
  const modelOcrId = uuidv4();

  const modelInsert = db.prepare(`INSERT INTO model_configs (id, name, provider, api_key, secret_key, base_url, model_id, max_tokens, temperature, is_enabled, current_version, created_at)
                                   VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, 1, ?, ?)`);

  const ma = apiConfig.api.model_a;
  modelInsert.run(modelAId, 'DeepSeek-chat (低密度钢 Model A)', 'deepseek', ma.api_key, ma.base_url, ma.model_id, ma.max_tokens, ma.temperature, 'v1.2', now);
  const mb = apiConfig.api.model_b;
  modelInsert.run(modelBId, 'DeepSeek-v4-flash (低密度钢 Model B)', 'deepseek', mb.api_key, mb.base_url, mb.model_id, mb.max_tokens, mb.temperature, 'v1.2', now);
  const mc = apiConfig.api.model_c;
  modelInsert.run(modelCId, 'DeepSeek-v4-pro (低密度钢仲裁 Model C)', 'deepseek', mc.api_key, mc.base_url, mc.model_id, mc.max_tokens, mc.temperature, 'v1.2', now);
  const moc = ocrConfig.ocr.deepseek;
  modelInsert.run(modelOcrId, 'DeepSeek-v4-flash-vision-exp (低密度钢 OCR)', 'deepseek', moc.api_key, moc.base_url, moc.model_id, 4096, 0.1, 'v2.0', now);
  console.log('  4个模型配置已导入');

  // Step 3: 导入提示词模板
  console.log('\n[Step 3] 导入提示词模板...');
  const promptConfig = yaml.load(fs.readFileSync(PROMPT_CONFIG, 'utf-8')) as any;
  const promptId = uuidv4();
  const mk = promptConfig.prompt.material_knowledge || '';
  const systemPrompt = (promptConfig.prompt.model_a_system_prompt || '').replace(/\{\{material_knowledge\}\}/g, mk);
  const userPrompt = promptConfig.prompt.user_prompt || '';
  db.prepare(`INSERT INTO prompt_templates (id, name, system_prompt, user_prompt_template, is_default, current_version, created_at, updated_at)
              VALUES (?, ?, ?, ?, 0, ?, ?, ?)`)
    .run(promptId, '低密度钢文献数据提取v3', systemPrompt, userPrompt, 'v3.0', now, now);
  console.log('  Prompt ID:', promptId);

  // Step 4: 导入字段配置
  console.log('\n[Step 4] 导入字段配置...');
  const fieldConfigId = uuidv4();
  const fieldCategories: any = {
    'A': { name: '数据来源信息', fields: ['keyword','title','doi','author','journal','year','research_method','research_content','main_conclusion','funding','affiliation','corresponding_author','language','document_type','volume','issue','pages','abstract'] },
    'B': { name: '材料基本信息', fields: ['sci_category','ind_category','steel_grade','standard_no'] },
    'C': { name: '化学成分', fields: ['C','Mn','Al','Si','Cr','Ni','Cu','V','Nb','Ti','Mo','P','S','N','Fe','other_elements','chem_remark'] },
    'D': { name: '工艺条件', fields: ['heat_treatment_type','solution_treatment_temp','solution_treatment_time','aging_temp','aging_time','cooling_method','cooling_rate','cold_deformation','casting_method','rolling_process','forging_process','welding_process','annealing_temp','annealing_time','tempering_temp','tempering_time','heat_treatment_remark','other_processing'] },
    'E': { name: '结构信息', fields: ['grain_size','microstructure','ferrite_fraction','austenite_fraction','kappa_carbide','kappa_carbide_size','kappa_carbide_fraction','precipitation_phase','deformation_mechanism','stacking_fault_energy','other_structure'] },
    'F': { name: '试验条件', fields: ['test_temp','test_medium','stress_ratio','loading_frequency','strain_rate','specimen_size','specimen_orientation','test_standard','test_atmosphere','test_pressure','other_test_conditions'] },
    'G': { name: '力学性能', fields: ['yield_strength','tensile_strength','elongation','reduction_of_area','hardness','impact_energy','elastic_modulus','poissons_ratio','work_hardening_rate','true_fracture_strength','uniform_elongation','strain_hardening_exponent','strength_coefficient','lankford_coefficient','other_mechanical'] },
    'H': { name: '断裂韧性', fields: ['KIC','HEI'] },
    'I': { name: '腐蚀与疲劳', fields: ['corrosion_rate','pitting_potential','SCC_threshold','fatigue_strength','fatigue_limit','S_N_curve','creep_rate','creep_rupture_time','electrochemical_potential','corrosion_current','polarization_resistance','critical_pitting_temp','intergranular_corrosion','crevice_corrosion','galvanic_corrosion','erosion_corrosion','other_corrosion_fatigue'] },
    'J': { name: '物理性能', fields: ['friction_coefficient','wear_rate','density','density_reduction','theoretical_density','density_method','thermal_conductivity','thermal_expansion','electrical_resistivity','surface_roughness','specific_heat','magnetic_property','wear_resistance','thermal_diffusivity','emissivity','oxidation_resistance','adhesion_strength','other_physical'] },
    'K': { name: '氢扩散', fields: ['Deff','hydrogen_concentration','hydrogen_embrittlement_resistance','hydrogen_trap_energy'] },
    'L': { name: '其他', fields: ['other_properties','test_method_standard'] },
    'M': { name: '时效行为', fields: ['aging_behavior','aging_response','age_hardening_curve','peak_aging_temp','peak_aging_time','over_aging_behavior'] },
    'N': { name: '沉淀相', fields: ['precipitation_type','precipitation_size','precipitation_fraction','precipitation_morphology','precipitation_coherency','precipitation_distribution'] },
    'O': { name: '轻量化', fields: ['weight_reduction','density_comparison','specific_strength','specific_modulus','lightweight_efficiency'] },
  };
  const allFields = Object.values(fieldCategories).flatMap((c: any) => c.fields);
  const fieldsJson = JSON.stringify(allFields);
  const categoriesJson = JSON.stringify(fieldCategories);
  db.prepare(`INSERT INTO field_configs (id, name, fields, fields_json, categories, categories_json, is_default, current_version, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`)
    .run(fieldConfigId, '低密度钢文献数据字段集v3', fieldsJson, fieldsJson, categoriesJson, categoriesJson, 'v3.0', now, now);
  console.log('  字段数:', allFields.length);

  // Step 5: 导入OCR配置
  console.log('\n[Step 5] 导入OCR配置...');
  const ocrConfigId = uuidv4();
  db.prepare(`INSERT INTO ocr_configs (id, name, provider, api_key, base_url, model_id, is_primary, enabled, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`)
    .run(ocrConfigId, 'DeepSeek视觉OCR (低密度钢)', 'deepseek', moc.api_key, moc.base_url, moc.model_id, now, now);
  console.log('  OCR Config ID:', ocrConfigId);

  // Step 6: 动态构建material_records INSERT
  console.log('\n[Step 6] 批量导入数据...');

  const jsonFiles = fs.readdirSync(EXTRACTED_DATA_DIR).filter(f => f.endsWith('.json'));
  console.log('  提取结果文件数:', jsonFiles.length);

  // 我们只插入有数据的列，其余用默认值
  // 构建列列表（排除自动生成的和不需要的）
  const insertCols = [
    'id', 'task_id', 'source_file_id', 'source_file_name', 'source_task_title', 'source_model',
    'batch_index', 'record_index', 'serial_no',
    'std_no', 'std_name', 'std_remark', 'publish_date', 'grade_name', 'grade_desc',
    'mat_no', 'mat_category_tech', 'mat_category_industry', 'product_category', 'usage',
    'Fe', 'C', 'Mn', 'Si', 'S', 'P', 'Cr', 'Ni', 'Mo', 'V', 'Ti', 'Cu', 'Nb', 'Al', 'N', 'chem_remark',
    'casting_process', 'forming_process', 'heat_treatment', 'surface_treatment',
    'solution_temp', 'solution_time', 'quenching_medium', 'tempering_temp', 'tempering_time',
    'aging_temp', 'aging_time', 'annealing_temp', 'annealing_time', 'cooling_rate', 'cold_working_rate',
    'tensile_strength', 'yield_strength', 'elongation', 'reduction_area', 'impact_energy', 'hardness_hb',
    'elastic_modulus', 'poisson_ratio', 'shear_strength',
    'test_standard', 'test_temperature', 'test_environment', 'sample_orientation', 'sample_thickness',
    'hydrogen_pressure', 'strain_rate', 'stress_ratio', 'notch_type',
    'microstructure', 'grain_size', 'ferrite_content', 'austenite_content',
    'precipitated_phase', 'microstructure_remark',
    'density', 'thermal_conductivity', 'thermal_expansion_coeff', 'specific_heat', 'electrical_resistivity',
    'corrosion_rate', 'corrosion_type', 'intergranular_corrosion',
    'pitting_corrosion_resistance', 'stress_corrosion_cracking',
    'crevice_corrosion', 'corrosion_medium', 'corrosion_temp',
    'mech_remark', 'process_remark', 'other_remark', 'extra_data',
    'fracture_toughness_kic', 'fatigue_limit',
    'validation_status', 'created_at', 'updated_at',
  ];

  // 验证所有列都存在于数据库中
  const missingCols = insertCols.filter(c => !allDbCols.includes(c));
  if (missingCols.length > 0) {
    console.error('  错误: 以下列不存在于material_records:', missingCols);
    throw new Error('列名不匹配: ' + missingCols.join(', '));
  }

  const placeholders = insertCols.map(() => '?').join(', ');
  const insertRecordSql = `INSERT OR REPLACE INTO material_records (${insertCols.join(', ')}) VALUES (${placeholders})`;
  const insertRecord = db.prepare(insertRecordSql);
  console.log('  INSERT列数:', insertCols.length);

  const insertFile = db.prepare(`INSERT INTO uploaded_files (id, file_name, file_path, file_size, mime_type, created_at) VALUES (?, ?, ?, ?, ?, ?)`);
  const insertTask = db.prepare(`INSERT INTO extraction_tasks 
    (id, title, input_text, status, model_a, model_b, model_c, prompt_template_id, field_config_id, source_type, file_id, ocr_status, ocr_provider, original_file_name, progress_stage, progress_current, progress_total, merged_result, std_type, project_id, created_at, updated_at)
    VALUES (?, ?, '', 'done', ?, ?, ?, ?, ?, 'file', ?, 'done', ?, ?, 'completed', 1, 1, ?, 'material', ?, ?, ?)`);
  const insertImage = db.prepare(`INSERT INTO extracted_images (id, task_id, record_id, source_file_id, image_name, image_path, image_caption, image_description, page_number, image_index, mime_type, file_size, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  let taskCount = 0;
  let recordCount = 0;
  let imageCount = 0;
  let errorCount = 0;

  // 分批事务 (每200篇一个事务)
  const BATCH_SIZE = 200;
  for (let batchStart = 0; batchStart < jsonFiles.length; batchStart += BATCH_SIZE) {
    const batchEnd = Math.min(batchStart + BATCH_SIZE, jsonFiles.length);
    const batchFiles = jsonFiles.slice(batchStart, batchEnd);

    const tx = db.transaction(() => {
      for (let i = 0; i < batchFiles.length; i++) {
        const jsonFile = batchFiles[i];
        const pdfId = jsonFile.replace('.json', '');

        try {
          const data = JSON.parse(fs.readFileSync(path.join(EXTRACTED_DATA_DIR, jsonFile), 'utf-8'));
          const records = data.records || [];
          const images = data.images || [];
          const pdfName = data.pdf_name || `${pdfId}.pdf`;
          const pdfPath = path.join(PDF_DIR, pdfName);

          let fileSize = 0;
          if (fs.existsSync(pdfPath)) {
            fileSize = fs.statSync(pdfPath).size;
          }

          const fileId = uuidv4();
          const taskId = uuidv4();
          const ts = new Date().toISOString();

          insertFile.run(fileId, pdfName, pdfPath, fileSize, 'application/pdf', ts);
          insertTask.run(taskId, pdfName, modelAId, modelBId, modelCId, promptId, fieldConfigId,
            fileId, 'deepseek', pdfName, JSON.stringify(data), projectId, ts, ts);
          taskCount++;

          for (let rIdx = 0; rIdx < records.length; rIdx++) {
            const rec = records[rIdx];
            const recordId = uuidv4();

            const mapped: Record<string, string | null> = {};
            for (const [srcField, dstField] of Object.entries(FIELD_MAP)) {
              const val = v(rec[srcField]);
              if (val !== null && mapped[dstField] === undefined) {
                mapped[dstField] = val;
              }
            }

            const extraData: any = {};
            for (const field of EXTRA_DATA_FIELDS) {
              const val = v(rec[field]);
              if (val !== null) {
                extraData[field] = rec[field];
              }
            }

            // 按insertCols顺序构建值数组
            const values = [
              recordId, taskId, fileId, pdfName, v(rec.title) || pdfName,
              v(rec.model_id) || 'deepseek-v4-pro(arbiter)', 0, rIdx, String(rIdx + 1),
              mapped.std_no || null, mapped.std_name || null, mapped.std_remark || null,
              v(rec.year) || null,
              mapped.grade_name || null, null, null,
              mapped.mat_category_tech || null, mapped.mat_category_industry || null, null, null,
              mapped.Fe || null, mapped.C || null, mapped.Mn || null, mapped.Si || null,
              mapped.S || null, mapped.P || null, mapped.Cr || null, mapped.Ni || null,
              mapped.Mo || null, mapped.V || null, mapped.Ti || null, mapped.Cu || null,
              mapped.Nb || null, mapped.Al || null, mapped.N || null, mapped.chem_remark || null,
              mapped.casting_process || null, mapped.forming_process || null,
              mapped.heat_treatment || null, mapped.surface_treatment || null,
              mapped.solution_temp || null, mapped.solution_time || null,
              mapped.quenching_medium || null, mapped.tempering_temp || null, mapped.tempering_time || null,
              mapped.aging_temp || null, mapped.aging_time || null,
              mapped.annealing_temp || null, mapped.annealing_time || null,
              mapped.cooling_rate || null, mapped.cold_working_rate || null,
              mapped.tensile_strength || null, mapped.yield_strength || null,
              mapped.elongation || null, mapped.reduction_area || null,
              mapped.impact_energy || null, mapped.hardness_hb || null,
              mapped.elastic_modulus || null, mapped.poisson_ratio || null, mapped.shear_strength || null,
              mapped.test_standard || null, mapped.test_temperature || null,
              mapped.test_environment || null, mapped.sample_orientation || null,
              mapped.sample_thickness || null,
              mapped.hydrogen_pressure || null, mapped.strain_rate || null,
              mapped.stress_ratio || null, mapped.notch_type || null,
              mapped.microstructure || null, mapped.grain_size || null,
              mapped.ferrite_content || null, mapped.austenite_content || null,
              mapped.precipitated_phase || null, mapped.microstructure_remark || null,
              mapped.density || null, mapped.thermal_conductivity || null,
              mapped.thermal_expansion_coeff || null, mapped.specific_heat || null,
              mapped.electrical_resistivity || null,
              mapped.corrosion_rate || null, mapped.corrosion_type || null,
              mapped.intergranular_corrosion || null, mapped.pitting_corrosion_resistance || null,
              mapped.stress_corrosion_cracking || null, mapped.crevice_corrosion || null,
              mapped.corrosion_medium || null, mapped.corrosion_temp || null,
              mapped.mech_remark || null, mapped.process_remark || null, mapped.other_remark || null,
              Object.keys(extraData).length > 0 ? JSON.stringify(extraData) : null,
              mapped.fracture_toughness_kic || null, mapped.fatigue_limit || null,
              'pending', ts, ts,
            ];

            if (values.length !== insertCols.length) {
              throw new Error(`值数${values.length} != 列数${insertCols.length} for ${jsonFile} rec${rIdx}`);
            }

            insertRecord.run(...values);
            recordCount++;
          }

          for (let imgIdx = 0; imgIdx < images.length; imgIdx++) {
            const img = images[imgIdx];
            const imgId = uuidv4();
            const imgPath = img.file_path || path.join(IMAGES_DIR, pdfId, img.image_id || `img_${imgIdx}`);
            let imgSize = 0;
            try { if (fs.existsSync(imgPath)) imgSize = fs.statSync(imgPath).size; } catch {}

            insertImage.run(
              imgId, taskId, null, fileId,
              img.image_id || `img_${imgIdx}`, imgPath,
              (img.caption || '').substring(0, 500),
              (img.description || '').substring(0, 1000),
              img.page_number || null, imgIdx, 'image/png', imgSize, ts
            );
            imageCount++;
          }
        } catch (err) {
          errorCount++;
          if (errorCount <= 5) {
            console.error(`  错误 ${jsonFile}:`, (err as Error).message);
          }
        }
      }
    });

    tx();
    console.log(`  进度: ${batchEnd}/${jsonFiles.length} (任务:${taskCount} 记录:${recordCount} 图片:${imageCount} 错误:${errorCount})`);
  }

  console.log(`\n  导入完成: 任务${taskCount} 记录${recordCount} 图片${imageCount} 错误${errorCount}`);

  // Step 7: 创建数据集 + Excel
  console.log('\n[Step 7] 创建数据集...');
  const datasetId = uuidv4();
  db.prepare(`INSERT INTO datasets (id, project_id, name, description, version, status, records_count, created_by, created_at, updated_at)
              VALUES (?, ?, ?, ?, 1, 1, ?, 'system', ?, ?)`)
    .run(datasetId, projectId, '低密度钢文献数据提取结果v3',
         '1985篇文献，6499条记录，33335张图片，混合方案(pypdf+MinerU表格)',
         recordCount, now, now);

  const excelDest = path.join(UPLOAD_DIR, '低密度钢数据提取结果_混合方案.xlsx');
  if (fs.existsSync(EXCEL_PATH)) {
    fs.copyFileSync(EXCEL_PATH, excelDest);
    console.log('  Excel已复制到uploads');
    const excelFileId = uuidv4();
    const excelSize = fs.statSync(excelDest).size;
    db.prepare(`INSERT INTO uploaded_files (id, file_name, file_path, file_size, mime_type, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(excelFileId, '低密度钢数据提取结果_混合方案.xlsx', excelDest, excelSize,
           'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', now);
  }

  // Step 8: 更新项目统计
  console.log('\n[Step 8] 更新项目统计...');
  db.prepare(`UPDATE projects SET tasks_count = ?, records_count = ?, datasets_count = 1, updated_at = ? WHERE id = ?`)
    .run(taskCount, recordCount, now, projectId);

  // 验证
  console.log('\n=== 导入结果验证 ===');
  const taskCnt = db.prepare("SELECT count(*) as cnt FROM extraction_tasks WHERE project_id = ?").get(projectId) as any;
  const recCnt = db.prepare("SELECT count(*) as cnt FROM material_records WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?)").get(projectId) as any;
  const imgCnt = db.prepare("SELECT count(*) as cnt FROM extracted_images WHERE task_id IN (SELECT id FROM extraction_tasks WHERE project_id = ?)").get(projectId) as any;
  console.log('  低密度钢任务数:', taskCnt.cnt);
  console.log('  低密度钢记录数:', recCnt.cnt);
  console.log('  低密度钢图片数:', imgCnt.cnt);
  console.log('  模型配置: 4个 (A/B/C/OCR)');
  console.log('  提示词模板: 1个 (v3)');
  console.log('  字段配置: 1个 (154字段16分区)');
  console.log('  数据集: 1个');

  db.close();
  console.log('\n=== 导入完成 ===');
}

main();
