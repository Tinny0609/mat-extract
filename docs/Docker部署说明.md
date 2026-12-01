# mat-extract Docker 部署说明

本文档适用于把 mat-extract 部署到 Linux 服务器（单容器方案）。

---

## 一、方案说明

单个 Docker 容器同时承载前端与后端：

| 组件 | 说明 |
|------|------|
| 前端 | 构建后的静态文件，由后端 `@fastify/static` 托管，支持 SPA 路由回退 |
| 后端 | Node 20 + Fastify，监听 `0.0.0.0:3001` |
| 数据库 | SQLite 单文件，挂载宿主机目录持久化 |
| OCR | 使用云端 OCR（PaddleOCR 云 / qwen-vl）；本地 OCR 通道在容器内不可用 |
| LLM | 全部走云端 API，容器只需能访问外网 |

镜像大小约 **457 MB**，导出 tar 约 **450 MB**。

---

## 二、部署包内容

```
mat-extract-deploy/
├─ mat-extract-image.tar      Docker 镜像（docker load 导入）
├─ docker-compose.yml         编排文件（使用现成镜像，无需源码）
├─ server.env                 运行配置（含全部 API Key，DB_PATH 已适配容器）
├─ data/
│  └─ mat-extract.db          现有数据库快照
└─ uploads/                   上传文件目录
```

> `server.env`、`data/` 都属于敏感数据，不要提交到任何代码仓库。

---

## 三、服务器前提

| 项 | 要求 |
|----|------|
| 系统 | Linux（x86_64），内核 3.10+ |
| Docker | 20.10+，含 `docker compose` 插件（`docker compose version` 可验证） |
| 内存 | ≥ 4 GB（启动时需载入 3.2 GB 数据库） |
| 磁盘 | ≥ 10 GB 可用 |
| 网络 | 能访问各 LLM / OCR 云服务 |

安装 Docker（CentOS / Ubuntu 通用，使用国内源）：

```bash
curl -fsSL https://get.docker.com | bash -s -- --mirror Aliyun
systemctl enable --now docker
docker compose version
```

---

## 四、部署步骤

### 1. 上传部署包

```bash
# 本地执行，约 3.7 GB，建议先压缩减少传输量
tar -czf mat-extract-deploy.tar.gz mat-extract-deploy/
scp mat-extract-deploy.tar.gz user@<服务器IP>:/opt/

# 服务器执行
cd /opt && tar -xzf mat-extract-deploy.tar.gz && cd mat-extract-deploy
```

### 2. 导入镜像

```bash
docker load -i mat-extract-image.tar
docker images | grep mat-extract      # 应看到 mat-extract:latest
```

### 3. 保护配置文件

```bash
chmod 600 server.env
chmod 700 data
```

### 4. 检查配置

打开 `server.env`，确认以下三项：

```ini
PORT=3001
DB_PATH=/app/server/data/mat-extract.db
COOKIE_SECURE=0        # 使用 HTTPS 时改为 1
```

其余为 LLM / OCR 的 Key，保持原样即可。

### 5. 启动

```bash
docker compose up -d
docker compose ps                      # STATUS 应为 Up (healthy)
docker compose logs -f --tail 50
```

日志出现以下内容即为启动成功：

```
数据库表结构初始化完成
知识库服务初始化完成
Server running on http://0.0.0.0:3001
```

### 6. 验证

```bash
curl -I http://127.0.0.1:3001/         # 返回 200
curl -i http://127.0.0.1:3001/api/auth/me   # 返回 401（未登录，属正常）
```

浏览器访问 `http://<服务器IP>:3001`，使用**原有数据库中的账号密码**登录。

---

## 五、开放外网访问

### 方式一：直接暴露端口

在云厂商安全组 / 防火墙放行 `3001`：

```bash
firewall-cmd --add-port=3001/tcp --permanent && firewall-cmd --reload   # CentOS
ufw allow 3001/tcp                                                     # Ubuntu
```

> 该方式为明文 HTTP，仅建议内网或临时演示使用。

### 方式二：Nginx 反向代理 + HTTPS（推荐）

```nginx
server {
    listen 80;
    server_name your-domain.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name your-domain.com;

    ssl_certificate     /etc/nginx/cert/fullchain.pem;
    ssl_certificate_key /etc/nginx/cert/privkey.pem;

    client_max_body_size 500m;          # 与后端上传限制保持一致

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 600s;        # 提取任务耗时长，需放大超时
        proxy_send_timeout 600s;
    }
}
```

启用 HTTPS 后，把 `server.env` 中的 `COOKIE_SECURE` 改为 `1` 并重启：

```bash
docker compose up -d --force-recreate
```

---

## 六、日常运维

### 查看状态与日志

```bash
docker compose ps
docker compose logs -f --tail 100
docker stats mat-extract
```

### 停止 / 启动 / 重启

```bash
docker compose stop
docker compose start
docker compose restart
```

### 备份数据库

SQLite 使用 WAL 模式，**不要直接 copy 正在写入的 .db 文件**，用以下方式之一：

```bash
# 方式一：容器内做一致性备份（推荐，无需停机）
docker compose exec mat-extract sh -c \
  'node -e "const D=require(\"better-sqlite3\");const d=new D(\"/app/server/data/mat-extract.db\");d.exec(\"VACUUM INTO \\\"/app/server/data/backup-$(date +%Y%m%d).db\\\"\");d.close()"'

# 方式二：先停服再拷贝
docker compose stop && cp data/mat-extract.db data/mat-extract.db.$(date +%Y%m%d) && docker compose start
```

建议配合 crontab 每日执行，并清理 7 天前的备份文件。

### 升级镜像

```bash
docker load -i mat-extract-image-新版本.tar
docker compose up -d --force-recreate
docker image prune -f
```

数据在宿主机 `data/` 目录，升级不会丢失。

---

## 七、常见问题

| 现象 | 原因与处理 |
|------|-----------|
| 容器启动即退出，日志报 `Cannot find module 'xxx'` | 该依赖被误归类到 devDependencies，需在 `server/package.json` 中移到 dependencies 后重新构建镜像 |
| 容器 `Up` 但状态 `unhealthy` | 检查 `data/` 权限；容器内需可读写 `/app/server/data` |
| 页面空白，控制台 404 `/assets/index-xxx.js` | 前端静态文件未打进镜像，确认构建产物 `client/dist` 已复制到 `/app/client/dist` |
| 登录后刷新即掉登录态 | HTTPS 环境下未设置 `COOKIE_SECURE=1` |
| 首次启动不知道管理员密码 | 若数据库为空且 `ADMIN_PASSWORD` 留空，随机密码写入 `server/data/.admin-initial.txt` 并打印在启动日志 |
| 上传大文件失败 413 | Nginx 的 `client_max_body_size` 太小，调至 500m |
| 任务长时间运行后被中断 | Nginx `proxy_read_timeout` 默认 60s 太短，调至 600s |
| 本地 OCR 报错「本地OCR服务不可用」 | 容器内无 ImageMagick 与本地 OCR 服务，改用云 OCR 通道 |
| 时区不对 | 已在 compose 中设置 `TZ=Asia/Shanghai`，若仍不对检查宿主机时区 |
| 磁盘被占满 | `data/page-images`、`server/uploads` 会累积文件，需定期清理 |

---

## 八、构建镜像（可选）

仅在需要自行修改代码并重新构建时使用。构建所需文件已包含在仓库根目录：`Dockerfile`、`.dockerignore`、`docker-compose.yml`。

```bash
git clone https://github.com/Tinny0609/mat-extract.git
cd mat-extract
docker build -t mat-extract:latest .
```

`Dockerfile` 已内置国内网络适配：

- Debian apt 源切换为 `https://mirrors.aliyun.com`，并关闭 apt 的 TLS 校验（当前网络存在证书链干扰）
- npm 源切换为 `https://registry.npmmirror.com`
- 基础镜像 `node:20-bookworm-slim`，若 Docker Hub 不可达，可先 `docker pull docker.m.daocloud.io/library/node:20-bookworm-slim` 再 `docker tag` 为官方名称

---

## 九、安全检查清单

- [ ] `server.env` 权限为 `600`，未进入任何代码仓库
- [ ] 云厂商安全组仅放行必要端口（建议只放 80/443）
- [ ] 使用 HTTPS 并已设置 `COOKIE_SECURE=1`
- [ ] 修改默认管理员密码，为演示/外部用户分配受限账号
- [ ] 已配置数据库定时备份并验证过可恢复
- [ ] 已评估 LLM Key 被外部用户调用带来的额度消耗