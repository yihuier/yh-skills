---
title: 用 Agent 把 Markdown 一键排成公众号草稿
author: 示例作者
digest: 从 Markdown 写作、主题排版、本地预览到推送微信公众号草稿箱的一体化演示。
theme: qinghe-note
---

# 用 Agent 把 Markdown 一键排成公众号草稿

以前写完一篇 Markdown 文章，想发到微信公众号通常要折腾好几步：找排版网站粘贴、一张张传图、微调代码块换行、再手动复制到后台草稿箱。

现在，把排版规则和发布接口收进同一个 Skill 后，**整套流程可以一次走完**。

## 为什么这套方案对公众号更友好

微信公众号编辑器对外部 CSS 和复杂 DOM 很不宽容，这套渲染器针对常见踩坑做了专门处理：

1. **列表不走原生 `ul/ol`**：改用嵌套 `section` 和自定义编号，避免进编辑器后缩进错位。
2. **代码块横向不折行**：用 `shiki` 做语法高亮，并在移动端保留横向滚动，代码不会糊成一团。
3. **无网页交互残余**：去掉网页版“复制代码”按钮和无用脚本，HTML 更干净、体积更小。

> 好工具的标准很简单：不打断写作，也不让你在发文章前反复做机械复制粘贴。

## 三种运行模式对比

| 模式 | 需要服务器 | 适用场景 | 交付物 |
| --- | --- | --- | --- |
| `preview` | 不需要 | 零配置体验排版 | 本地预览页（自带一键复制富文本） |
| `direct` | 不需要 | 本机直连微信 API | 直接写入草稿箱（遇 `40164` 自动提示加白名单 IP） |
| `relay` | 需要固定 IP | 最稳定、密钥隔离 | 通过自建中转写入/更新草稿箱 |

## 一段带高亮的示例代码

```bash
# 1. 本地生成预览（默认 qinghe-note 主题）
node scripts/cli.mjs preview assets/sample.md --theme qinghe-note

# 2. 先演练确认，再推送到公众号草稿箱
node scripts/cli.mjs push assets/sample.md --dry-run
```

---

如果你更喜欢书卷感或极简风，可以试试切换成 `editorial-column`、`ink-code`、`warm-essay`、`minimal-breath` 或 `inkstone-essay` 主题。
