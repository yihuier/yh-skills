import { escapeHtml } from './themes/shared.mjs'

export function buildPreviewHtml({
  title,
  digest,
  author,
  themeName,
  themeId,
  articleHtml,
  wordCount,
  imageCount,
}) {
  const safeTitle = escapeHtml(title || '微信公众号预览')
  const safeDigest = escapeHtml(digest || '')
  const safeAuthor = escapeHtml(author || '')
  const safeTheme = escapeHtml(`${themeName} (${themeId})`)

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} - 公众号排版预览</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px 64px;
      background: #f3f4f6;
      color: #1f2937;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    }
    .toolbar {
      max-width: 720px;
      margin: 0 auto 18px;
      padding: 14px 18px;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04);
    }
    .meta {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    .meta-title {
      font-size: 16px;
      font-weight: 650;
      color: #111827;
      word-break: break-word;
    }
    .meta-sub {
      font-size: 12px;
      color: #6b7280;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .btn {
      appearance: none;
      border: 1px solid #d1d5db;
      background: #ffffff;
      color: #1f2937;
      padding: 8px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }
    .btn:hover { background: #f9fafb; }
    .btn-primary {
      background: #07c160;
      border-color: #07c160;
      color: #ffffff;
    }
    .btn-primary:hover { background: #06ad56; }
    .phone-frame {
      width: 100%;
      max-width: 430px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 18px;
      padding: 20px 20px 32px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
      transition: max-width 0.18s ease;
    }
    .phone-frame.wide { max-width: 720px; padding: 24px 36px 40px; }
    .mp-header {
      padding-bottom: 14px;
      margin-bottom: 8px;
      border-bottom: 1px solid #f1f5f9;
    }
    .mp-title {
      margin: 0 0 8px;
      font-size: 22px;
      font-weight: 600;
      line-height: 1.4;
      color: #111827;
    }
    .mp-meta {
      font-size: 13px;
      color: #6b7280;
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .mp-digest {
      margin-top: 10px;
      padding: 10px 12px;
      background: #f9fafb;
      border-radius: 8px;
      font-size: 13px;
      line-height: 1.6;
      color: #4b5563;
    }
    .toast {
      position: fixed;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(17, 24, 39, 0.92);
      color: #ffffff;
      padding: 10px 18px;
      border-radius: 999px;
      font-size: 13px;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s ease;
    }
    .toast.show { opacity: 1; }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="meta">
      <div class="meta-title">${safeTitle}</div>
      <div class="meta-sub">主题：${safeTheme} · 约 ${wordCount} 字 · 正文图片 ${imageCount} 张</div>
    </div>
    <div class="actions">
      <button type="button" class="btn" id="toggleWidth">切换宽屏</button>
      <button type="button" class="btn btn-primary" id="copyBtn">复制公众号富文本</button>
    </div>
  </div>

  <main class="phone-frame" id="frame">
    <header class="mp-header">
      <h1 class="mp-title">${safeTitle}</h1>
      <div class="mp-meta">
        ${safeAuthor ? `<span>作者：${safeAuthor}</span>` : ''}
        <span>预览宽度模拟手机端</span>
      </div>
      ${safeDigest ? `<div class="mp-digest">摘要：${safeDigest}</div>` : ''}
    </header>
    <article id="wechat-content">${articleHtml}</article>
  </main>

  <div class="toast" id="toast">已复制富文本，直接去公众号后台粘贴即可</div>

  <script>
    const frame = document.getElementById('frame');
    const toggleBtn = document.getElementById('toggleWidth');
    const copyBtn = document.getElementById('copyBtn');
    const contentEl = document.getElementById('wechat-content');
    const toast = document.getElementById('toast');

    function showToast(msg) {
      toast.textContent = msg;
      toast.classList.add('show');
      clearTimeout(showToast._timer);
      showToast._timer = setTimeout(() => toast.classList.remove('show'), 2200);
    }

    toggleBtn.addEventListener('click', () => {
      const wide = frame.classList.toggle('wide');
      toggleBtn.textContent = wide ? '切换手机宽' : '切换宽屏';
    });

    copyBtn.addEventListener('click', async () => {
      const html = contentEl.innerHTML;
      const text = contentEl.innerText;
      try {
        if (navigator.clipboard && window.ClipboardItem) {
          await navigator.clipboard.write([
            new ClipboardItem({
              'text/html': new Blob([html], { type: 'text/html' }),
              'text/plain': new Blob([text], { type: 'text/plain' }),
            }),
          ]);
          showToast('已复制富文本，直接去公众号后台粘贴即可');
          return;
        }
      } catch (err) {
        // Fallback to Selection copy below
      }
      const range = document.createRange();
      range.selectNodeContents(contentEl);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      const ok = document.execCommand('copy');
      selection.removeAllRanges();
      showToast(ok ? '已复制富文本，直接去公众号后台粘贴即可' : '复制失败，请手动选中正文复制');
    });
  </script>
</body>
</html>
`
}
