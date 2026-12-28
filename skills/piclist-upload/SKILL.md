---
name: piclist-upload
description: Upload local assets of any type (images, videos like .mp4, audio, PDFs, etc.) via PicList / PicGo built-in HTTP server to get public CDN URLs, or batch-upload local assets referenced in a Markdown file and rewrite them to remote URLs. Use whenever the user asks to upload images/videos/files to their image host / PicList / PicGo, or convert local asset paths in a Markdown article into hosted URLs.
---

# PicList Asset Uploader (`piclist-upload`)

Upload arbitrary local files (images, `.mp4` videos, audio, documents) through a running PicList (or PicGo) built-in HTTP server and optionally rewrite local asset paths inside Markdown documents to the returned public URLs.

- **Zero npm dependencies**: pure Node.js (`>= 20`), works identically on macOS, Linux, and Windows.
- **Zero-config by default**: connects straight to `http://127.0.0.1:36677` when PicList's built-in HTTP server is enabled.
- **No file-type restriction**: supports `.png`, `.jpg`, `.gif`, `.webp`, `.svg`, `.mp4`, `.mov`, `.webm`, `.mp3`, `.pdf`, `.zip`, and any other file your configured uploader accepts.

Detailed configuration (multi-uploader `picbed`/`configName`, remote server `key`, `multipart` transport) lives in [references/setup-guide.md](references/setup-guide.md).

## Preflight & Health Check

Always verify the PicList HTTP server before uploading:

```bash
# Inspect active config & check PicList /heartbeat (read-only, never prints keys)
node "<SKILL_DIR>/scripts/cli.mjs" doctor

# (Optional) Create a config file only if you need custom URL, key, picbed, or configName
#   --global -> ~/.config/piclist-upload/config.env (or %APPDATA%\piclist-upload\config.env on Windows)
#   --local  -> <SKILL_DIR>/config.env
node "<SKILL_DIR>/scripts/cli.mjs" init --global
```

- Requires **Node.js >= 20**.
- Config auto-lookup priority: CLI flags → env vars (`PICLIST_*`) → `--config` / `PICLIST_UPLOAD_CONFIG` → `<SKILL_DIR>/config.env` → `~/.config/piclist-upload/config.env` → `%APPDATA%\piclist-upload\config.env` (Windows).
- If `doctor` reports `reachable: false`, guide the user to launch PicList and enable **Settings → PicList Settings → Set Server** (default port `36677`), then re-run `doctor`.

## Workflow 1: Upload Files Directly (`upload`)

Use when the user wants public URLs for one or more local files (images, `.mp4` videos, documents, etc.).

1. **Pre-check (`--dry-run`)**: validate file existence, sizes, target URL, and transport (`json` for localhost, `multipart` for remote hosts):
   ```bash
   node "<SKILL_DIR>/scripts/cli.mjs" upload "<file1>" ["<file2>" ...] --dry-run [--picbed "<id>"] [--config-name "<name>"]
   ```
2. **Confirm before uploading**: if the user did not already explicitly ask to upload those exact files right now (or if files are large / multiple), show the file list, total sizes, and target uploader (`picbed`/`configName` or PicList active default) and ask for confirmation.
3. **Upload**:
   ```bash
   node "<SKILL_DIR>/scripts/cli.mjs" upload "<file1>" ["<file2>" ...] [--picbed "<id>"] [--config-name "<name>"] [--transport auto|json|multipart]
   ```
4. Return a clean mapping of each local file to its hosted URL (and report any per-file errors without hiding partial successes).

## Workflow 2: Batch-Upload & Rewrite a Markdown File (`rewrite`)

Use when the user wants local asset paths in a Markdown file uploaded to PicList and replaced with public URLs (great for Obsidian archiving, cross-platform publishing, or feeding clean URLs into `wechat-draft`).

1. **Always run `--dry-run` first**:
   ```bash
   node "<SKILL_DIR>/scripts/cli.mjs" rewrite "<article.md>" --dry-run [--include-links] [--assets-dir "<dir>"] [--out "<output.md>"] [--no-frontmatter]
   ```
   - Automatically skips fenced code blocks, inline code, and existing `http://` / `https://` / `data:` URLs.
   - Scans Markdown images (`![]()`), Obsidian embeds (`![[asset.png]]`, `![[demo.mp4]]`), HTML media tags (`<img>`, `<video>`, `<audio>`, `<source>`), YAML frontmatter `cover:` (disable with `--no-frontmatter`), and optionally non-`.md` Markdown links (`--include-links`).
   - Deduplicates repeated references to the same file so each file is uploaded only once.
2. **Present a concise summary & confirm**:
   - Unique local file count, total reference count, file sizes, and target uploader
   - Any missing local files (flag them clearly before proceeding)
   - Whether it will overwrite `<article.md>` in place or write to `--out <output.md>`
3. **Execute after confirmation**:
   ```bash
   node "<SKILL_DIR>/scripts/cli.mjs" rewrite "<article.md>" [--include-links] [--assets-dir "<dir>"] [--out "<output.md>"] [--no-frontmatter] [--picbed "<id>"] [--config-name "<name>"]
   ```
   - Never deletes local source files.
   - By default, if any file fails to upload, the Markdown file is left untouched (pass `--partial` only if the user explicitly wants partial replacements written).

## Combining with `wechat-draft`

When the user wants both permanent CDN links in their Markdown archive **and** a WeChat Official Account draft:
1. Run `piclist-upload rewrite <article.md>` first so the Markdown contains permanent public URLs.
2. Then run `wechat-draft push <article.md> --upload-remote-images` (after dry-run preview & confirmation) to format and mirror the hosted images into WeChat's own material storage.

## Safety & Privacy Rules

- **Never print secrets**: never echo, log, or paste `PICLIST_KEY` or raw `config.env` / PicList `data.json` contents in chat replies.
- **Upload-only surface**: this skill intentionally does **not** expose remote image/file deletion endpoints.
- **Do not blind-retry uncertain uploads**: if an upload times out on a large file (e.g. `.mp4`), check the PicList gallery / target bucket before retrying to avoid duplicate uploads.
- **Keep secrets out of Git**: store custom keys in `~/.config/piclist-upload/config.env` (or `<SKILL_DIR>/config.env`, ignored by `.gitignore`).
