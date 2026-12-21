# 文章内容声明

`entry-notice`（`@openrin/plugin-entry-notice`）是 OpenRin 官方独立插件，用于在文章详情页和/或独立页面正文末尾渲染可自定义的版权、转载或内容声明。支持原生 HTML（含内联 CSS）与简洁 Markdown 两种模板格式，内置 8 个自动转义防 XSS 的模板变量，无需任何数据库迁移。

## 界面预览

![文章正文末尾渲染的转载与版权声明卡片效果](/screenshots/plugin-entry-notice-public.webp)

![文章内容声明后台模板编辑器、变量快捷胶囊与实时沙箱预览](/screenshots/plugin-entry-notice-admin.webp)

## 安装与配置

### 1. 安装插件

- **管理后台一键安装**：前往 **管理后台 → 模块** 的社区插件列表，点击安装 `openRin/plugin-entry-notice` 并触发部署；
- **或通过环境变量安装**：

```bash
RIN_PLUGINS="openRin/plugin-entry-notice#main"
```

### 2. 在后台设置声明

部署后前往 **管理后台 → 站点设置**（`/admin/settings`），找到 **文章内容声明** 卡片：

1. 按需勾选 **在文章详情页显示** 和/或 **在页面详情页显示**；
2. 点击 **填入默认模板** 一键加载内置多语言 CC BY-NC-SA 4.0 转载声明卡片，或编写自定义 HTML / Markdown；
3. 点击任意变量胶囊在光标位置插入变量，在下方沙箱预览框中确认亮/暗主题效果；
4. 点击 **保存声明** 立即生效并自动刷新边缘缓存。

## 支持的模板变量与示例

模板同时支持单大括号 `{var}` 与双大括号 `{{var}}` 语法。所有动态变量值在替换前均经过严格 HTML 转义（`&`、`<`、`>`、`"`、`'`），防止标题或作者名中的特殊字符引发 XSS。

| 变量 | 说明 |
| --- | --- |
| `{site.name}` | 站点名称 |
| `{site.url}` | 站点根地址（例如 `https://example.com`） |
| `{site.description}` | 站点描述 |
| `{post.title}` | 文章或页面标题 |
| `{post.url}` | 文章或页面规范链接（优先使用 `entry.path`，否则文章为 `/post/:slug`、页面为 `/:slug`，非默认语言自动带语言前缀） |
| `{post.author}` | 作者显示名称 |
| `{post.publishedAt}` | 发布日期（按站点时区格式化为 `YYYY-MM-DD`） |
| `{post.updatedAt}` | 更新日期（按站点时区格式化为 `YYYY-MM-DD`） |

### 示例模板

```html
<div class="rin-entry-notice-card">
  <span class="rin-entry-notice-badge">转载声明</span>
  <div class="rin-entry-notice-rows">
    <p><strong>文章标题：</strong>{post.title}</p>
    <p><strong>文章作者：</strong>{post.author}</p>
    <p><strong>发布时间：</strong>{post.publishedAt}</p>
    <p><strong>原文链接：</strong><a href="{post.url}">{post.url}</a></p>
    <p><strong>版权说明：</strong>本文首发于 <a href="{site.url}">{site.name}</a>，采用 CC BY-NC-SA 4.0 许可协议。转载请注明出处并保留原文链接。</p>
  </div>
</div>
```

<details>
<summary>开发者参考：清单、单次 D1 Batch 渲染、XSS 防护与 API</summary>

### 清单与能力声明（`rin.plugin.json`）

| 字段 | 值 |
| --- | --- |
| `manifestVersion` | `2` |
| `id` | `entry-notice` |
| `kind` | `plugin` |
| `author` | `openRin` |
| `defaultEnabled` | `true` |
| `server` | `./src/server.ts` |
| `ssr` | `./src/ssr.tsx` |
| `admin` | `./src/admin.ts` |
| `styles` | `./src/styles.less` |
| `serverCapabilities.routes` | `["/v1/admin/entry-notice"]` |

### 渲染与安全机制

- **单次 D1 Batch 零额外延迟**：`src/ssr.tsx` 通过 `ssr.extendPageBatch("entry", ...)` 将 `site_settings` 中 `entryNotice.config` 的读取合并到详情页原有的单次 D1 `batch` 中，再注入 `entry:after-prose` SSR 插槽（输出 `<aside class="rin-entry-notice" data-rin-entry-notice="">`）。
- **HTML 与 Markdown 双模式**：模板包含 HTML 标签时经 `sanitizeRenderedHtml`（`@openrin/markdown/browser`）净化并严格对动态变量执行 HTML 转义（动态 URL 仅允许 `http:`、`https:` 与站内相对路径 `/`）；纯文本/Markdown 模式自动渲染段落、行内代码、强调与安全链接。
- **管理后台隔离预览**：后台实时预览运行在 `<iframe sandbox="" :srcdoc="...">` 沙箱内，自动同步亮/暗主题令牌并禁止脚本执行。

### HTTP API 与数据存储

配置以 JSON 存储在标准 `site_settings` 表的 `entryNotice.config` 键中（`isPublic: false`，无需数据库迁移）：

```json
{
  "enabledOnPosts": true,
  "enabledOnPages": false,
  "template": "<div class=\"rin-entry-notice-card\">...</div>"
}
```

管理端接口挂载于 `/api/v1/admin/entry-notice`，要求 `site:manage` 权限：

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/v1/admin/entry-notice` | 读取当前内容声明配置（未配置时返回默认值）。 |
| `PUT /api/v1/admin/entry-notice` | 校验并保存配置（`template` 最长 `32768` 字符），递增 `cache.epoch` 并设置 `X-Rin-Cache-Scope: full` 以刷新缓存的详情页。 |

</details>
