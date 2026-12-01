# MatExtract 诊断日志 - 编码乱码问题

## 更新时间
2026-06-04 14:30:00

---

## ✅ 已解决问题

### 1. OCR文本编码乱码问题
**根因**：axios默认解析响应时没有正确处理UTF-8编码，导致中文乱码

**修复方案**：在 `server/src/services/ocr.ts` 中，强制使用 `responseType: 'arraybuffer'` 获取原始二进制数据，然后手动转换为UTF-8字符串

```typescript
const resultResponse = await axios.get(resultUrl, {
  responseType: 'arraybuffer',
});
const resultText = Buffer.from(resultResponse.data).toString('utf8');
```

**验证结果**：✅ 数据库中存储的是正确中文

---

## ⚠️ 部分解决 / 待优化

### 1. 通义千问多记录提取
**现象**：通义千问仍只返回1条记录

**已执行的修复**：
1. ✅ 数据库 max_tokens 更新为 16384
2. ✅ seed.ts 中 qwen-plus maxTokens 改为 16384
3. ✅ 强化提示词模板（添加【关键指令】）
4. ✅ extractor.ts 添加 dashscope 系统提示强调

**结果**：通义千问仍然只返回1条记录，但 DeepSeek 返回26条，最终结果正确

**可能原因**：
- 通义千问对多记录提取指令的遵循能力较弱
- 需要更激进的方式强制多记录输出

---

## 📊 最新验证结果 (GB/T 711-2017)

| 项目 | DeepSeek | 通义千问 | 最终结果 |
|------|----------|----------|----------|
| 记录数 | ✅ 26条 | ⚠️ 1条 | ✅ **26条** |
| 中文字段 | ✅ 正确 | ✅ 正确 | ✅ 正确 |

### 牌号列表
08, 08Al, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 20Mn, 25Mn, 30Mn, 35Mn, 40Mn, 45Mn, 50Mn, 55Mn, 60Mn, 65Mn, 70Mn

---

## 📝 结论

1. **编码问题已完全解决** ✅
   - OCR文本乱码已修复
   - 中文字段正确显示

2. **最终提取结果正确** ✅
   - 由于 DeepSeek 能正确提取全部26条记录
   - 最终合并结果完整覆盖所有牌号

3. **通义千问问题待深入优化** ⚠️
   - 当前修复方案对通义千问效果不明显
   - 可能需要更激进的提示词策略或分批调用

---

## 相关文档

- `D:\TRAE\docs\MatExtract-encoding-fix.md`（编码修复方案）
- `D:\TRAE\docs\MatExtract-encoding-optimization.md`（编码优化方案）
