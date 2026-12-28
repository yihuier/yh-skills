# WeChat Draft 配置与 3 种模式指南

本 Skill 支持 **macOS / Linux / Windows**（仅依赖 Node.js >= 20）。

## 配置文件位置与优先级

按以下顺序自动查找配置，命中第一个即生效：

1. CLI 参数（`--mode`、`--theme`、`--relay-url` 等）
2. 进程环境变量（`WECHAT_MODE`、`WECHAT_RELAY_URL`、`WECHAT_APPID` 等）
3. 显式指定的配置文件（`--config <path>` 或 `WECHAT_DRAFT_CONFIG`）
4. **Skill 目录内自包含配置**：`<skill-dir>/config.env`（已被 `.gitignore` 忽略，适合单个文件夹随身带走）
5. **用户主目录全局配置**：
   - macOS / Linux：`~/.config/wechat-draft/config.env`（遵循 `XDG_CONFIG_HOME`）
   - Windows：`%USERPROFILE%\.config\wechat-draft\config.env` 或 `%APPDATA%\wechat-draft\config.env`

> **一键生成配置模板（全平台通用）**：
> - 放到用户目录（推荐，升级 Skill 不会被覆盖、分享文件夹时也不会误带密钥）：
>   ```bash
>   node scripts/cli.mjs init --global
>   ```
> - 放到 Skill 目录内（自包含）：
>   ```bash
>   node scripts/cli.mjs init --local
>   ```
>
> **安全提醒**：`config.env` 包含私钥/Token，切勿提交到 Git；如果使用了 `--local`，分享 Skill 给别人时请通过 Git 仓库链接或 `git archive` 分享，不要直接右键压缩整个本地目录。

---

## 模式 1：`preview`（零配置，30 秒上手）

不需要公众号 API 密钥，也不需要云服务器。

```bash
npm --prefix scripts install
node scripts/cli.mjs preview assets/sample.md --theme qinghe-note
```

打开输出的 HTML 预览页，点击顶部绿色 **「复制公众号富文本」** 按钮，去微信公众号后台编辑器 `Cmd+V` / `Ctrl+V` 粘贴即可。

---

## 模式 2：`direct`（本机直连微信 API，零服务器成本）

适合**没有固定 IP 服务器、但想自动推送草稿**的用户，或者 **Agent 本身就跑在固定 IP 云服务器上**的场景。

### 步骤
1. 登录 [微信公众平台](https://mp.weixin.qq.com/) → **设置与开发 → 基本配置**，获取 `AppID` 和 `AppSecret`。
2. 运行初始化命令生成配置文件：
   ```bash
   node scripts/cli.mjs init --global
   ```
   打开生成的 `config.env`，取消注释并填写：
   ```env
   WECHAT_MODE=direct
   WECHAT_APPID=wx你的appid
   WECHAT_APPSECRET=你的appsecret
   WECHAT_DEFAULT_THEME=qinghe-note
   ```
3. 测试连通性：
   ```bash
   node scripts/cli.mjs doctor --check-remote
   ```
4. **关于 IP 白名单（`40164`）**：
   - 微信要求调 `stable_token` 的出口 IP 在公众号后台的「IP 白名单」中（白名单支持填多个 IP）。
   - 如果本机当前出口 IP 不在白名单里，CLI 会自动解析微信报错并提示：`当前出口 IP (x.x.x.x) 不在公众号白名单中`，将该 IP 加进公众号后台白名单后重试即可。
   - 若本机网络经常切换导致 IP 频繁变动，建议升级为下面的 `relay` 模式。

---

## 模式 3：`relay`（自建固定 IP 中转，最稳定且权限隔离）

适合拥有一台固定公网 IP 服务器的用户：
- 固定 IP 永不触发 `40164`；
- `WECHAT_APPSECRET` 只保存在服务器，不落本地；
- 中转服务仅开放草稿箱与素材库接口，代码层面屏蔽删除、发布、群发。

### 步骤
1. 按照本 Skill 自带的 [assets/relay/README.md](../assets/relay/README.md) 在服务器上 3 步部署 `relay.py`。
2. 运行 `node scripts/cli.mjs init --global`（或 `--local`），打开生成的 `config.env` 填写：
   ```env
   WECHAT_MODE=relay
   WECHAT_RELAY_URL=https://你的中转域名
   WECHAT_RELAY_TOKEN=你设置的随机RELAY_TOKEN
   WECHAT_DEFAULT_THEME=qinghe-note
   ```
3. 测试连通性：
   ```bash
   node scripts/cli.mjs doctor --check-remote
   ```

---

## Markdown Frontmatter 支持字段

在文章顶部可选添加 YAML frontmatter，推送时自动生效：

```yaml
---
title: 文章标题
author: 作者名
digest: 一两句话摘要（不写时自动从正文提取前 110 字）
theme: qinghe-note
cover: ./cover.png
# thumb_media_id: 复用已有永久封面图 ID（与 cover 二选一）
# media_id: 填写已有草稿 ID 时自动转为更新草稿
# content_source_url: https://example.com/original
---
```
