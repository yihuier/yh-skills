# PicList Upload 配置与使用指南

本 Skill 为**零依赖纯 Node.js（>= 20）**实现，全平台支持 **macOS / Linux / Windows**，无需 `npm install`。

## 1. 在 PicList 中开启内置 HTTP Server

1. 打开 **PicList** 客户端。
2. 进入 **PicList 设置 → 设置 Server**（Built-in HTTP Server）。
3. 开启 Server，默认监听端口为 **`36677`**（`http://127.0.0.1:36677`）。
4. 运行健康检查验证：
   ```bash
   node scripts/cli.mjs doctor
   ```
   返回 `"ok": true` 且 `"heartbeat": "alive"` 即表示联通（兼容传统 PicGo：即使没有 `/heartbeat` 接口，只要端口可达也会正常识别）。

---

## 2. 配置文件位置与优先级（可选）

如果本机 PicList 运行在默认 `http://127.0.0.1:36677` 且未设置 Server Key，**无需创建配置文件即可直接使用**。

需要自定义地址、密钥、默认图床或上传传输方式时，按以下优先级自动读取配置：

1. CLI 参数（`--url`、`--key`、`--picbed`、`--config-name`、`--transport`、`--timeout`）
2. 进程环境变量（`PICLIST_URL`、`PICLIST_KEY`、`PICLIST_PICBED`、`PICLIST_CONFIG_NAME`、`PICLIST_TRANSPORT`、`PICLIST_TIMEOUT_MS`）
3. 显式配置文件（`--config <path>` 或 `PICLIST_UPLOAD_CONFIG`）
4. Skill 目录内自包含配置：`<skill-dir>/config.env`（已加入 `.gitignore`）
5. 用户主目录全局配置（推荐，升级 Skill 不会被覆盖）：
   - macOS / Linux：`~/.config/piclist-upload/config.env`
   - Windows：`%USERPROFILE%\.config\piclist-upload\config.env` 或 `%APPDATA%\piclist-upload\config.env`

一键生成模板：
```bash
node scripts/cli.mjs init --global
```

---

## 3. 切换指定图床与命名配置（`picbed` / `configName`）

不传时默认使用 PicList 当前激活的图床配置。需要临时指定到某个图床（如七牛云的某个空间、GitHub、S3 等）时：

```bash
node scripts/cli.mjs upload ./demo.mp4 --picbed qiniu --config-name my-bucket
```

也可以在 `config.env` 中固定：
```env
PICLIST_PICBED=qiniu
PICLIST_CONFIG_NAME=my-bucket
```

> 提示：在 PicList 客户端某个命名配置旁点击「复制 API」时看到的 `?picbed=...&configName=...` 参数名与这里完全一致；也可以直接把带 query 参数的完整 URL 填到 `PICLIST_URL`。

---

## 4. 传输模式：`json` vs `multipart`

- **`auto`（默认）**：
  - 目标为本机回环地址（`127.0.0.1` / `localhost` / `::1`）时，自动使用 `json` 模式（发送 `{"list": ["/abs/path/file"]}`）。本机直接读盘，传大文件（如 `.mp4` 视频）速度快、无内存冗余拷贝。
  - 目标为远程地址时，自动切换 `multipart` 模式（通过 `multipart/form-data` 流式上传二进制内容）。
- **容器 / WSL / 远程场景**：如果 Agent 跑在 Docker 容器或 WSL 中，与宿主机 PicList 路径空间不一致，请显式设置：
  ```env
  PICLIST_TRANSPORT=multipart
  ```
  或命令行传入 `--transport multipart`。

---

## 5. 传非图片资源（`.mp4` / `.pdf` / `.zip` 等）

本 Skill **不限制文件扩展名**。只要你的目标图床（如七牛云、阿里云 OSS、腾讯云 COS、AWS S3、R2、Alist 等）本身允许存放非图片文件，都可以直接上传：

```bash
# 直接上传视频或文档
node scripts/cli.mjs upload ./demo.mp4 ./slides.pdf

# 替换 Markdown 中的图片 + 普通文件链接（如 [演示视频](./demo.mp4)）
node scripts/cli.mjs rewrite ./article.md --include-links --dry-run
node scripts/cli.mjs rewrite ./article.md --include-links
```

> 注意：上传大文件时如网络较慢，可通过 `--timeout 300000` 或 `PICLIST_TIMEOUT_MS=300000` 调大超时时间（默认 120 秒；受 Node.js 内置 `fetch` 默认 `headersTimeout` 限制，单次请求等待响应头最长约 300 秒）。
