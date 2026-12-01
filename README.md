# @trae/mat-extract (材料标准数据提取系统)

> 工业标准文档智能提取系统，支持钢材、铝合金、试验方法等多种标准类型的数据提取。

## 功能特性

- **多标准类型支持**
  - 钢材产品标准数据提取
  - 铝合金标准数据提取（化学成分 + 性能指标）
  - 试验方法标准数据提取（12 个维度）
  - 知识库管理

- **多种文件格式支持**
  - PDF 文档（文本提取 + OCR）
  - 图片（PNG、JPG、JPEG、TIFF）
  - Markdown 文本（支持关联图片）
  - ZIP 压缩包（图片资源）

- **AI 驱动提取**
  - 多模型比对提取
  - LLM 模型管理
  - 提示词模板配置
  - 字段配置管理

- **数据导出**
  - Excel 多 Sheet 导出
  - 数据转置与格式优化
  - 知识库同步

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React 18 + Vite + Ant Design |
| 后端 | Fastify + TypeScript |
| 数据库 | SQLite + drizzle-orm |
| AI | DeepSeek / 通义千问 / Ollama 等 |

## 项目结构

```
mat-extract/
├── client/                   # React 前端
│   ├── src/
│   │   ├── api/             # API 调用层
│   │   ├── components/      # 通用组件
│   │   ├── pages/          # 页面组件
│   │   ├── types/          # 类型定义
│   │   └── utils/          # 工具函数
│   └── package.json
│
└── server/                  # Fastify 后端
    ├── src/
    │   ├── db/             # 数据库（schema + seed）
    │   ├── routes/         # API 路由
    │   ├── services/       # 业务逻辑
    │   ├── types/          # 类型定义
    │   └── utils/          # 工具函数
    ├── data/               # 数据库文件
    └── package.json
```

## 快速开始

### 1. 安装依赖

```bash
# 后端
cd mat-extract/server
npm install

# 前端
cd mat-extract/client
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env` 并配置：

```env
# LLM 配置
DEEPSEEK_PROVIDER=deepseek
DEEPSEEK_API_KEY=your-deepseek-api-key
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1
DEEPSEEK_MODEL=deepseek-v4-pro

# OCR 配置
OCR_PROVIDER=paddleocr
OCR_API_KEY=your-ocr-key

# 服务端口
PORT=3001
```

### 3. 初始化数据库

```bash
cd mat-extract/server

# 推送 Schema 到数据库
npm run db:push

# 初始化种子数据
npm run db:seed              # 通用材料标准
npm run db:seed-aluminum     # 铝合金标准
npm run db:seed-test-standard  # 试验方法标准
npm run db:seed-knowledge   # 知识库
```

### 4. 启动服务

```bash
# 方式一：一键启动
cd mat-extract
start.bat

# 方式二：分别启动
cd mat-extract/server && npm run dev    # 后端 3001
cd mat-extract/client && npm run dev    # 前端 5174
```

访问 http://localhost:5174

### 5. 登录与账号

系统默认启用登录鉴权，所有 `/api/*` 接口（除登录/登出外）都需要认证。

- **首次启动**：若库中还没有管理员，会按 `server/.env` 的 `ADMIN_USERNAME` / `ADMIN_PASSWORD` 创建管理员；未配置密码时自动生成随机密码，打印在启动日志并写入 `server/data/.admin-initial.txt`。
- **首次登录**：会被强制要求修改密码；修改成功后该初始密码文件自动删除。
- **会话**：服务端 `sessions` 表 + HttpOnly Cookie（`mx_session`），默认 12 小时，可用 `SESSION_TTL_HOURS` 调整；禁用用户或重置密码会立即失效其在线会话。
- **用户管理**：管理员登录后左侧菜单出现「用户管理」，可新建用户、改角色、禁用/启用、重置密码、删除。
- **机器通道**：在 `server/.env` 配置 `API_KEYS`（逗号分隔）后，脚本可直接带请求头调用：

```bash
curl -H "X-API-Key: <你的KEY>" http://localhost:3001/api/tasks
```

鉴权相关环境变量：

```bash
ADMIN_USERNAME=admin
ADMIN_PASSWORD=            # 留空则自动生成随机密码
SESSION_TTL_HOURS=12
API_KEYS=                  # 逗号分隔，留空关闭机器通道
COOKIE_SECURE=0            # HTTPS 部署时设为 1
```

## 常用命令

```bash
# 开发
npm run dev              # 启动开发服务器
npm run build            # 构建生产版本

# 数据库
npm run db:generate       # 生成迁移文件
npm run db:migrate        # 执行迁移
npm run db:push          # 快速同步 Schema（开发用）

# 代码格式
npm run format            # Prettier 格式化

# 测试
npm run test:p0          # P0 级测试
```

## API 接口

详见 [docs/API.md](docs/API.md)

## 数据库 Schema

| 表 | 说明 |
|---|------|
| extraction_tasks | 提取任务 |
| extraction_results | 提取结果 |
| model_configs | LLM 模型配置 |
| prompt_templates | 提示词模板 |
| field_configs | 字段配置 |
| knowledge_entries | 知识库条目 |
| uploaded_files | 上传文件 |

## 端口分配

| 服务 | 端口 |
|------|------|
| 前端 | 5174 |
| 后端 | 3001 |

## 贡献指南

1. 提交代码前运行 `npm run format`
2. 确保 TypeScript 编译无错误 `npx tsc --noEmit`
3. 提交信息符合 Conventional Commits 规范

## 许可证

MIT
