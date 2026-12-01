# API 接口文档

> mat-extract 材料标准数据提取系统 API

## 基础信息

- **Base URL**: `http://localhost:3001`
- **Content-Type**: `application/json`
- **认证**: 无（当前版本）

## 响应格式

### 成功响应

```json
{
  "success": true,
  "data": { ... }
}
```

### 错误响应

```json
{
  "success": false,
  "error": "ERROR_CODE",
  "message": "错误描述"
}
```

---

## 任务管理

### 创建任务（文本模式）

```
POST /api/tasks
```

**请求体**:

```json
{
  "title": "任务标题",
  "input_text": "待提取的文本内容",
  "model_a_id": "模型A配置ID",
  "model_b_id": "模型B配置ID",
  "model_c_id": "模型C配置ID",
  "prompt_template_id": "提示词模板ID",
  "field_config_id": "字段配置ID",
  "batch_size": 10,
  "std_type": "material | test_method"
}
```

**响应**:

```json
{
  "id": "任务ID"
}
```

### 创建批量任务（文件模式）

```
POST /api/tasks/batch
```

**请求体**:

```json
{
  "name": "批量任务名称",
  "fileIds": ["文件ID1", "文件ID2"],
  "modelAId": "模型A配置ID",
  "modelBId": "模型B配置ID",
  "modelCId": "模型C配置ID",
  "fieldConfigId": "字段配置ID",
  "promptTemplateId": "提示词模板ID",
  "stdType": "material | test_method"
}
```

**响应**:

```json
{
  "taskIds": ["任务ID1", "任务ID2"]
}
```

### 获取任务详情

```
GET /api/tasks/:id
```

**响应**:

```json
{
  "task": {
    "id": "任务ID",
    "title": "任务标题",
    "status": "pending | extracting | comparing | done | error",
    "stdType": "material | test_method",
    "progressStage": "extracting_a | extracting_b | comparing | completed",
    "progressCurrent": 2,
    "progressTotal": 3,
    "mergedResult": "JSON字符串",
    "errorMessage": "错误信息",
    "createdAt": "2026-06-25T10:00:00Z"
  },
  "results": [
    {
      "id": "结果ID",
      "sourceModel": "model_a | model_b | model_c",
      "resultJson": "JSON字符串",
      "tokenUsage": 1500
    }
  ]
}
```

### 获取任务列表

```
GET /api/tasks
```

**查询参数**:

- `page`: 页码（默认 1）
- `pageSize`: 每页数量（默认 20）
- `status`: 状态过滤

**响应**:

```json
{
  "tasks": [...],
  "total": 100,
  "page": 1,
  "pageSize": 20
}
```

### 重试任务

```
POST /api/tasks/:id/retry
```

**响应**:

```json
{
  "success": true
}
```

### 删除任务

```
DELETE /api/tasks/:id
```

**响应**:

```json
{
  "success": true
}
```

---

## 文件管理

### 上传文件

```
POST /api/files/upload
Content-Type: multipart/form-data
```

**表单字段**:

- `file`: 文件（PDF、图片、MD、ZIP）

**响应**:

```json
{
  "id": "文件ID",
  "fileName": "文件名.pdf",
  "fileSize": 1024000,
  "filePath": "/uploads/xxx.pdf"
}
```

### 获取文件列表

```
GET /api/files
```

**响应**:

```json
{
  "files": [
    {
      "id": "文件ID",
      "fileName": "文件名.pdf",
      "fileSize": 1024000,
      "createdAt": "2026-06-25T10:00:00Z"
    }
  ]
}
```

### 删除文件

```
DELETE /api/files/:id
```

---

## 数据导出

### 导出任务结果（材料标准）

```
GET /api/tasks/:id/export
```

**响应**: Excel 文件流

### 导出任务结果（试验方法标准）

```
GET /api/tasks/:id/export-test-standard
```

**响应**: Excel 文件流

---

## LLM 模型管理

### 获取模型列表

```
GET /api/models
```

**响应**:

```json
{
  "models": [
    {
      "id": "模型ID",
      "name": "模型名称",
      "provider": "deepseek | qwen | ollama | dashscope | doubao | baidu",
      "modelId": "deepseek-chat",
      "maxTokens": 8192,
      "isDefault": true
    }
  ]
}
```

### 创建模型配置

```
POST /api/models
```

**请求体**:

```json
{
  "name": "模型名称",
  "provider": "deepseek",
  "modelId": "deepseek-chat",
  "apiKey": "sk-xxx",
  "baseUrl": "https://api.deepseek.com/v1",
  "maxTokens": 8192
}
```

### 更新模型配置

```
PUT /api/models/:id
```

### 删除模型配置

```
DELETE /api/models/:id
```

---

## 提示词管理

### 获取提示词模板列表

```
GET /api/prompts
```

**响应**:

```json
{
  "templates": [
    {
      "id": "模板ID",
      "name": "模板名称",
      "systemPrompt": "系统提示词...",
      "userPromptTemplate": "用户提示模板...",
      "currentVersion": "1.0.0"
    }
  ]
}
```

### 创建提示词模板

```
POST /api/prompts
```

**请求体**:

```json
{
  "name": "模板名称",
  "systemPrompt": "系统提示词",
  "userPromptTemplate": "用户提示模板"
}
```

### 更新提示词模板

```
PUT /api/prompts/:id
```

### 删除提示词模板

```
DELETE /api/prompts/:id
```

---

## 字段配置管理

### 获取字段配置列表

```
GET /api/fields
```

**响应**:

```json
{
  "configs": [
    {
      "id": "配置ID",
      "name": "配置名称",
      "fields": "[{...}]",
      "fieldsJson": "[{...}]",
      "categories": "{...}",
      "currentVersion": "1.0.0"
    }
  ]
}
```

### 创建字段配置

```
POST /api/fields
```

**请求体**:

```json
{
  "name": "配置名称",
  "fields": [{ "name": "field1", "label": "字段1", "type": "text", "category": "基础信息" }],
  "categories": { "基础信息": ["field1"] }
}
```

### 更新字段配置

```
PUT /api/fields/:id
```

### 删除字段配置

```
DELETE /api/fields/:id
```

---

## 知识库管理

### 搜索知识库

```
GET /api/knowledge/search?query=关键词
```

**响应**:

```json
{
  "entries": [
    {
      "id": "条目ID",
      "stdNo": "GB/T 699-2015",
      "stdName": "优质碳素结构钢",
      "content": "内容...",
      "category": "钢材"
    }
  ]
}
```

### 获取知识库条目

```
GET /api/knowledge/:id
```

### 创建知识库条目

```
POST /api/knowledge
```

**请求体**:

```json
{
  "stdNo": "标准号",
  "stdName": "标准名称",
  "content": "内容",
  "category": "分类"
}
```

### 更新知识库条目

```
PUT /api/knowledge/:id
```

### 删除知识库条目

```
DELETE /api/knowledge/:id
```

---

## OCR 服务

### 识别图片

```
POST /api/ocr/recognize
Content-Type: multipart/form-data
```

**表单字段**:

- `file`: 图片文件

**响应**:

```json
{
  "text": "识别出的文本",
  "provider": "paddleocr"
}
```

---

## 错误码

| 错误码 | 说明 |
|--------|------|
| `VALIDATION_ERROR` | 参数验证失败 |
| `NOT_FOUND` | 资源不存在 |
| `INTERNAL_ERROR` | 服务器内部错误 |
| `EXTRACTION_FAILED` | 提取任务执行失败 |
| `OCR_FAILED` | OCR 识别失败 |
| `EXPORT_FAILED` | 导出失败 |

---

## 变更历史

| 日期 | 版本 | 变更内容 |
|------|------|---------|
| 2026-06-25 | v1.1 | 新增试验方法标准导出接口 |
| 2026-06-25 | v1.0 | 初始版本 |
