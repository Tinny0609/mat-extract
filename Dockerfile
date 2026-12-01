# mat-extract 生产镜像（多阶段构建）
# 阶段 1：构建前后端
FROM node:20-bookworm-slim AS builder

# 国内网络加速：Debian 源（HTTPS，80 端口常被封）与 npm 源
ARG APT_MIRROR=https://mirrors.aliyun.com
ARG NPM_REGISTRY=https://registry.npmmirror.com

RUN sed -i "s|http://deb.debian.org|${APT_MIRROR}|g" /etc/apt/sources.list.d/debian.sources \
    && apt-get -o Acquire::https::Verify-Peer=false -o Acquire::https::Verify-Host=false update \
    && apt-get -o Acquire::https::Verify-Peer=false -o Acquire::https::Verify-Host=false install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 先复制锁文件，利用 Docker 层缓存
COPY server/package*.json ./server/
COPY client/package*.json ./client/
RUN npm config set registry ${NPM_REGISTRY} \
    && cd server && npm ci --no-audit --no-fund \
    && cd ../client && npm ci --no-audit --no-fund

COPY server ./server
COPY client ./client

RUN cd server && npm run build \
    && cd ../client && npm run build \
    && cd ../server && npm prune --omit=dev


# 阶段 2：运行时镜像
FROM node:20-bookworm-slim AS runner

ENV NODE_ENV=production \
    PORT=3001 \
    TZ=Asia/Shanghai

# Node 自带 Mozilla CA 证书链，出网调用 LLM 接口无需额外安装 ca-certificates
WORKDIR /app

# 后端（含生产依赖与编译产物）
COPY --from=builder /app/server ./server
# 前端构建产物（由后端静态托管）
COPY --from=builder /app/client/dist ./client/dist

# 运行期数据目录（数据库/分页图/上传文件），由 volume 挂载
RUN mkdir -p /app/server/data /app/server/uploads

WORKDIR /app/server

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:3001/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/index.js"]