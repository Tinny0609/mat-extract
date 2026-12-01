import type { Task, TaskDetail, PromptTemplate, FieldConfig, ModelConfig, CreateTaskRequest, CreateBatchTaskRequest, UploadedFile, OcrConfig, OcrResult } from '../types';

const API_BASE = '/api';

// 统一处理 API 响应，提取 data 字段
export async function handleResponse<T>(res: Response): Promise<T> {
  // 会话失效：广播事件，由 App 统一跳转登录页
  if (res.status === 401) {
    window.dispatchEvent(new CustomEvent('mx:auth-required'));
  }
  const json = await res.json().catch(() => ({} as any));
  if (!res.ok) {
    throw new Error((json as any).message || (json as any).error || `HTTP ${res.status}`);
  }
  if (json && typeof json === 'object' && 'success' in json) {
    if (!json.success) {
      throw new Error(json.message || json.error || 'API request failed');
    }
    if ('data' in json) {
      return json.data as T;
    }
    return json as T;
  }
  return json as T;
}

export async function fetchTasks(params?: {
  page?: number;
  pageSize?: number;
  status?: string;
  stdType?: string;
}): Promise<{ tasks: Task[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } }> {
  const searchParams = new URLSearchParams();
  if (params?.page) searchParams.set('page', String(params.page));
  if (params?.pageSize) searchParams.set('pageSize', String(params.pageSize));
  if (params?.status) searchParams.set('status', params.status);
  if (params?.stdType) searchParams.set('stdType', params.stdType);
  const res = await fetch(`${API_BASE}/tasks?${searchParams.toString()}`);
  return handleResponse<{ tasks: Task[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } }>(res);
}

export async function fetchTask(id: string): Promise<TaskDetail> {
  const res = await fetch(`${API_BASE}/tasks/${id}`);
  return handleResponse<TaskDetail>(res);
}

export async function createTask(data: CreateTaskRequest): Promise<{ id: string }> {
  const res = await fetch(`${API_BASE}/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return handleResponse<{ id: string }>(res);
}

export async function deleteTask(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/tasks/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    throw new Error(`Failed to delete task: ${res.status}`);
  }
}

export async function retryTask(id: string): Promise<{ status: string }> {
  const res = await fetch(`${API_BASE}/tasks/${id}/retry`, { method: 'POST' });
  return handleResponse<{ status: string }>(res);
}

export async function fetchPrompts(): Promise<{ prompts: PromptTemplate[] }> {
  const res = await fetch(`${API_BASE}/prompts`);
  return handleResponse<{ prompts: PromptTemplate[] }>(res);
}

export async function fetchFields(): Promise<{ configs: FieldConfig[] }> {
  const res = await fetch(`${API_BASE}/fields`);
  return handleResponse<{ configs: FieldConfig[] }>(res);
}

export interface FieldMapping {
  standardField: string;
  category: string;
  variants: string[];
  variantCount: number;
}

export async function fetchFieldMappings(): Promise<{ mappings: FieldMapping[]; total: number }> {
  const res = await fetch(`${API_BASE}/field-mappings`);
  return handleResponse<{ mappings: FieldMapping[]; total: number }>(res);
}

export async function fetchModels(): Promise<{ models: ModelConfig[] }> {
  const res = await fetch(`${API_BASE}/models`);
  return handleResponse<{ models: ModelConfig[] }>(res);
}

export async function fetchOcrConfigs(): Promise<{ configs: OcrConfig[] }> {
  const res = await fetch(`${API_BASE}/ocr/configs`);
  return handleResponse<{ configs: OcrConfig[] }>(res);
}

export async function createOcrConfig(data: {
  name: string;
  provider: string;
  api_key?: string;
  base_url?: string;
  model_id?: string;
  is_primary?: boolean;
  enabled?: boolean;
}): Promise<{ id: string }> {
  const res = await fetch(`${API_BASE}/ocr/configs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return handleResponse<{ id: string }>(res);
}

export async function updateOcrConfig(id: string, data: {
  name?: string;
  provider?: string;
  api_key?: string;
  base_url?: string;
  model_id?: string;
  is_primary?: boolean;
  enabled?: boolean;
}): Promise<{ status: string }> {
  const res = await fetch(`${API_BASE}/ocr/configs/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return handleResponse<{ status: string }>(res);
}

export async function deleteOcrConfig(id: string): Promise<void> {
  await fetch(`${API_BASE}/ocr/configs/${id}`, { method: 'DELETE' });
}

export async function testOcrConfig(id: string): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/ocr/configs/${id}/test`, { method: 'POST' });
  return handleResponse<{ success: boolean; message: string }>(res);
}

export async function processOcr(file: File, configId?: string, dpi?: number, pages?: string): Promise<{ success: boolean; data: OcrResult }> {
  const formData = new FormData();
  formData.append('file', file);
  if (configId) formData.append('ocr_config_id', configId);
  if (dpi) formData.append('dpi', dpi.toString());
  if (pages) formData.append('pages', pages);

  const res = await fetch(`${API_BASE}/ocr/process`, {
    method: 'POST',
    body: formData,
  });
  return handleResponse<{ success: boolean; data: OcrResult }>(res);
}

export async function uploadFiles(
  files: File[],
  onProgress?: (percent: number) => void
): Promise<{ success: boolean; files: UploadedFile[] }> {
  const formData = new FormData();
  files.forEach(file => {
    formData.append('files', file);
  });

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.round((event.loaded / event.total) * 100);
        onProgress(percent);
      }
    });

    xhr.addEventListener('load', () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data as { success: boolean; files: UploadedFile[] });
        } else {
          reject(data || { error: '上传失败' });
        }
      } catch (e) {
        reject({ error: '响应解析失败' });
      }
    });

    xhr.addEventListener('error', () => {
      reject({ error: '网络错误，请检查网络连接' });
    });

    xhr.addEventListener('abort', () => {
      reject({ error: '上传已取消' });
    });

    xhr.open('POST', `${API_BASE}/files/upload`);
    xhr.send(formData);
  });
}

export async function fetchUploadedFiles(): Promise<{ files: UploadedFile[] }> {
  const res = await fetch(`${API_BASE}/files`);
  return handleResponse<{ files: UploadedFile[] }>(res);
}

export async function createBatchTask(data: CreateBatchTaskRequest): Promise<{ taskIds: string[] }> {
  const res = await fetch(`${API_BASE}/tasks/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return handleResponse<{ taskIds: string[] }>(res);
}

export async function exportTestStandardExcel(taskId: string): Promise<Blob> {
  const res = await fetch(`${API_BASE}/tasks/${taskId}/export-test-standard`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Export failed' }));
    throw new Error(err.error || err.message || 'Export failed');
  }
  // Excel 文件直接返回 blob
  return res.blob();
}

// ============ 知识库 API ============

export async function fetchKnowledgeStats(): Promise<{
  total: number;
  byType: Record<string, number>;
  standardGrades: Record<string, number>;
  deliveryStatusBlacklist: number;
  fieldAliases: number;
}> {
  const res = await fetch(`${API_BASE}/knowledge/stats`);
  return handleResponse(res);
}

export async function fetchKnowledgeGrades(stdNo: string): Promise<{
  stdNo: string;
  title: string;
  grades: Array<{ grade: string; category: string; note?: string }>;
  count: number;
}> {
  const res = await fetch(`${API_BASE}/knowledge/grades/${encodeURIComponent(stdNo)}`);
  return handleResponse(res);
}

export async function fetchKnowledgeHallucinated(stdNo: string): Promise<{
  stdNo: string;
  title: string;
  hallucinatedGrades: Array<{ grade: string; source: string; reason: string }>;
  count: number;
}> {
  const res = await fetch(`${API_BASE}/knowledge/hallucinated/${encodeURIComponent(stdNo)}`);
  return handleResponse(res);
}

export async function validateGrade(stdNo: string, grade: string): Promise<{
  grade: string;
  normalized: string;
  stdNo: string;
  isValid: boolean;
  isHallucinated: boolean;
  verdict: 'valid' | 'hallucinated' | 'unknown';
}> {
  const res = await fetch(`${API_BASE}/knowledge/validate/${encodeURIComponent(stdNo)}/${encodeURIComponent(grade)}`);
  return handleResponse(res);
}

export async function validateBatchGrades(stdNo: string, grades: string[]): Promise<{
  results: Array<{
    grade: string;
    normalized: string;
    verdict: 'valid' | 'hallucinated' | 'unknown';
  }>;
  stats: { total: number; valid: number; hallucinated: number; unknown: number };
}> {
  const res = await fetch(`${API_BASE}/knowledge/validate-batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stdNo, grades }),
  });
  return handleResponse(res);
}

export async function syncKnowledge(taskId: string): Promise<{
  taskId: string;
  stdNo: string;
  synced: number;
  newGrades: string[];
  message: string;
}> {
  const res = await fetch(`${API_BASE}/knowledge/sync/${taskId}`, {
    method: 'POST',
  });
  return handleResponse(res);
}

export async function reloadKnowledge(): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/knowledge/reload`, { method: 'POST' });
  return handleResponse<{ message: string }>(res);
}

export interface FieldAlias {
  canonical: string;
  aliases: string[];
  category?: string;
  source?: string;
  aliasCount: number;
}

export async function fetchFieldAliases(): Promise<{ aliases: FieldAlias[]; total: number }> {
  const res = await fetch(`${API_BASE}/knowledge/field-aliases`);
  return handleResponse<{ aliases: FieldAlias[]; total: number }>(res);
}

export async function fetchKnowledgeEntries(params?: {
  page?: number;
  pageSize?: number;
  entryType?: string;
  title?: string;
}): Promise<{
  data: any[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}> {
  const searchParams = new URLSearchParams();
  if (params?.page) searchParams.set('page', String(params.page));
  if (params?.pageSize) searchParams.set('pageSize', String(params.pageSize));
  if (params?.entryType) searchParams.set('entryType', params.entryType);
  if (params?.title) searchParams.set('title', params.title);

  const res = await fetch(`${API_BASE}/knowledge?${searchParams.toString()}`);
  const json = await handleResponse<any[]>(res);
  // 知识库条目列表返回的是数组，需要手动构造分页信息
  return {
    data: json,
    pagination: { page: params?.page || 1, pageSize: params?.pageSize || 20, total: json.length, totalPages: 1 },
  };
}

export interface ExtractedImage {
  id: string;
  taskId: string;
  recordId: string | null;
  sourceFileId: string | null;
  imageName: string | null;
  imageCaption: string | null;
  imageDescription: string | null;
  pageNumber: number | null;
  imageIndex: number;
  mimeType: string | null;
  fileSize: number | null;
  imageUrl: string;
  createdAt: string;
}

export async function fetchTaskImages(taskId: string): Promise<{ images: ExtractedImage[] }> {
  const res = await fetch(`${API_BASE}/tasks/${taskId}/images`);
  return handleResponse<{ images: ExtractedImage[] }>(res);
}