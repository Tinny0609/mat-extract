// server/src/db/init.ts
// 数据库初始化脚本 - 创建所有表（使用原始 SQL，避免 drizzle kit 版本依赖）

import 'dotenv/config';
import { db } from './index';
import { sql } from 'drizzle-orm';

async function init() {
  console.log('=== 初始化数据库表结构 ===');

  try {
    // 检查是否已存在表
    const tables = await db.all(sql`SELECT name FROM sqlite_master WHERE type='table'`);
    
    if (tables.length > 0) {
      console.log(`ℹ️  数据库已存在 ${tables.length} 个表`);
    } else {
      console.log('创建所有表结构...');

      // projects
      await db.run(sql`CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, owner_id TEXT, status INTEGER NOT NULL DEFAULT 1,
        tasks_count INTEGER DEFAULT 0, records_count INTEGER DEFAULT 0, datasets_count INTEGER DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`);

      // datasets
      await db.run(sql`CREATE TABLE IF NOT EXISTS datasets (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT, version INTEGER NOT NULL DEFAULT 1,
        status INTEGER NOT NULL DEFAULT 1, records_count INTEGER DEFAULT 0, created_by TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`);

      // material_records (核心表)
      await db.run(sql`CREATE TABLE IF NOT EXISTS material_records (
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
      )`);

      // extraction_tasks
      await db.run(sql`CREATE TABLE IF NOT EXISTS extraction_tasks (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, input_text TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending', model_a TEXT, model_b TEXT, model_c TEXT,
        prompt_template_id TEXT, field_config_id TEXT, project_id TEXT,
        source_type TEXT NOT NULL DEFAULT 'text', file_id TEXT,
        ocr_status TEXT NOT NULL DEFAULT 'pending', ocr_text TEXT, ocr_provider TEXT,
        original_file_name TEXT, error_message TEXT, progress_stage TEXT,
        progress_current INTEGER NOT NULL DEFAULT 0, progress_total INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`);

      // extraction_results
      await db.run(sql`CREATE TABLE IF NOT EXISTS extraction_results (
        id TEXT PRIMARY KEY, task_id TEXT NOT NULL, model TEXT NOT NULL,
        batch_index INTEGER NOT NULL DEFAULT 0, result_json TEXT NOT NULL,
        token_usage INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`);

      // comparison_results
      await db.run(sql`CREATE TABLE IF NOT EXISTS comparison_results (
        id TEXT PRIMARY KEY, task_id TEXT NOT NULL, result_json TEXT NOT NULL,
        final_json TEXT, token_usage INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`);

      // prompt_templates
      await db.run(sql`CREATE TABLE IF NOT EXISTS prompt_templates (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, system_prompt TEXT NOT NULL,
        user_prompt_template TEXT NOT NULL, is_default INTEGER NOT NULL DEFAULT 0,
        current_version TEXT DEFAULT '1.0.0',
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`);

      // field_configs
      await db.run(sql`CREATE TABLE IF NOT EXISTS field_configs (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, fields TEXT NOT NULL, fields_json TEXT,
        categories TEXT, categories_json TEXT, is_default INTEGER NOT NULL DEFAULT 0,
        current_version TEXT DEFAULT '1.0.0',
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`);

      // model_configs
      await db.run(sql`CREATE TABLE IF NOT EXISTS model_configs (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL, api_key TEXT NOT NULL,
        secret_key TEXT, base_url TEXT, model_id TEXT NOT NULL,
        max_tokens INTEGER NOT NULL DEFAULT 4096, temperature REAL NOT NULL DEFAULT 0.1,
        is_enabled INTEGER NOT NULL DEFAULT 1, current_version TEXT DEFAULT '1.0.0',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`);

      // uploaded_files
      await db.run(sql`CREATE TABLE IF NOT EXISTS uploaded_files (
        id TEXT PRIMARY KEY, file_name TEXT NOT NULL, file_path TEXT NOT NULL,
        file_size INTEGER NOT NULL, mime_type TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`);

      // ocr_configs
      await db.run(sql`CREATE TABLE IF NOT EXISTS ocr_configs (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL, api_key TEXT,
        base_url TEXT, model_id TEXT, is_primary INTEGER NOT NULL DEFAULT 1,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`);

      console.log('✅ 数据库表结构创建成功');
    }
    process.exit(0);
  } catch (error) {
    console.error('❌ 初始化失败:', error);
    process.exit(1);
  }
}

init().catch((err) => {
  console.error('初始化失败:', err);
  process.exit(1);
});
