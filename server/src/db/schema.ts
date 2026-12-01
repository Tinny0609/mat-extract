// server/src/db/schema.ts
// MatExtract 增强版数据库 Schema v3.0
// 百万级数据优化版本

import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';
import { relations } from 'drizzle-orm';

// ================================================================
// 工具函数
// ================================================================

function generateId(): string {
  return crypto.randomUUID();
}

function now(): string {
  return new Date().toISOString();
}

// ================================================================
// 项目与数据集
// ================================================================

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  name: text('name').notNull(),
  description: text('description'),
  ownerId: text('owner_id'),
  status: integer('status').notNull().default(1),
  // 预计算统计（避免COUNT查询）
  tasksCount: integer('tasks_count').default(0),
  recordsCount: integer('records_count').default(0),
  datasetsCount: integer('datasets_count').default(0),
  createdAt: text('created_at').notNull().$defaultFn(now),
  updatedAt: text('updated_at').notNull().$defaultFn(now),
});

export const datasets = sqliteTable('datasets', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  version: integer('version').notNull().default(1),
  status: integer('status').notNull().default(1),
  // 预计算统计
  recordsCount: integer('records_count').default(0),
  createdBy: text('created_by'),
  createdAt: text('created_at').notNull().$defaultFn(now),
  updatedAt: text('updated_at').notNull().$defaultFn(now),
});

export const datasetRecords = sqliteTable('dataset_records', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  datasetId: text('dataset_id').notNull(),
  recordId: text('record_id').notNull(),
  source: text('source').default('manual'),
  addedBy: text('added_by'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const datasetVersions = sqliteTable('dataset_versions', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  datasetId: text('dataset_id').notNull(),
  version: integer('version').notNull(),
  snapshotJson: text('snapshot_json').notNull(),
  recordCount: integer('record_count').default(0),
  changelog: text('changelog'),
  createdBy: text('created_by'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// ================================================================
// 材料记录表（核心）
// ================================================================

export const materialRecords = sqliteTable('material_records', {
  // 溯源字段
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  taskId: text('task_id').notNull(),
  sourceFileId: text('source_file_id'),
  sourceFileName: text('source_file_name'),  // 新增：源文件名
  sourceTaskTitle: text('source_task_title'), // 新增：任务标题
  sourceModel: text('source_model'),
  batchIndex: integer('batch_index').default(0),
  recordIndex: integer('record_index').default(0),

  // 基础信息 (19个字段)
  serialNo: text('serial_no'),
  systemCode: text('system_code'),
  systemName: text('system_name'),
  systemCountry: text('system_country'),
  stdNo: text('std_no'),
  stdName: text('std_name'),
  stdRemark: text('std_remark'),
  publishDate: text('publish_date'),
  gradeName: text('grade_name'),
  matNoType: text('mat_no_type'),
  matNo: text('mat_no'),
  baseElement: text('base_element'),
  gradeDesc: text('grade_desc'),
  matCategoryTech: text('mat_category_tech'),
  matCategoryIndustry: text('mat_category_industry'),
  productCategory: text('product_category'),
  shape: text('shape'),
  usage: text('usage'),
  deliveryCondition: text('delivery_condition'),

  // 化学成分 (40个字段)
  Fe: text('Fe'), C: text('C'), Mn: text('Mn'), Si: text('Si'), S: text('S'), P: text('P'),
  Cr: text('Cr'), Ni: text('Ni'), Mo: text('Mo'), W: text('W'), V: text('V'), Ti: text('Ti'),
  B: text('B'), Cu: text('Cu'), Nb: text('Nb'), Ca: text('Ca'), Pb: text('Pb'), Al: text('Al'),
  Co: text('Co'), Re: text('Re'), N: text('N'), Als: text('Als'), Alr: text('Alr'),
  Zn: text('Zn'), Zr: text('Zr'), La: text('La'), Ce: text('Ce'), Y: text('Y'),
  Sc: text('Sc'), REM: text('REM'), O: text('O'), H: text('H'), Sb: text('Sb'),
  Sn: text('Sn'), As: text('As'), Bi: text('Bi'), Mg: text('Mg'), Ta: text('Ta'),
  Hf: text('Hf'), Te: text('Te'),

  // 碳当量 (4个字段)
  ceqFormula: text('ceq_formula'), ceqValue: text('ceq_value'),
  pcmFormula: text('pcm_formula'), pcmValue: text('pcm_value'),

  // 工艺信息 (20个字段)
  smeltingProcess: text('smelting_process'), castingProcess: text('casting_process'),
  formingProcess: text('forming_process'), heatTreatment: text('heat_treatment'),
  surfaceTreatment: text('surface_treatment'),
  solutionTemp: text('solution_temp'), solutionTime: text('solution_time'),
  quenchingTemp: text('quenching_temp'), quenchingMedium: text('quenching_medium'),
  temperingTemp: text('tempering_temp'), temperingTime: text('tempering_time'),
  agingTemp: text('aging_temp'), agingTime: text('aging_time'),
  annealingTemp: text('annealing_temp'), annealingTime: text('annealing_time'),
  normalizingTemp: text('normalizing_temp'), normalizingTime: text('normalizing_time'),
  coolingRate: text('cooling_rate'), warmWorkingTemp: text('warm_working_temp'),
  coldWorkingRate: text('cold_working_rate'),

  // 力学性能 (25个字段)
  tensileStrength: text('tensile_strength'), yieldStrength: text('yield_strength'),
  elongation: text('elongation'), reductionArea: text('reduction_area'),
  impactEnergy: text('impact_energy'), hardnessHb: text('hardness_hb'),
  hardnessHrc: text('hardness_hrc'), hardnessHv: text('hardness_hv'),
  bendDiameter: text('bend_diameter'), bendAngle: text('bend_angle'),
  impactTemp: text('impact_temp'),
  fractureToughnessKic: text('fracture_toughness_kic'),
  fractureToughnessJic: text('fracture_toughness_jic'),
  ctod: text('ctod'), fatigueLimit: text('fatigue_limit'),
  fatigueRatio: text('fatigue_ratio'), creepStrength: text('creep_strength'),
  creepRuptureStrength: text('creep_rupture_strength'),
  creepRate: text('creep_rate'), fatigueCrackGrowthRate: text('fatigue_crack_growth_rate'),
  shearStrength: text('shear_strength'), compressiveStrength: text('compressive_strength'),
  poissonRatio: text('poisson_ratio'), elasticModulus: text('elastic_modulus'),
  shearModulus: text('shear_modulus'),

  // 试验条件 (15个字段)
  testType: text('test_type'), testStandard: text('test_standard'),
  testTemperature: text('test_temperature'), testEnvironment: text('test_environment'),
  samplingPosition: text('sampling_position'), sampleOrientation: text('sample_orientation'),
  sampleThickness: text('sample_thickness'), hydrogenPressure: text('hydrogen_pressure'),
  hydrogenConcentration: text('hydrogen_concentration'),
  chargingMethod: text('charging_method'), chargingTime: text('charging_time'),
  strainRate: text('strain_rate'), stressRatio: text('stress_ratio'),
  testDirection: text('test_direction'), notchType: text('notch_type'),

  // 微观组织 (10个字段)
  microstructure: text('microstructure'), grainSize: text('grain_size'),
  austeniteGrainSize: text('austenite_grain_size'),
  ferriteContent: text('ferrite_content'), austeniteContent: text('austenite_content'),
  martensiteContent: text('martensite_content'), pearliteContent: text('pearlite_content'),
  bainiteContent: text('bainite_content'), precipitatedPhase: text('precipitated_phase'),
  inclusionRating: text('inclusion_rating'),

  // 物理性能 (8个字段)
  density: text('density'), thermalConductivity: text('thermal_conductivity'),
  thermalExpansionCoeff: text('thermal_expansion_coeff'),
  specificHeat: text('specific_heat'), electricalResistivity: text('electrical_resistivity'),
  meltingPoint: text('melting_point'), curieTemperature: text('curie_temperature'),
  magneticPermeability: text('magnetic_permeability'),

  // 腐蚀性能 (8个字段)
  corrosionRate: text('corrosion_rate'), corrosionType: text('corrosion_type'),
  intergranularCorrosion: text('intergranular_corrosion'),
  pittingCorrosionResistance: text('pitting_corrosion_resistance'),
  stressCorrosionCracking: text('stress_corrosion_cracking'),
  creviceCorrosion: text('crevice_corrosion'),
  corrosionMedium: text('corrosion_medium'), corrosionTemp: text('corrosion_temp'),

  // 备注 (5个字段)
  chemRemark: text('chem_remark'), mechRemark: text('mech_remark'),
  processRemark: text('process_remark'), microstructureRemark: text('microstructure_remark'),
  otherRemark: text('other_remark'),

  // 扩展数据
  extraData: text('extra_data'),
  extraDataBlobId: text('extra_data_blob_id'),

  // 质量评估
  validationStatus: text('validation_status').default('pending'),
  confidenceScore: real('confidence_score'),
  validatedAt: text('validated_at'),
  validatedBy: text('validated_by'),
  
  // 预计算统计
  validationsCount: integer('validations_count').default(0),
  failedValidationsCount: integer('failed_validations_count').default(0),

  createdAt: text('created_at').notNull().$defaultFn(now),
  updatedAt: text('updated_at').notNull().$defaultFn(now),
});

// 大文本分离表
export const extractionBlobs = sqliteTable('extraction_blobs', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  recordId: text('record_id').notNull(),
  blobType: text('blob_type').notNull(),
  content: text('content').notNull(),
  contentHash: text('content_hash').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  compression: text('compression').default('none'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// ================================================================
// 配置表（版本化）
// ================================================================

export const promptTemplates = sqliteTable('prompt_templates', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  name: text('name').notNull(),
  systemPrompt: text('system_prompt').notNull(),
  userPromptTemplate: text('user_prompt_template').notNull(),
  isDefault: integer('is_default').notNull().default(0),
  currentVersion: text('current_version').default('1.0.0'),
  createdAt: text('created_at').notNull().$defaultFn(now),
  updatedAt: text('updated_at').notNull().$defaultFn(now),
});

export const promptTemplateVersions = sqliteTable('prompt_template_versions', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  templateId: text('template_id').notNull(),
  version: text('version').notNull(),
  systemPrompt: text('system_prompt').notNull(),
  userPromptTemplate: text('user_prompt_template').notNull(),
  changelog: text('changelog'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const fieldConfigs = sqliteTable('field_configs', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  name: text('name').notNull(),
  fields: text('fields').notNull(),
  fieldsJson: text('fields_json'),
  categories: text('categories'),
  categoriesJson: text('categories_json'),
  isDefault: integer('is_default').notNull().default(0),
  currentVersion: text('current_version').default('1.0.0'),
  createdAt: text('created_at').notNull().$defaultFn(now),
  updatedAt: text('updated_at').notNull().$defaultFn(now),
});

export const fieldConfigVersions = sqliteTable('field_config_versions', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  configId: text('config_id').notNull(),
  version: text('version').notNull(),
  fieldsJson: text('fields_json').notNull(),
  categoriesJson: text('categories_json'),
  changelog: text('changelog'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const modelConfigs = sqliteTable('model_configs', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  name: text('name').notNull(),
  provider: text('provider').notNull(),
  apiKey: text('api_key').notNull(),
  secretKey: text('secret_key'),
  baseUrl: text('base_url'),
  modelId: text('model_id').notNull(),
  maxTokens: integer('max_tokens').notNull().default(4096),
  temperature: real('temperature').notNull().default(0.1),
  isEnabled: integer('is_enabled').notNull().default(1),
  currentVersion: text('current_version').default('1.0.0'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const modelConfigVersions = sqliteTable('model_config_versions', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  configId: text('config_id').notNull(),
  version: text('version').notNull(),
  apiKey: text('api_key'),
  baseUrl: text('base_url'),
  modelId: text('model_id'),
  maxTokens: integer('max_tokens'),
  temperature: real('temperature'),
  changelog: text('changelog'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// ================================================================
// 知识库表
// ================================================================

export const knowledgeEntries = sqliteTable('knowledge_entries', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  entryType: text('entry_type').notNull(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  contentBlobId: text('content_blob_id'),
  sourceRecordId: text('source_record_id'),
  sourceFileId: text('source_file_id'),
  metadataJson: text('metadata_json'),
  embeddingId: text('embedding_id'),
  createdAt: text('created_at').notNull().$defaultFn(now),
  updatedAt: text('updated_at').notNull().$defaultFn(now),
});

export const knowledgeGraphNodes = sqliteTable('knowledge_graph_nodes', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  knowledgeEntryId: text('knowledge_entry_id'),
  entityType: text('entity_type').notNull(),
  entityName: text('entity_name').notNull(),
  entityValue: text('entity_value'),
  propertiesJson: text('properties_json'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const knowledgeGraphEdges = sqliteTable('knowledge_graph_edges', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  knowledgeEntryId: text('knowledge_entry_id'),
  sourceNodeId: text('source_node_id').notNull(),
  targetNodeId: text('target_node_id').notNull(),
  relationType: text('relation_type').notNull(),
  propertiesJson: text('properties_json'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// ================================================================
// 标签系统表
// ================================================================

export const tags = sqliteTable('tags', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  name: text('name').notNull(),
  color: text('color').default('#1890ff'),
  category: text('category'),
  usageCount: integer('usage_count').default(0),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const recordTags = sqliteTable('record_tags', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  recordId: text('record_id').notNull(),
  tagId: text('tag_id').notNull(),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const datasetTags = sqliteTable('dataset_tags', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  datasetId: text('dataset_id').notNull(),
  tagId: text('tag_id').notNull(),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const knowledgeTags = sqliteTable('knowledge_tags', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  knowledgeEntryId: text('knowledge_entry_id').notNull(),
  tagId: text('tag_id').notNull(),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// ================================================================
// 质量评估表
// ================================================================

export const recordValidations = sqliteTable('record_validations', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  recordId: text('record_id').notNull(),
  validationType: text('validation_type').notNull(),
  status: text('status').notNull().default('pending'),
  issuesJson: text('issues_json'),
  validatedBy: text('validated_by'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const recordReviews = sqliteTable('record_reviews', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  recordId: text('record_id').notNull(),
  action: text('action').notNull(),
  comment: text('comment'),
  changesJson: text('changes_json'),
  reviewedBy: text('reviewed_by'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// ================================================================
// 现有表（保持兼容）
// ================================================================

export const extractionTasks = sqliteTable('extraction_tasks', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  title: text('title').notNull(),
  inputText: text('input_text').notNull(),
  status: text('status').notNull().default('pending'),
  stdType: text('std_type').notNull().default('material'),
  modelA: text('model_a'),
  modelB: text('model_b'),
  modelC: text('model_c'),
  promptTemplateId: text('prompt_template_id'),
  fieldConfigId: text('field_config_id'),
  projectId: text('project_id'),
  sourceType: text('source_type').notNull().default('text'),
  fileId: text('file_id'),
  ocrStatus: text('ocr_status').notNull().default('pending'),
  ocrText: text('ocr_text'),
  ocrProvider: text('ocr_provider'),
  originalFileName: text('original_file_name'),
  errorMessage: text('error_message'),
  progressStage: text('progress_stage'),
  progressCurrent: integer('progress_current').notNull().default(0),
  progressTotal: integer('progress_total').notNull().default(0),
  // 合并后的结果（含幻觉检测）
  mergedResult: text('merged_result'),
  createdAt: text('created_at').notNull().$defaultFn(now),
  updatedAt: text('updated_at').notNull().$defaultFn(now),
});

export const extractionResults = sqliteTable('extraction_results', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  taskId: text('task_id').notNull(),
  sourceModel: text('model').notNull(),
  batchIndex: integer('batch_index').notNull().default(0),
  resultJson: text('result_json').notNull(),
  tokenUsage: integer('token_usage'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const comparisonResults = sqliteTable('comparison_results', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  taskId: text('task_id').notNull(),
  resultJson: text('result_json').notNull(),
  finalJson: text('final_json'),
  tokenUsage: integer('token_usage'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const uploadedFiles = sqliteTable('uploaded_files', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  fileName: text('file_name').notNull(),
  filePath: text('file_path').notNull(),
  fileSize: integer('file_size').notNull(),
  mimeType: text('mime_type'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const extractedImages = sqliteTable('extracted_images', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  taskId: text('task_id').notNull(),
  recordId: text('record_id'),
  sourceFileId: text('source_file_id'),
  imageName: text('image_name'),
  imagePath: text('image_path').notNull(),
  imageCaption: text('image_caption'),
  imageDescription: text('image_description'),
  pageNumber: integer('page_number'),
  imageIndex: integer('image_index').default(0),
  mimeType: text('mime_type'),
  fileSize: integer('file_size'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const ocrConfigs = sqliteTable('ocr_configs', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  name: text('name').notNull(),
  provider: text('provider').notNull(),
  apiKey: text('api_key'),
  baseUrl: text('base_url'),
  modelId: text('model_id'),
  isPrimary: integer('is_primary').notNull().default(1),
  enabled: integer('enabled').notNull().default(1),
  createdAt: text('created_at').notNull().$defaultFn(now),
  updatedAt: text('updated_at').notNull().$defaultFn(now),
});

export const projectMembers = sqliteTable('project_members', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  projectId: text('project_id').notNull(),
  userId: text('user_id'),
  role: text('role').notNull().default('viewer'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

export const users = sqliteTable('users', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  name: text('name'),
  email: text('email'),
  passwordHash: text('password_hash'),
  status: integer('status').default(1),
  createdAt: text('created_at').notNull().$defaultFn(now),
  updatedAt: text('updated_at').notNull().$defaultFn(now),
});

// ================================================================
// MatKM 知识挖掘新增表
// ================================================================

// 资料类型知识结构预设
export const knowledgePresets = sqliteTable('knowledge_presets', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  presetType: text('preset_type').notNull(),       // standard/thesis/book/paper/test_method
  name: text('name').notNull(),
  chapterRulesJson: text('chapter_rules_json'),    // 章节结构识别规则
  promptTemplate: text('prompt_template'),         // 知识脉络提取 Prompt
  zoneMappingJson: text('zone_mapping_json'),      // 字段分区映射
  enabled: integer('enabled').notNull().default(1),
  createdAt: text('created_at').notNull().$defaultFn(now),
  updatedAt: text('updated_at').notNull().$defaultFn(now),
});

// 前置知识链路
export const preChains = sqliteTable('pre_chains', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  fileId: text('file_id').notNull(),
  taskId: text('task_id'),
  chainJson: text('chain_json').notNull(),         // nodes[] + edges[]
  intentSummary: text('intent_summary'),           // 一段式综述
  confidence: text('confidence').default('medium'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// 术语
export const terms = sqliteTable('terms', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  term: text('term').notNull().unique(),
  englishName: text('english_name'),
  aliasesJson: text('aliases_json'),               // JSON 数组 ["别名1","别名2"]
  definition: text('definition'),
  category: text('category'),                      // 一级分类
  subcategory: text('subcategory'),                // 二级分类
  confidence: text('confidence').default('high'),
  source: text('source'),
  sourceFileId: text('source_file_id'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// 术语关系
export const termRelations = sqliteTable('term_relations', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  termAId: text('term_a_id').notNull(),            // 别名/源术语 id
  termBId: text('term_b_id').notNull(),            // 规范名/目标术语 id
  relation: text('relation').notNull(),            // synonym/hypernym/distinct/see_also
  evidence: text('evidence'),                      // see_also / aka
  confidence: text('confidence').default('high'),
  source: text('source'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// 单篇研究链路
export const researchChains = sqliteTable('research_chains', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  fileId: text('file_id').notNull(),
  nodesJson: text('nodes_json').notNull(),         // 12 节点类型
  edgesJson: text('edges_json').notNull(),         // 16 边类型
  derivationJson: text('derivation_json'),         // 溯源清单
  confidence: text('confidence').default('medium'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// 引用关联
export const citations = sqliteTable('citations', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  sourceType: text('source_type').notNull(),       // term/record/chain_node
  sourceId: text('source_id').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  relation: text('relation'),
  confidence: text('confidence'),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// JEV 校验记录
export const jevChecks = sqliteTable('jev_checks', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  fileId: text('file_id').notNull(),
  scoresJson: text('scores_json').notNull(),       // 五维评分 {completeness,accuracy,consistency,traceability,reasonability}
  totalScore: integer('total_score'),              // 加权总分 0-100
  grade: text('grade'),                            // A/B/C/D
  issuesJson: text('issues_json'),                 // 断裂边/缺失节点
  triggeredReextract: integer('triggered_reextract').default(0),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// OCR 块级数据（PaddleOCR parsing_res_list，用于字段级溯源）
export const ocrBlocks = sqliteTable('ocr_blocks', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  taskId: text('task_id').notNull(),
  fileId: text('file_id'),
  pageNum: integer('page_num').notNull(),
  blockId: integer('block_id'),
  groupId: integer('group_id'),
  blockLabel: text('block_label'),                 // text/table/figure_title/paragraph_title...
  content: text('content'),                        // 表格块为 HTML <table>
  bboxJson: text('bbox_json'),                     // [x1,y1,x2,y2]（页图像素坐标）
  pageWidth: integer('page_width'),
  pageHeight: integer('page_height'),
  orderIdx: integer('order_idx').notNull().default(0),
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// OCR 页级数据（页图本地路径，用于字段级溯源的可视化证据）
export const ocrPages = sqliteTable('ocr_pages', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  taskId: text('task_id').notNull(),
  fileId: text('file_id'),
  pageNum: integer('page_num').notNull(),
  width: integer('width'),
  height: integer('height'),
  imageUrl: text('image_url'),                     // PaddleOCR 返回的页图地址（可能过期）
  imagePath: text('image_path'),                   // 本地落盘相对路径（相对 server/data）
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// 字段级溯源锚点
export const fieldTraces = sqliteTable('field_traces', {
  id: text('id').primaryKey().$defaultFn(() => generateId()),
  recordId: text('record_id').notNull(),
  taskId: text('task_id'),
  fileId: text('file_id'),
  field: text('field').notNull(),                  // 字段名，如 Cr / gradeName
  value: text('value'),                            // 命中的字段值
  pageNum: integer('page_num'),
  blockId: integer('block_id'),
  blockLabel: text('block_label'),
  bboxJson: text('bbox_json'),
  rowIndex: integer('row_index'),                  // 表格内行号（0 基，含表头）
  colIndex: integer('col_index'),                  // 表格内列号（0 基）
  method: text('method'),                          // exact/table/grade/none
  confidence: text('confidence'),                  // high/medium/low
  createdAt: text('created_at').notNull().$defaultFn(now),
});

// ================================================================
// 关系定义
// ================================================================

export const projectsRelations = relations(projects, ({ many }) => ({
  datasets: many(datasets),
  tasks: many(extractionTasks),
  members: many(projectMembers),
}));

export const datasetsRelations = relations(datasets, ({ many }) => ({
  records: many(datasetRecords),
  versions: many(datasetVersions),
  tags: many(datasetTags),
}));

export const datasetRecordsRelations = relations(datasetRecords, ({}) => ({
}));

export const materialRecordsRelations = relations(materialRecords, ({ many }) => ({
  datasetRecords: many(datasetRecords),
  tags: many(recordTags),
  validations: many(recordValidations),
  reviews: many(recordReviews),
  blobs: many(extractionBlobs),
}));

export const extractionBlobsRelations = relations(extractionBlobs, ({}) => ({
}));

export const promptTemplatesRelations = relations(promptTemplates, ({ many }) => ({
  versions: many(promptTemplateVersions),
  tasks: many(extractionTasks),
}));

export const fieldConfigsRelations = relations(fieldConfigs, ({ many }) => ({
  versions: many(fieldConfigVersions),
  tasks: many(extractionTasks),
}));

export const modelConfigsRelations = relations(modelConfigs, ({ many }) => ({
  versions: many(modelConfigVersions),
}));

export const knowledgeEntriesRelations = relations(knowledgeEntries, ({ many }) => ({
  nodes: many(knowledgeGraphNodes),
  edges: many(knowledgeGraphEdges),
  tags: many(knowledgeTags),
}));

export const knowledgeGraphNodesRelations = relations(knowledgeGraphNodes, ({ many }) => ({
  outgoingEdges: many(knowledgeGraphEdges, { relationName: 'source' }),
  incomingEdges: many(knowledgeGraphEdges, { relationName: 'target' }),
}));

export const knowledgeGraphEdgesRelations = relations(knowledgeGraphEdges, ({}) => ({
}));

export const tagsRelations = relations(tags, ({ many }) => ({
  recordTags: many(recordTags),
  datasetTags: many(datasetTags),
  knowledgeTags: many(knowledgeTags),
}));

export const recordTagsRelations = relations(recordTags, ({}) => ({
}));

export const datasetTagsRelations = relations(datasetTags, ({}) => ({
}));

export const knowledgeTagsRelations = relations(knowledgeTags, ({}) => ({
}));

export const recordValidationsRelations = relations(recordValidations, ({}) => ({
}));

export const recordReviewsRelations = relations(recordReviews, ({}) => ({
}));

export const extractionTasksRelations = relations(extractionTasks, ({ many }) => ({
  results: many(extractionResults),
  comparisonResult: many(comparisonResults),
}));

export const extractionResultsRelations = relations(extractionResults, ({}) => ({
}));

export const comparisonResultsRelations = relations(comparisonResults, ({}) => ({
}));

export const uploadedFilesRelations = relations(uploadedFiles, ({}) => ({
}));

export const ocrConfigsRelations = relations(ocrConfigs, ({}) => ({
}));

export const projectMembersRelations = relations(projectMembers, ({}) => ({
}));

export const usersRelations = relations(users, ({}) => ({
}));

// ================================================================
// 数据库索引（提升查询性能）
// ================================================================

// material_records 表索引
export const materialRecordsIndexes = [
  // 按任务ID查询记录
  index('idx_material_records_task_id').on(materialRecords.taskId),
  // 按牌号查询（去重、比对）
  index('idx_material_records_grade_name').on(materialRecords.gradeName),
  // 按标准号查询
  index('idx_material_records_std_no').on(materialRecords.stdNo),
  // 复合索引：任务+牌号（常用查询模式）
  index('idx_material_records_task_grade').on(materialRecords.taskId, materialRecords.gradeName),
  // 按创建时间排序
  index('idx_material_records_created').on(materialRecords.createdAt),
];

// extraction_tasks 表索引
export const extractionTasksIndexes = [
  // 按状态查询（恢复pending任务）
  index('idx_extraction_tasks_status').on(extractionTasks.status),
  // 按创建时间排序
  index('idx_extraction_tasks_created').on(extractionTasks.createdAt),
];

// extraction_results 表索引
export const extractionResultsIndexes = [
  // 按任务ID查询结果
  index('idx_extraction_results_task_id').on(extractionResults.taskId),
];

// comparison_results 表索引
export const comparisonResultsIndexes = [
  // 按任务ID查询比对结果
  index('idx_comparison_results_task_id').on(comparisonResults.taskId),
];

// extraction_blobs 表索引
export const extractionBlobsIndexes = [
  // 按记录ID查询大文本
  index('idx_extraction_blobs_record_id').on(extractionBlobs.recordId),
];

// terms 表索引（term 已通过 .unique() 建立唯一约束）
export const termsIndexes = [
  // 按分类筛选
  index('idx_terms_category').on(terms.category),
];

// term_relations 表索引
export const termRelationsIndexes = [
  // 按规范术语查询关系
  index('idx_term_relations_b').on(termRelations.termBId),
  // 按别名术语查询关系
  index('idx_term_relations_a').on(termRelations.termAId),
];

// pre_chains 表索引
export const preChainsIndexes = [
  index('idx_pre_chains_file_id').on(preChains.fileId),
];

// jev_checks 表索引
export const jevChecksIndexes = [
  index('idx_jev_checks_file_id').on(jevChecks.fileId),
];

// ocr_blocks 表索引
export const ocrBlocksIndexes = [
  // 按任务查询块级数据
  index('idx_ocr_blocks_task_id').on(ocrBlocks.taskId),
  // 惰性回填判定：按文件+页查询
  index('idx_ocr_blocks_file_page').on(ocrBlocks.fileId, ocrBlocks.pageNum),
  // 按块类型筛选（表格块定位）
  index('idx_ocr_blocks_label').on(ocrBlocks.blockLabel),
];

// field_traces 表索引
export const fieldTracesIndexes = [
  // 按记录查询锚点
  index('idx_field_traces_record_id').on(fieldTraces.recordId),
  // 按任务查询锚点（覆盖率统计）
  index('idx_field_traces_task_id').on(fieldTraces.taskId),
];

// ocr_pages 表索引
export const ocrPagesIndexes = [
  index('idx_ocr_pages_file_page').on(ocrPages.fileId, ocrPages.pageNum),
  index('idx_ocr_pages_task_id').on(ocrPages.taskId),
];

// ================================================================
// 类型导出
// ================================================================

export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type Dataset = typeof datasets.$inferSelect;
export type NewDataset = typeof datasets.$inferInsert;
export type MaterialRecord = typeof materialRecords.$inferSelect;
export type NewMaterialRecord = typeof materialRecords.$inferInsert;
export type ExtractionBlob = typeof extractionBlobs.$inferSelect;
export type NewExtractionBlob = typeof extractionBlobs.$inferInsert;
export type PromptTemplate = typeof promptTemplates.$inferSelect;
export type NewPromptTemplate = typeof promptTemplates.$inferInsert;
export type FieldConfig = typeof fieldConfigs.$inferSelect;
export type NewFieldConfig = typeof fieldConfigs.$inferInsert;
export type ModelConfig = typeof modelConfigs.$inferSelect;
export type NewModelConfig = typeof modelConfigs.$inferInsert;
export type KnowledgeEntry = typeof knowledgeEntries.$inferSelect;
export type NewKnowledgeEntry = typeof knowledgeEntries.$inferInsert;
export type Tag = typeof tags.$inferSelect;
export type NewTag = typeof tags.$inferInsert;
export type ExtractionTask = typeof extractionTasks.$inferSelect;
export type NewExtractionTask = typeof extractionTasks.$inferInsert;
export type ExtractionResult = typeof extractionResults.$inferSelect;
export type NewExtractionResult = typeof extractionResults.$inferInsert;
export type ComparisonResult = typeof comparisonResults.$inferSelect;
export type NewComparisonResult = typeof comparisonResults.$inferInsert;
export type UploadedFile = typeof uploadedFiles.$inferSelect;
export type NewUploadedFile = typeof uploadedFiles.$inferInsert;
export type ExtractedImage = typeof extractedImages.$inferSelect;
export type NewExtractedImage = typeof extractedImages.$inferInsert;
export type OcrConfig = typeof ocrConfigs.$inferSelect;
export type NewOcrConfig = typeof ocrConfigs.$inferInsert;
export type RecordValidation = typeof recordValidations.$inferSelect;
export type NewRecordValidation = typeof recordValidations.$inferInsert;
export type RecordReview = typeof recordReviews.$inferSelect;
export type NewRecordReview = typeof recordReviews.$inferInsert;
export type KnowledgePreset = typeof knowledgePresets.$inferSelect;
export type NewKnowledgePreset = typeof knowledgePresets.$inferInsert;
export type PreChain = typeof preChains.$inferSelect;
export type NewPreChain = typeof preChains.$inferInsert;
export type Term = typeof terms.$inferSelect;
export type NewTerm = typeof terms.$inferInsert;
export type TermRelation = typeof termRelations.$inferSelect;
export type NewTermRelation = typeof termRelations.$inferInsert;
export type ResearchChain = typeof researchChains.$inferSelect;
export type NewResearchChain = typeof researchChains.$inferInsert;
export type Citation = typeof citations.$inferSelect;
export type NewCitation = typeof citations.$inferInsert;
export type JevCheck = typeof jevChecks.$inferSelect;
export type NewJevCheck = typeof jevChecks.$inferInsert;
export type OcrBlock = typeof ocrBlocks.$inferSelect;
export type NewOcrBlock = typeof ocrBlocks.$inferInsert;
export type OcrPage = typeof ocrPages.$inferSelect;
export type NewOcrPage = typeof ocrPages.$inferInsert;
export type FieldTrace = typeof fieldTraces.$inferSelect;
export type NewFieldTrace = typeof fieldTraces.$inferInsert;