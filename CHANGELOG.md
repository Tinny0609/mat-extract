# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-06-25

### Added

- **试验方法标准支持**
  - 新增试验方法标准提取服务和详情页
  - 支持 12 个维度的数据提取（基本信息、引用文件、术语定义、仪器设备、试验试剂、试样类型、试验准备、试验步骤、试验结果、参考公式、参考示意图、尺寸名词对照）
  - 新增 `seed-test-standard.ts` 种子脚本
  - 新增 `test-standard-export.ts` 导出接口

- **文件格式支持**
  - 新增 Markdown (.md) 文件格式支持
  - 新增 ZIP 压缩包图片关联功能
  - MD 文件中的图片路径自动关联 ZIP 中的同名图片

- **提示词优化**
  - 所有提示词模板增加"仅从文件中提取"限制
  - 减少模型幻觉填充，提高数据准确性

### Changed

- **API 更新**
  - 任务创建接口新增 `std_type` 参数
  - 批量任务接口支持标准类型选择
  - 任务列表增加标准类型显示

- **前端更新**
  - 任务创建页增加标准类型选择
  - 任务详情页根据类型跳转
  - 文件上传支持 MD 和 ZIP 格式

### Fixed

- 数据库 `extraction_tasks` 表新增 `std_type` 字段
- 添加字段迁移逻辑，确保老库自动升级

---

## [1.0.0] - 2026-06-24

### Added

- **基础功能**
  - 材料标准数据提取系统
  - 多模型比对提取（Model A/B/C）
  - PDF 文本提取
  - PaddleOCR 图片识别
  - Excel 多 Sheet 导出

- **配置管理**
  - LLM 模型配置管理
  - 提示词模板管理
  - 字段配置管理

- **知识库**
  - 知识库条目管理
  - 知识库搜索

- **数据库**
  - SQLite + drizzle-orm
  - 数据库迁移管理
  - 种子数据脚本

---

## 版本说明

- **主版本号 (MAJOR)**: 不兼容的重大 API 变更
- **次版本号 (MINOR)**: 向后兼容的功能新增
- **修订号 (PATCH)**: 向后兼容的问题修复
