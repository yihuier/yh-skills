# yh-skills

Personal collection of reusable AI agent skills (compatible with Claude Code, Codex, Cursor, Antigravity, and any Agent Skills host).

## Quick Install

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
