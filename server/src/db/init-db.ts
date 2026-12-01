// server/src/db/init-db.ts
// 使用原始 SQL 创建所有表（避免 drizzle kit 版本依赖问题）

import 'dotenv/config';
import { db } from './index';
import * as schema from './schema';
import { sql } from 'drizzle-orm';

export async function initDb() {
  console.log('=== 初始化数据库 ===');

  try {
    // 检查是否已存在表
    const tables = await db.all(sql`SELECT name FROM sqlite_master WHERE type='table'`);
    const existingTableNames = tables.map(t => (t as any).name);
    console.log(`ℹ️  数据库已存在 ${existingTableNames.length} 个表: ${existingTableNames.join(', ')}`);

    // 定义所有需要的表（CREATE TABLE IF NOT EXISTS 会自动跳过已存在的表）
    const createStatements: string[] = [
        // projects
        `CREATE TABLE IF NOT EXISTS projects (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, owner_id TEXT, status INTEGER NOT NULL DEFAULT 1,
          tasks_count INTEGER DEFAULT 0, records_count INTEGER DEFAULT 0, datasets_count INTEGER DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // datasets
        `CREATE TABLE IF NOT EXISTS datasets (
          id TEXT PRIMARY KEY, project_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT, version INTEGER NOT NULL DEFAULT 1,
          status INTEGER NOT NULL DEFAULT 1, records_count INTEGER DEFAULT 0, created_by TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // dataset_records
        `CREATE TABLE IF NOT EXISTS dataset_records (
          id TEXT PRIMARY KEY, dataset_id TEXT NOT NULL, record_id TEXT NOT NULL, source TEXT DEFAULT 'manual',
          added_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // dataset_versions
        `CREATE TABLE IF NOT EXISTS dataset_versions (
          id TEXT PRIMARY KEY, dataset_id TEXT NOT NULL, version INTEGER NOT NULL, snapshot_json TEXT NOT NULL,
          record_count INTEGER DEFAULT 0, changelog TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // material_records (核心表，省略大量字段简化为 TEXT)
        `CREATE TABLE IF NOT EXISTS material_records (
          id TEXT PRIMARY KEY, task_id TEXT NOT NULL, source_file_id TEXT, source_model TEXT,
          batch_index INTEGER DEFAULT 0, record_index INTEGER DEFAULT 0,
          serial_no TEXT, system_code TEXT, system_name TEXT, system_country TEXT,
          std_no TEXT, std_name TEXT, std_remark TEXT, publish_date TEXT,
          grade_name TEXT, mat_no_type TEXT, mat_no TEXT, base_element TEXT,
          grade_desc TEXT, mat_category_tech TEXT, mat_category_industry TEXT,
          product_category TEXT, shape TEXT, usage TEXT, delivery_condition TEXT,
          Fe TEXT, C TEXT, Mn TEXT, Si TEXT, S TEXT, P TEXT, Cr TEXT, Ni TEXT, Mo TEXT, W TEXT,
          V TEXT, Ti TEXT, B TEXT, Cu TEXT, Nb TEXT, Ca TEXT, Pb TEXT, Al TEXT, Co TEXT, Re TEXT,
          Als TEXT, Alr TEXT, Zn TEXT, Zr TEXT, N TEXT,
          ceq_formula TEXT, ceq_value TEXT, pcm_formula TEXT, pcm_value TEXT,
          smelting_process TEXT, casting_process TEXT, forming_process TEXT,
          heat_treatment TEXT, surface_treatment TEXT,
          tensile_strength TEXT, yield_strength TEXT, elongation TEXT, reduction_area TEXT,
          impact_energy TEXT, hardness_hb TEXT, hardness_hrc TEXT, bend_diameter TEXT,
          bend_angle TEXT, impact_temp TEXT,
          chem_remark TEXT, mech_remark TEXT, other_remark TEXT,
          extra_data TEXT, extra_data_blob_id TEXT,
          validation_status TEXT DEFAULT 'pending', confidence_score REAL,
          validated_at TEXT, validated_by TEXT,
          validations_count INTEGER DEFAULT 0, failed_validations_count INTEGER DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // extraction_blobs
        `CREATE TABLE IF NOT EXISTS extraction_blobs (
          id TEXT PRIMARY KEY, record_id TEXT NOT NULL, blob_type TEXT NOT NULL,
          content TEXT NOT NULL, content_hash TEXT NOT NULL, size_bytes INTEGER NOT NULL,
          compression TEXT DEFAULT 'none', created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // prompt_templates
        `CREATE TABLE IF NOT EXISTS prompt_templates (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, system_prompt TEXT NOT NULL,
          user_prompt_template TEXT NOT NULL, is_default INTEGER NOT NULL DEFAULT 0,
          current_version TEXT DEFAULT '1.0.0',
          created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // prompt_template_versions
        `CREATE TABLE IF NOT EXISTS prompt_template_versions (
          id TEXT PRIMARY KEY, template_id TEXT NOT NULL, version TEXT NOT NULL,
          system_prompt TEXT NOT NULL, user_prompt_template TEXT NOT NULL, changelog TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // field_configs
        `CREATE TABLE IF NOT EXISTS field_configs (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, fields TEXT NOT NULL, fields_json TEXT,
          categories TEXT, categories_json TEXT, is_default INTEGER NOT NULL DEFAULT 0,
          current_version TEXT DEFAULT '1.0.0',
          created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // field_config_versions
        `CREATE TABLE IF NOT EXISTS field_config_versions (
          id TEXT PRIMARY KEY, config_id TEXT NOT NULL, version TEXT NOT NULL,
          fields_json TEXT NOT NULL, categories_json TEXT, changelog TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // model_configs
        `CREATE TABLE IF NOT EXISTS model_configs (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL, api_key TEXT NOT NULL,
          secret_key TEXT, base_url TEXT, model_id TEXT NOT NULL,
          max_tokens INTEGER NOT NULL DEFAULT 4096, temperature REAL NOT NULL DEFAULT 0.1,
          is_enabled INTEGER NOT NULL DEFAULT 1, current_version TEXT DEFAULT '1.0.0',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // model_config_versions
        `CREATE TABLE IF NOT EXISTS model_config_versions (
          id TEXT PRIMARY KEY, config_id TEXT NOT NULL, version TEXT NOT NULL,
          api_key TEXT, base_url TEXT, model_id TEXT, max_tokens INTEGER, temperature REAL,
          changelog TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // knowledge_entries
        `CREATE TABLE IF NOT EXISTS knowledge_entries (
          id TEXT PRIMARY KEY, entry_type TEXT NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL,
          content_blob_id TEXT, source_record_id TEXT, source_file_id TEXT,
          metadata_json TEXT, embedding_id TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // knowledge_graph_nodes
        `CREATE TABLE IF NOT EXISTS knowledge_graph_nodes (
          id TEXT PRIMARY KEY, knowledge_entry_id TEXT, entity_type TEXT NOT NULL,
          entity_name TEXT NOT NULL, entity_value TEXT, properties_json TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // knowledge_graph_edges
        `CREATE TABLE IF NOT EXISTS knowledge_graph_edges (
          id TEXT PRIMARY KEY, knowledge_entry_id TEXT, source_node_id TEXT NOT NULL,
          target_node_id TEXT NOT NULL, relation_type TEXT NOT NULL, properties_json TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // tags
        `CREATE TABLE IF NOT EXISTS tags (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT DEFAULT '#1890ff',
          category TEXT, usage_count INTEGER DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // record_tags
        `CREATE TABLE IF NOT EXISTS record_tags (
          id TEXT PRIMARY KEY, record_id TEXT NOT NULL, tag_id TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // dataset_tags
        `CREATE TABLE IF NOT EXISTS dataset_tags (
          id TEXT PRIMARY KEY, dataset_id TEXT NOT NULL, tag_id TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // knowledge_tags
        `CREATE TABLE IF NOT EXISTS knowledge_tags (
          id TEXT PRIMARY KEY, knowledge_entry_id TEXT NOT NULL, tag_id TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // record_validations
        `CREATE TABLE IF NOT EXISTS record_validations (
          id TEXT PRIMARY KEY, record_id TEXT NOT NULL, validation_type TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending', issues_json TEXT, validated_by TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // record_reviews
        `CREATE TABLE IF NOT EXISTS record_reviews (
          id TEXT PRIMARY KEY, record_id TEXT NOT NULL, action TEXT NOT NULL,
          comment TEXT, changes_json TEXT, reviewed_by TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // extraction_tasks
        `CREATE TABLE IF NOT EXISTS extraction_tasks (
          id TEXT PRIMARY KEY, title TEXT NOT NULL, input_text TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending', std_type TEXT NOT NULL DEFAULT 'material',
          model_a TEXT, model_b TEXT, model_c TEXT,
          prompt_template_id TEXT, field_config_id TEXT, project_id TEXT,
          source_type TEXT NOT NULL DEFAULT 'text', file_id TEXT,
          ocr_status TEXT NOT NULL DEFAULT 'pending', ocr_text TEXT, ocr_provider TEXT,
          original_file_name TEXT, error_message TEXT, progress_stage TEXT,
          progress_current INTEGER NOT NULL DEFAULT 0, progress_total INTEGER NOT NULL DEFAULT 0,
          merged_result TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // extraction_results
        `CREATE TABLE IF NOT EXISTS extraction_results (
          id TEXT PRIMARY KEY, task_id TEXT NOT NULL, model TEXT NOT NULL,
          batch_index INTEGER NOT NULL DEFAULT 0, result_json TEXT NOT NULL,
          token_usage INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // comparison_results
        `CREATE TABLE IF NOT EXISTS comparison_results (
          id TEXT PRIMARY KEY, task_id TEXT NOT NULL, result_json TEXT NOT NULL,
          final_json TEXT, token_usage INTEGER,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // uploaded_files
        `CREATE TABLE IF NOT EXISTS uploaded_files (
          id TEXT PRIMARY KEY, file_name TEXT NOT NULL, file_path TEXT NOT NULL,
          file_size INTEGER NOT NULL, mime_type TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // ocr_configs
        `CREATE TABLE IF NOT EXISTS ocr_configs (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL, api_key TEXT,
          base_url TEXT, model_id TEXT, is_primary INTEGER NOT NULL DEFAULT 1,
          enabled INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // project_members
        `CREATE TABLE IF NOT EXISTS project_members (
          id TEXT PRIMARY KEY, project_id TEXT NOT NULL, user_id TEXT,
          role TEXT NOT NULL DEFAULT 'viewer', created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // users
        `CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY, name TEXT, email TEXT, password_hash TEXT,
          status INTEGER DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // ========== MatKM 知识挖掘新增表 ==========
        // knowledge_presets
        `CREATE TABLE IF NOT EXISTS knowledge_presets (
          id TEXT PRIMARY KEY, preset_type TEXT NOT NULL, name TEXT NOT NULL,
          chapter_rules_json TEXT, prompt_template TEXT, zone_mapping_json TEXT,
          enabled INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // pre_chains
        `CREATE TABLE IF NOT EXISTS pre_chains (
          id TEXT PRIMARY KEY, file_id TEXT NOT NULL, task_id TEXT,
          chain_json TEXT NOT NULL, intent_summary TEXT,
          confidence TEXT DEFAULT 'medium',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // terms
        `CREATE TABLE IF NOT EXISTS terms (
          id TEXT PRIMARY KEY, term TEXT NOT NULL UNIQUE, english_name TEXT,
          aliases_json TEXT, definition TEXT, category TEXT, subcategory TEXT,
          confidence TEXT DEFAULT 'high', source TEXT, source_file_id TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // term_relations
        `CREATE TABLE IF NOT EXISTS term_relations (
          id TEXT PRIMARY KEY, term_a_id TEXT NOT NULL, term_b_id TEXT NOT NULL,
          relation TEXT NOT NULL, evidence TEXT,
          confidence TEXT DEFAULT 'high', source TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // research_chains
        `CREATE TABLE IF NOT EXISTS research_chains (
          id TEXT PRIMARY KEY, file_id TEXT NOT NULL, nodes_json TEXT NOT NULL,
          edges_json TEXT NOT NULL, derivation_json TEXT,
          confidence TEXT DEFAULT 'medium',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // citations
        `CREATE TABLE IF NOT EXISTS citations (
          id TEXT PRIMARY KEY, source_type TEXT NOT NULL, source_id TEXT NOT NULL,
          target_type TEXT NOT NULL, target_id TEXT NOT NULL,
          relation TEXT, confidence TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // jev_checks
        `CREATE TABLE IF NOT EXISTS jev_checks (
          id TEXT PRIMARY KEY, file_id TEXT NOT NULL, scores_json TEXT NOT NULL,
          total_score INTEGER, grade TEXT, issues_json TEXT,
          triggered_reextract INTEGER DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // ========== 字段级溯源新增表 ==========
        // ocr_blocks
        `CREATE TABLE IF NOT EXISTS ocr_blocks (
          id TEXT PRIMARY KEY, task_id TEXT NOT NULL, file_id TEXT,
          page_num INTEGER NOT NULL, block_id INTEGER, group_id INTEGER,
          block_label TEXT, content TEXT, bbox_json TEXT,
          page_width INTEGER, page_height INTEGER,
          order_idx INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // field_traces
        `CREATE TABLE IF NOT EXISTS field_traces (
          id TEXT PRIMARY KEY, record_id TEXT NOT NULL, task_id TEXT, file_id TEXT,
          field TEXT NOT NULL, value TEXT,
          page_num INTEGER, block_id INTEGER, block_label TEXT, bbox_json TEXT,
          row_index INTEGER, col_index INTEGER,
          method TEXT, confidence TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // ocr_pages
        `CREATE TABLE IF NOT EXISTS ocr_pages (
          id TEXT PRIMARY KEY, task_id TEXT NOT NULL, file_id TEXT,
          page_num INTEGER NOT NULL, width INTEGER, height INTEGER,
          image_url TEXT, image_path TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // ========== 鉴权相关表 ==========
        // app_users：登录账号（密码使用 scrypt 哈希，格式 scrypt$N$r$p$salt$hash）
        // 说明：不复用历史遗留的 users 表（其字段为 name/email，且无 username 列）
        `CREATE TABLE IF NOT EXISTS app_users (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          display_name TEXT,
          role TEXT NOT NULL DEFAULT 'user',
          status INTEGER NOT NULL DEFAULT 1,
          must_change_password INTEGER NOT NULL DEFAULT 0,
          last_login_at TEXT,
          login_attempts INTEGER NOT NULL DEFAULT 0,
          locked_until TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
        // sessions：服务端会话（仅存 token 的 sha256，不存明文）
        `CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          token_hash TEXT NOT NULL UNIQUE,
          ip TEXT,
          user_agent TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          expires_at TEXT NOT NULL,
          last_seen_at TEXT
        )`,
      ];
      
      for (const stmt of createStatements) {
        await db.run(sql.raw(stmt));
      }
      console.log(`✅ 创建了 ${createStatements.length} 个表`);
      
      // 创建索引
      const indexStatements: string[] = [
        'CREATE INDEX IF NOT EXISTS idx_material_records_task_id ON material_records(task_id)',
        'CREATE INDEX IF NOT EXISTS idx_material_records_grade_name ON material_records(grade_name)',
        'CREATE INDEX IF NOT EXISTS idx_material_records_std_no ON material_records(std_no)',
        'CREATE INDEX IF NOT EXISTS idx_material_records_task_grade ON material_records(task_id, grade_name)',
        'CREATE INDEX IF NOT EXISTS idx_material_records_created ON material_records(created_at)',
        'CREATE INDEX IF NOT EXISTS idx_extraction_tasks_status ON extraction_tasks(status)',
        'CREATE INDEX IF NOT EXISTS idx_extraction_tasks_created ON extraction_tasks(created_at)',
        'CREATE INDEX IF NOT EXISTS idx_extraction_results_task_id ON extraction_results(task_id)',
        'CREATE INDEX IF NOT EXISTS idx_comparison_results_task_id ON comparison_results(task_id)',
        'CREATE INDEX IF NOT EXISTS idx_extraction_blobs_record_id ON extraction_blobs(record_id)',
        'CREATE INDEX IF NOT EXISTS idx_terms_category ON terms(category)',
        'CREATE INDEX IF NOT EXISTS idx_term_relations_b ON term_relations(term_b_id)',
        'CREATE INDEX IF NOT EXISTS idx_term_relations_a ON term_relations(term_a_id)',
        'CREATE INDEX IF NOT EXISTS idx_pre_chains_file_id ON pre_chains(file_id)',
        'CREATE INDEX IF NOT EXISTS idx_jev_checks_file_id ON jev_checks(file_id)',
        'CREATE INDEX IF NOT EXISTS idx_ocr_blocks_task_id ON ocr_blocks(task_id)',
        'CREATE INDEX IF NOT EXISTS idx_ocr_blocks_file_page ON ocr_blocks(file_id, page_num)',
        'CREATE INDEX IF NOT EXISTS idx_ocr_blocks_label ON ocr_blocks(block_label)',
        'CREATE INDEX IF NOT EXISTS idx_field_traces_record_id ON field_traces(record_id)',
        'CREATE INDEX IF NOT EXISTS idx_field_traces_task_id ON field_traces(task_id)',
        'CREATE INDEX IF NOT EXISTS idx_ocr_pages_file_page ON ocr_pages(file_id, page_num)',
        'CREATE INDEX IF NOT EXISTS idx_ocr_pages_task_id ON ocr_pages(task_id)',
        'CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash)',
        'CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)',
        'CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at)',
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_app_users_username ON app_users(username)',
      ];
      
      for (const stmt of indexStatements) {
        await db.run(sql.raw(stmt));
      }
      console.log(`✅ 创建了 ${indexStatements.length} 个索引`);

    // 迁移：为 extraction_tasks 表添加 merged_result 字段（如果不存在）
    try {
      await db.run(sql`ALTER TABLE extraction_tasks ADD COLUMN merged_result TEXT`);
      console.log('✅ 已添加 merged_result 字段到 extraction_tasks 表');
    } catch (err: any) {
      if (err.message?.includes('duplicate column name')) {
        console.log('ℹ️  merged_result 字段已存在，跳过');
      } else {
        console.log('⚠️  添加 merged_result 字段时出现非关键错误:', err.message);
      }
    }

    // 迁移：为 extraction_tasks 表添加 std_type 字段（如果不存在）
    try {
      await db.run(sql`ALTER TABLE extraction_tasks ADD COLUMN std_type TEXT NOT NULL DEFAULT 'material'`);
      console.log('✅ 已添加 std_type 字段到 extraction_tasks 表');
    } catch (err: any) {
      if (err.message?.includes('duplicate column name')) {
        console.log('ℹ️  std_type 字段已存在，跳过');
      } else {
        console.log('⚠️  添加 std_type 字段时出现非关键错误:', err.message);
      }
    }

    // 迁移：为 material_records 表添加文件元数据字段（如果不存在）
    try {
      await db.run(sql`ALTER TABLE material_records ADD COLUMN source_file_name TEXT`);
      console.log('✅ 已添加 source_file_name 字段到 material_records 表');
    } catch (err: any) {
      if (err.message?.includes('duplicate column name')) {
        console.log('ℹ️  source_file_name 字段已存在，跳过');
      } else {
        console.log('⚠️  添加 source_file_name 字段时出现非关键错误:', err.message);
      }
    }

    try {
      await db.run(sql`ALTER TABLE material_records ADD COLUMN source_task_title TEXT`);
      console.log('✅ 已添加 source_task_title 字段到 material_records 表');
    } catch (err: any) {
      if (err.message?.includes('duplicate column name')) {
        console.log('ℹ️  source_task_title 字段已存在，跳过');
      } else {
        console.log('⚠️  添加 source_task_title 字段时出现非关键错误:', err.message);
      }
    }

    // 迁移：创建 extracted_images 表
    try {
      await db.run(sql`
        CREATE TABLE IF NOT EXISTS extracted_images (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL,
          record_id TEXT,
          source_file_id TEXT,
          image_name TEXT,
          image_path TEXT NOT NULL,
          image_caption TEXT,
          image_description TEXT,
          page_number INTEGER,
          image_index INTEGER DEFAULT 0,
          mime_type TEXT,
          file_size INTEGER,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
      `);
      console.log('✅ 已创建 extracted_images 表');
      
      try {
        await db.run(sql`CREATE INDEX IF NOT EXISTS idx_extracted_images_task_id ON extracted_images(task_id)`);
        await db.run(sql`CREATE INDEX IF NOT EXISTS idx_extracted_images_record_id ON extracted_images(record_id)`);
        console.log('✅ 已创建 extracted_images 索引');
      } catch (idxErr: any) {
        console.log('⚠️  创建索引时出现非关键错误:', idxErr.message);
      }
    } catch (err: any) {
      console.log('⚠️  创建 extracted_images 表时出现非关键错误:', err.message);
    }

    // 迁移：扩展 material_records 表字段（v2.0 数据结构升级）
    const newColumns = [
      // 化学成分扩展 (15个)
      'La', 'Ce', 'Y', 'Sc', 'REM', 'O', 'H', 'Sb', 'Sn', 'As',
      'Bi', 'Mg', 'Ta', 'Hf', 'Te',
      // 工艺信息扩展 (15个)
      'solution_temp', 'solution_time',
      'quenching_temp', 'quenching_medium',
      'tempering_temp', 'tempering_time',
      'aging_temp', 'aging_time',
      'annealing_temp', 'annealing_time',
      'normalizing_temp', 'normalizing_time',
      'cooling_rate', 'warm_working_temp', 'cold_working_rate',
      // 力学性能扩展 (15个)
      'hardness_hv',
      'fracture_toughness_kic', 'fracture_toughness_jic',
      'ctod', 'fatigue_limit', 'fatigue_ratio',
      'creep_strength', 'creep_rupture_strength', 'creep_rate',
      'fatigue_crack_growth_rate',
      'shear_strength', 'compressive_strength',
      'poisson_ratio', 'elastic_modulus', 'shear_modulus',
      // 试验条件 (15个)
      'test_type', 'test_standard', 'test_temperature', 'test_environment',
      'sampling_position', 'sample_orientation', 'sample_thickness',
      'hydrogen_pressure', 'hydrogen_concentration',
      'charging_method', 'charging_time',
      'strain_rate', 'stress_ratio',
      'test_direction', 'notch_type',
      // 微观组织 (10个)
      'microstructure', 'grain_size', 'austenite_grain_size',
      'ferrite_content', 'austenite_content', 'martensite_content',
      'pearlite_content', 'bainite_content', 'precipitated_phase',
      'inclusion_rating',
      // 物理性能 (8个)
      'density', 'thermal_conductivity', 'thermal_expansion_coeff',
      'specific_heat', 'electrical_resistivity',
      'melting_point', 'curie_temperature', 'magnetic_permeability',
      // 腐蚀性能 (8个)
      'corrosion_rate', 'corrosion_type', 'intergranular_corrosion',
      'pitting_corrosion_resistance', 'stress_corrosion_cracking',
      'crevice_corrosion', 'corrosion_medium', 'corrosion_temp',
      // 备注扩展 (2个)
      'process_remark', 'microstructure_remark',
    ];

    let addedCount = 0;
    let skippedCount = 0;
    for (const col of newColumns) {
      try {
        await db.run(sql.raw(`ALTER TABLE material_records ADD COLUMN "${col}" TEXT`));
        addedCount++;
      } catch (err: any) {
        const msg = err.message || '';
        if (msg.includes('duplicate column name') || msg.includes('already exists') || msg.includes('duplicate')) {
          skippedCount++;
        } else {
          console.log(`⚠️  添加 ${col} 字段时出现非关键错误: ${msg}`);
        }
      }
    }
    console.log(`✅ material_records 表字段扩展完成：新增 ${addedCount} 个，已存在 ${skippedCount} 个`);

    console.log('=== 数据库初始化完成 ===');
  } catch (error) {
    console.error('❌ 数据库初始化失败:', error);
    throw error;
  }
}
