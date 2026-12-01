import type { MergedResult } from './merged';

export interface Task {
  id: string;
  title: string;
  inputText: string;
  status: 'pending' | 'extracting' | 'comparing' | 'done' | 'error';
  stdType?: 'material' | 'test_method';
  modelA: string;
  modelB: string;
  modelC: string;
  promptTemplateId: string;
  fieldConfigId: string;
  sourceType: 'text' | 'file';
  fileId?: string;
  ocrStatus?: 'pending' | 'processing' | 'done' | 'failed' | 'skipped';
  ocrText?: string;
  originalFileName?: string;
  progressStage?: 'extracting_a' | 'extracting_b' | 'comparing' | 'extracting' | 'completed';
  progressCurrent?: number;
  progressTotal?: number;
  mergedResult?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskDetail {
  task: Task;
  results: {
    model_a: Array<{ batch_index: number; result: Record<string, string> }>;
    model_b: Array<{ batch_index: number; result: Record<string, string> }>;
  };
  comparison: {
    result: {
      diffs: Array<{ field: string; valueA: string; valueB: string; resolution: string; reason: string; fallback?: 'unclear' | 'error' | null }>;
      finalResult: Record<string, string>;
    };
    final: Record<string, string> | null;
  } | null;
  merged: MergedResult | null;
}

export interface PromptTemplate {
  id: string;
  name: string;
  systemPrompt: string;
  userPromptTemplate: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FieldDef {
  name: string;
  label: string;
  type?: string;
  category?: string;
}

export interface FieldConfig {
  id: string;
  name: string;
  fields: Array<string | FieldDef>;
  categories?: Record<string, string[]>;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ModelConfig {
  id: string;
  name: string;
  provider: string;
  baseUrl?: string;
  modelId: string;
  maxTokens: number;
  temperature: number;
  createdAt: string;
}

export interface CreateTaskRequest {
  title: string;
  input_text: string;
  model_a_id: string;
  model_b_id: string;
  model_c_id: string;
  prompt_template_id: string;
  field_config_id: string;
  batch_size?: number;
  std_type?: string;
}

export interface CreateBatchTaskRequest {
  name: string;
  fileIds: string[];
  modelAId: string;
  modelBId: string;
  modelCId: string;
  promptTemplateId: string;
  fieldConfigId: string;
  stdType?: string;
}

export interface UploadedFile {
  id: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType?: string;
  createdAt: string;
}

export interface OcrConfig {
  id: string;
  name: string;
  provider: 'qwen-vl' | 'paddleocr' | 'local-ocr';
  apiKey?: string;
  baseUrl?: string;
  modelId?: string;
  isPrimary: boolean;
  enabled: boolean;
}

export interface OcrResult {
  text: string;
  pages: number;
  provider: string;
  confidence?: number;
  duration?: number;
}