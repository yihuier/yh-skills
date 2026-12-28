---
name: wechat-draft
description: Format Markdown articles into WeChat Official Account inline-styled HTML with 6 curated themes, generate local copyable previews, and publish or update drafts in the WeChat Official Account draft box via relay or direct API. Use whenever the user asks to format a Markdown article for WeChat, preview WeChat layout, or push/update an article to the WeChat draft box.
---

# WeChat Draft Publisher (`wechat-draft`)

Turn any Markdown article into WeChat-compatible rich HTML (with 6 curated themes, mobile-safe lists, and non-wrapping syntax-highlighted code blocks) and either preview/copy it locally or push/update it directly in the WeChat Official Account draft box.

## Operating Modes

This skill automatically adapts to what the user has configured:

1. **`preview` (Zero-config default)**: No WeChat credentials or server required. Renders the article into a standalone local HTML preview with a one-click "复制公众号富文本" button so the user can paste directly into the WeChat editor.
2. **`direct` (Local Direct API)**: Uses `WECHAT_APPID` + `WECHAT_APPSECRET` against `api.weixin.qq.com` (`stable_token`). No relay server needed; if WeChat returns `40164` (dynamic IP changed), the CLI extracts the exact IP to add to the Official Account IP whitelist.
3. **`relay` (Recommended for stability & safety)**: Calls a self-hosted `wechat-draft-relay` on a fixed-IP server using `WECHAT_RELAY_URL` + `WECHAT_RELAY_TOKEN`. Keeps `WECHAT_APPSECRET` off the local machine and exposes only draft & material endpoints (no delete/publish/mass-send).

Full setup instructions live in [references/setup-guide.md](references/setup-guide.md). A self-hosted single-file relay bundle lives in [assets/relay/README.md](assets/relay/README.md).

## Preflight & Dependency Check (macOS / Linux / Windows)

Before running the CLI for the first time in a workspace, check dependencies and configuration. All CLI commands use pure Node.js (`>= 20`) and work identically on macOS, Linux, and Windows PowerShell/CMD:

```bash
# 1. Install minimal Node dependencies (markdown-it, sanitize-html, shiki) if scripts/node_modules is missing
npm --prefix "<SKILL_DIR>/scripts" install

# 2. Inspect active mode & config (never prints secrets)
node "<SKILL_DIR>/scripts/cli.mjs" doctor

# 3. (Optional) Initialize a config file from config.env.example
#    --local  -> <SKILL_DIR>/config.env (self-contained inside the skill folder)
#    --global -> ~/.config/wechat-draft/config.env (or %APPDATA%\wechat-draft\config.env on Windows)
node "<SKILL_DIR>/scripts/cli.mjs" init --global
```

- Requires **Node.js >= 20**.
- Config auto-lookup priority: `--config` / `WECHAT_DRAFT_CONFIG` → `<SKILL_DIR>/config.env` → `~/.config/wechat-draft/config.env` → `%APPDATA%\wechat-draft\config.env` (Windows).

## First-Time Onboarding & Configuration Guidance

When `doctor` reports `"mode": "preview"` (no credentials configured yet) **and** the user asks to push directly to the WeChat draft box or asks how to set this up:

1. **Never leave the user empty-handed**: If they already gave you an article, render a local `preview` HTML right away so they can inspect or one-click copy immediately.
2. **Present the 3 modes clearly in plain language and ask which one they prefer**:
   - **`preview` (0 setup)**: Keep using local HTML preview + one-click "复制公众号富文本" button to paste into WeChat editor.
   - **`direct` (no server needed)**: Connect directly from this machine using WeChat `AppID` + `AppSecret`. Works as long as the current IP is in the Official Account IP whitelist (if IP changes and WeChat returns `40164`, the CLI prints the exact new IP to add).
   - **`relay` (most stable & secure, requires a fixed-IP server)**: Deploy the bundled single-file `assets/relay/` (`relay.py` + `docker-compose.yml`) onto their own server. Keeps `AppSecret` off the local machine and never exposes delete/publish/mass-send APIs.
3. **Guide the chosen setup step by step**:
   - **If the user chooses `direct`**:
     1. Run `node "<SKILL_DIR>/scripts/cli.mjs" init --global` (or `--local` if they want `config.env` inside the skill folder).
     2. Instruct them to get `AppID` and `AppSecret` from WeChat Official Account backend (**设置与开发 → 基本配置**) and edit the created `config.env` locally themselves (avoid pasting raw `AppSecret` into chat).
     3. Run `node "<SKILL_DIR>/scripts/cli.mjs" doctor --check-remote`. If `40164` occurs, highlight the extracted IP and guide them to add it to **基本配置 → IP 白名单**, then re-run `doctor --check-remote`.
   - **If the user chooses `relay`**:
     1. Read [assets/relay/README.md](assets/relay/README.md) and walk them through deploying the bundled `assets/relay/relay.py`, `docker-compose.yml`, and `.env.example` to their fixed-IP server.
     2. Help them generate a random `RELAY_TOKEN`, add their server's public IPv4 to WeChat **IP 白名单**, and expose `127.0.0.1:8787` over HTTPS (Caddy, Nginx, or Cloudflare Tunnel).
     3. Run `node "<SKILL_DIR>/scripts/cli.mjs" init --global` (or `--local`), have them fill in `WECHAT_RELAY_URL` and `WECHAT_RELAY_TOKEN`, and verify with `node "<SKILL_DIR>/scripts/cli.mjs" doctor --check-remote`.

## Workflow: Format & Push an Article

Follow this sequence every time:

### Step 1: Collect Inputs & Pick Theme
- Identify the target Markdown file (or save drafted content to a `.md` file first).
- Inspect frontmatter (`title`, `author`, `digest`, `theme`, `cover`, `thumb_media_id`, `media_id`).
- If the user did not specify a theme, use the configured default (`qinghe-note`) or recommend one from [references/themes.md](references/themes.md) (`qinghe-note`, `editorial-column`, `ink-code`, `warm-essay`, `minimal-breath`, `inkstone-essay`).
- Check cover requirements before pushing a **new** draft:
  - WeChat requires either a local cover image (`--cover <path>`) or an existing permanent material ID (`--thumb-media-id <id>`).
  - If the user has no cover file handy and `relay`/`direct` is active, you can list existing cover materials via `node "<SKILL_DIR>/scripts/cli.mjs" materials list` and ask if they want to reuse one, or generate/provide a cover image first.
  - When updating an existing draft (`--media-id <id>`), omitting `--cover` and `--thumb-media-id` automatically preserves the draft's current cover image.

### Step 2: Dry-Run & Visual Preview (Always Before Writing)
Always run a non-destructive preview first:

- In `preview` mode:
  ```bash
  node "<SKILL_DIR>/scripts/cli.mjs" preview "<article.md>" --theme "<theme-id>"
  ```
- In `relay` / `direct` mode:
  ```bash
  node "<SKILL_DIR>/scripts/cli.mjs" push "<article.md>" --dry-run --theme "<theme-id>" [--cover "<cover.jpg>" | --thumb-media-id "<id>"] [--media-id "<draft_id>"]
  ```

Present a concise pre-publish summary to the user:
- Action (`preview only` / `create new draft` / `update existing draft <media_id>`)
- Title, author, digest, word count, and theme
- Cover image source & inline image count (flag any missing local images or non-WeChat external image URLs)
- The generated `previewPath` (render it inline if the host supports HTML preview, or link the file so the user can open and inspect it)

### Step 3: Explicit User Confirmation Gate
**Never push or update a remote WeChat draft without explicit user confirmation.**
- After showing the preview summary, wait for the user to confirm (or adjust theme/title/digest/cover).
- Only after approval, run the actual push:

```bash
node "<SKILL_DIR>/scripts/cli.mjs" push "<article.md>" \
  --theme "<theme-id>" \
  [--cover "<cover.jpg>" | --thumb-media-id "<id>"] \
  [--media-id "<existing_draft_id>"] \
  [--title "<title>"] [--author "<author>"] [--digest "<digest>"] \
  [--upload-remote-images]
```

Report back the returned `media_id`, uploaded image count, and any warnings.

## Useful Utility Commands

```bash
# List all 6 built-in themes
node "<SKILL_DIR>/scripts/cli.mjs" themes

# Output raw WeChat inline HTML (stdout or --out file)
node "<SKILL_DIR>/scripts/cli.mjs" render "<article.md>" --theme qinghe-note --out /tmp/article.html

# List existing drafts in the Official Account
node "<SKILL_DIR>/scripts/cli.mjs" drafts list --count 10

# Inspect a specific draft
node "<SKILL_DIR>/scripts/cli.mjs" drafts get "<media_id>"

# List permanent image materials (to reuse thumb_media_id)
node "<SKILL_DIR>/scripts/cli.mjs" materials list --type image --count 20

# Check remote relay/WeChat connectivity
node "<SKILL_DIR>/scripts/cli.mjs" doctor --check-remote
```

## Safety & Privacy Rules

- **Never print secrets**: Do not echo, log, or paste `WECHAT_RELAY_TOKEN`, `WECHAT_APPSECRET`, or raw `.env` file contents in chat replies.
- **No destructive operations**: This skill intentionally does **not** expose draft deletion, article publishing, or mass-send APIs. Final publication always happens manually inside the WeChat Official Account backend.
- **Verify on failure**: If a remote push times out or fails with an uncertain network error, check `drafts list` before retrying to avoid creating duplicate drafts.
- **Keep secrets out of Git & share packages**: Store credentials in `~/.config/wechat-draft/config.env` (or `%APPDATA%\wechat-draft\config.env` on Windows) for upgrade safety, or `<SKILL_DIR>/config.env` for self-contained local use (ignored by `.gitignore`). Never zip `<SKILL_DIR>/config.env` or `node_modules/` when sharing the skill.
