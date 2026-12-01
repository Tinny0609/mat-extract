# MatExtract 提取任务合并结果类型错误修复文档

> 版本：v1.0 | 日期：2026-06-03
> 用途：Trae 按本文档逐文件修改代码，无需额外分析

---

## 一、问题描述

提取任务在 Model B 完成全部 21 批次后，合并批次结果时报错：

```
errorMessage: "merged[key].includes is not a function"
```

**根因：** `mergeBatchResults` 函数假设每个字段的值都是字符串（`Record<string, string>`），但 LLM 返回的 JSON 中某些字段值是数字（如 `0.035`、`325`）、`null` 或数组。对非字符串值调用 `.includes()` 即报错。

同时，前端 `api/index.ts` 中 `createBatchTask` 和 `createTask` 的返回类型缺少 `error` 属性，导致 `TaskCreate.tsx` 访问 `response?.error` 时 TypeScript 报类型错误。

---

## 二、修改文件清单

| # | 文件路径 | 操作 |
|---|---------|------|
| 1 | `server/src/utils/batch.ts` | 修改 `mergeBatchResults` 函数 |
| 2 | `server/src/services/extractor.ts` | 修改类型签名 `Record<string, string>` → `Record<string, any>` |
| 3 | `client/src/api/index.ts` | 两个函数返回类型增加 `error?` 属性 |

---

## 三、逐文件修改指令

### 文件 1：`server/src/utils/batch.ts` — 替换 `mergeBatchResults` 函数

找到 `mergeBatchResults` 函数整体（约第 25-49 行）：

```typescript
export function mergeBatchResults(results: Record<string, string>[]): Record<string, string> {
  const merged: Record<string, string> = {};
  
  for (const result of results) {
    for (const [key, value] of Object.entries(result)) {
      if (value && value !== '未找到') {
        if (merged[key] && merged[key] !== '未找到' && merged[key] !== value) {
          if (!merged[key].includes(value)) {
            merged[key] = `${merged[key]};${value}`;
          }
        } else {
          merged[key] = value;
        }
      }
    }
  }
  
  return merged;
}
```

替换为：

```typescript
export function mergeBatchResults(results: Record<string, any>[]): Record<string, any> {
  const merged: Record<string, any> = {};
  
  for (const result of results) {
    for (const [key, value] of Object.entries(result)) {
      if (value !== null && value !== undefined && value !== '未找到') {
        const existing = merged[key];
        if (existing && existing !== '未找到' && existing !== value) {
          // 将值统一转为字符串再合并
          const existingStr = String(existing);
          const valueStr = String(value);
          if (!existingStr.includes(valueStr)) {
            merged[key] = `${existingStr};${valueStr}`;
          }
        } else {
          merged[key] = value;
        }
      }
    }
  }
  
  return merged;
}
```

---

### 文件 2：`server/src/services/extractor.ts` — 修改类型签名

将文件中所有 `Record<string, string>` 改为 `Record<string, any>`，涉及以下位置：

**2a.** `extractWithProvider` 返回类型，找到：

```typescript
): Promise<Record<string, string>> {
```

改为：

```typescript
): Promise<Record<string, any>> {
```

**2b.** `compareResults` 函数签名，找到：

```typescript
export async function compareResults(
  providerConfig: ModelConfig,
  resultA: Record<string, string>,
  resultB: Record<string, string>
): Promise<{ diffs: Array<{ field: string; valueA: string; valueB: string; resolution: string; reason: string }>; finalResult: Record<string, string> }> {
```

改为：

```typescript
export async function compareResults(
  providerConfig: ModelConfig,
  resultA: Record<string, any>,
  resultB: Record<string, any>
): Promise<{ diffs: Array<{ field: string; valueA: string; valueB: string; resolution: string; reason: string }>; finalResult: Record<string, any> }> {
```

**2c.** `processBatchesWithRetry` 返回类型，找到：

```typescript
): Promise<Array<{ batchIndex: number; result: Record<string, string> }>> {
```

改为：

```typescript
): Promise<Array<{ batchIndex: number; result: Record<string, any> }>> {
```

**2d.** 函数内的 `results` 变量类型，找到：

```typescript
const results: Array<{ batchIndex: number; result: Record<string, string> }> = [];
```

改为：

```typescript
const results: Array<{ batchIndex: number; result: Record<string, any> }> = [];
```

---

### 文件 3：`client/src/api/index.ts` — 返回类型增加 error 属性

**3a.** 找到 `createTask` 函数签名：

```typescript
export async function createTask(data: CreateTaskRequest): Promise<{ id: string }> {
```

改为：

```typescript
export async function createTask(data: CreateTaskRequest): Promise<{ id: string; error?: string }> {
```

**3b.** 找到 `createBatchTask` 函数签名：

```typescript
export async function createBatchTask(data: CreateBatchTaskRequest): Promise<{ taskIds: string[] }> {
```

改为：

```typescript
export async function createBatchTask(data: CreateBatchTaskRequest): Promise<{ taskIds: string[]; error?: string }> {
```

---

## 四、修改后操作

1. **重启后端**（无需删库，本次未改数据库结构）：
   ```powershell
   cd D:\TRAE\mat-extract\server
   # Ctrl+C 停止当前后端
   npx tsx src/index.ts
   ```

2. **重新创建提取任务**：上传 GB/T 699-2015.pdf，观察：
   - 后端日志不再出现 `merged[key].includes is not a function`
   - Model A 和 Model B 合并完成
   - 比对完成，任务状态变为 `done`
   - 前端任务详情页显示最终提取结果

3. **如果仍报错**：通过 API 查看 `errorMessage` 字段定位新问题

---

## 五、核心改动对照表

| 改动 | 原代码 | 新代码 | 修复的问题 |
|------|--------|--------|-----------|
| mergeBatchResults 值类型 | `Record<string, string>` | `Record<string, any>` | 值可能是数字/null |
| 合并时类型转换 | 直接 `.includes()` | `String(existing).includes(String(value))` | 非字符串无 includes 方法 |
| null/undefined 检查 | `if (value && ...)` | `if (value !== null && value !== undefined && ...)` | 数字 0 被 falsy 过滤 |
| extractor 类型签名 | `Record<string, string>` | `Record<string, any>` | 与 batch.ts 类型一致 |
| 前端 createTask 返回类型 | `{ id: string }` | `{ id: string; error?: string }` | TS 类型错误 |
| 前端 createBatchTask 返回类型 | `{ taskIds: string[] }` | `{ taskIds: string[]; error?: string }` | TS 类型错误 |
