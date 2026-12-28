# yh-skills

Personal collection of reusable AI agent skills (compatible with Claude Code, Codex, Cursor, Antigravity, and any Agent Skills host).

## 一句话让你的 Agent 自动安装（推荐）

不想自己敲命令？直接复制下面这句话发给你的 AI Agent（支持 macOS / Linux / Windows）：

> 帮我安装微信公众号排版与草稿推送 Skill：`npx skills add yihuier/yh-skills --skill wechat-draft`（如果不能用 `npx`，直接从 https://github.com/yihuier/yh-skills 拉取 `skills/wechat-draft` 到当前工具的 skills 目录）。装完后按里面的 `SKILL.md` 帮我装好依赖、检查环境，并用大白话给我介绍有哪几种使用模式，引导我完成配置。

安装 PicList 图床/资源上传 Skill：

> 帮我安装 PicList 资源上传 Skill：`npx skills add yihuier/yh-skills --skill piclist-upload`（如果不能用 `npx`，直接从 https://github.com/yihuier/yh-skills 拉取 `skills/piclist-upload` 到当前工具的 skills 目录）。装完后运行里面的 `doctor` 检查本机 PicList 服务连通性。

## 手动命令行安装

Install a specific skill via `skills` CLI (works on macOS, Linux, and Windows):

```bash
npx skills add yihuier/yh-skills --skill wechat-draft
```

Or install all skills in this repository:

```bash
npx skills add yihuier/yh-skills
```

## Available Skills

| Skill | Description |
| --- | --- |
| [`wechat-draft`](skills/wechat-draft/SKILL.md) | Format Markdown into WeChat Official Account inline-styled HTML with 6 curated themes, local copyable preview (`preview`), direct WeChat API publishing (`direct`), or self-hosted fixed-IP relay publishing (`relay`, bundled in `assets/relay/`). |
| [`piclist-upload`](skills/piclist-upload/SKILL.md) | Zero-dependency Node.js CLI to upload arbitrary local files (images, `.mp4` videos, audio, documents) via PicList / PicGo built-in HTTP server and batch-rewrite local Markdown asset links to public URLs. |

## Repository Structure

Each skill lives in its own directory under `skills/`:

```text
skills/
└── <skill-name>/
    ├── SKILL.md
    ├── config.env.example
    ├── scripts/
    ├── references/
    └── assets/
```

## Conventions

- Name skill directories with lowercase letters, digits, and hyphens (`kebab-case`).
- Keep `SKILL.md` focused on essential workflows and user confirmation gates.
- Put detailed documentation in `references/`.
- Put deterministic or repeated operations in `scripts/`.
- Never commit real credentials (`config.env`, `.env`) or `node_modules/`.
