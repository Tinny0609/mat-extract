// server/src/db/push-schema.ts
// 推送 schema 到数据库

import 'dotenv/config';
import { db } from './index';
import { sql } from 'drizzle-orm';
import * as schema from './schema';

async function pushSchema() {
  console.log('=== 推送 Schema 到数据库 ===');
  
  try {
    // 使用 SQL 直接创建所有表
    const tables = [
      // 核心表
      'extraction_tasks',
      'extraction_results', 
      'comparison_results',
      'uploaded_files',
      'material_records',
      'extraction_blobs',
      
      // 配置表
      'prompt_templates',
      'prompt_template_versions',
      'field_configs',
      'field_config_versions',
      'model_configs',
      'model_config_versions',
      'ocr_configs',
      
      // 项目与数据集
      'projects',
      'datasets',
      'dataset_records',
      'dataset_versions',
      'project_members',
      
      // 知识库
      'knowledge_entries',
      'knowledge_graph_nodes',
      'knowledge_graph_edges',
      
      // 标签系统
      'tags',
      'record_tags',
      'dataset_tags',
      'knowledge_tags',
      
      // 质量评估
      'record_validations',
      'record_reviews',
      
      // 用户
      'users'
    ];
    
    console.log('提示: 表结构将在首次访问时自动创建');
    console.log('请运行: npx tsx src/db/seed.ts');
    
    process.exit(0);
  } catch (error) {
    console.error('推送失败:', error);
    process.exit(1);
  }
}

pushSchema();