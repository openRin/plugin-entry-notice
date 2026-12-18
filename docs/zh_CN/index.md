# 文章内容声明

`entry-notice`（包名 `@openrin/plugin-entry-notice`，仓库 `openRin/plugin-entry-notice`）是 OpenRin 官方独立插件，用于在文章详情页和/或独立页面正文末尾渲染可自定义的版权、转载或内容声明。插件支持原生 HTML（含内联 CSS 样式）与简洁 Markdown 两种模板格式，提供 8 个内置模板变量插值（所有变量值均严格 HTML 转义以防 XSS），无需任何数据库迁移即可直接使用。

## 架构与目录结构

```text
plugin-entry-notice/
├── rin.plugin.json
├── package.json
├── README.md
├── AGENTS.md
├── docs/
│   ├── zh_CN/index.md
│   └── en_US/index.md
└── src/
    ├── server.ts                              # 服务端入口：注册 4 语言错误并挂载 /v1/admin/entry-notice
    ├── ssr.tsx                                # SSR 入口：extendPageBatch("entry") 与 entry:after-prose 插槽
    ├── admin.ts                               # 管理端入口：addLocaleLoader 与 settings:sections 卡片
    ├── styles.less                            # 消费 var(--rin-*) 令牌的默认声明卡片样式
    ├── lib/
    │   ├── types.ts                           # EntryNoticeConfig Schema、常量与规范化工具
    │   ├── render-notice.ts                   # 变量替换引擎（{var} / {{var}}）、HTML 转义与 Markdown 渲染
    │   └── presets.ts                         # 4 语言默认声明模板与预览示例数据
    ├── server/
    │   ├── errors.ts                          # 插件本地 4 语言服务端错误注册
    │   ├── storage.ts                         # 基于 site_settings 的配置读写与 cache.epoch 递增
    │   └── routes.ts                          # GET / PUT /v1/admin/entry-notice（site:manage 鉴权 + full 缓存失效）
    ├── admin/
    │   ├── api.ts                             # 管理端 API 客户端
    │   ├── preview-doc.ts                     # 适配浅色/深色主题的隔离 iframe srcdoc 构建器
    │   ├── use-entry-notice.ts                # 设置表单状态、变量插入与预览 Composable
    │   └── EntryNoticeSettingsSection.vue     # 站点设置页卡片（双开关、变量胶囊、默认模板、编辑器与实时沙箱预览）
    └── i18n/
        ├── index.ts                           # 编译期 4 语言键一致性校验与 I18nKeyRegistry 扩展
        ├── admin-async.ts                     # 按需异步语言包加载器
        └── dictionaries/                      # en / zh-CN / zh-TW / ja 管理端翻译
```

## 清单与能力声明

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

## 支持的模板变量

模板中同时支持单大括号 `{var}` 与双大括号 `{{var}}` 语法。所有变量值在替换前都会经过严格 HTML 转义（`&`、`<`、`>`、`"`、`'`），防止文章标题或作者名中的特殊字符引发 XSS 注入。

| 变量 | 说明 |
| --- | --- |
| `{site.name}` | 站点名称 |
| `{site.url}` | 站点根地址（例如 `https://example.com`） |
| `{site.description}` | 站点描述 |
| `{post.title}` | 文章或页面标题 |
| `{post.url}` | 文章或页面规范链接（文章为 `/post/:slug`，页面为 `/:slug`，非默认语言自动带语言前缀） |
| `{post.author}` | 作者显示名称 |
| `{post.publishedAt}` | 发布日期（`YYYY-MM-DD`） |
| `{post.updatedAt}` | 更新日期（`YYYY-MM-DD`） |

## 渲染与安全机制

- **单次 D1 Batch 零额外延迟**：`src/ssr.tsx` 通过 `ssr.extendPageBatch("entry", ...)` 将 `site_settings` 中 `entryNotice.config` 的读取合并到文章详情页原有的单次 D1 `batch` 中，再注入到 `entry:after-prose` SSR 插槽（输出 `<aside class="rin-entry-notice" data-rin-entry-notice="">`）。
- **HTML 与 Markdown 双模式**：模板包含 HTML 标签时保留自定义结构与样式并对变量值执行 HTML 转义；纯文本/Markdown 模板自动分段并渲染安全链接、粗体、斜体与行内代码，同时拒绝 `javascript:` 等危险协议。
- **管理后台隔离预览**：后台设置页卡片中的实时预览运行在 `<iframe sandbox="" :srcdoc="...">` 沙箱内，自动同步后台浅色/深色主题令牌，且完全禁止脚本执行。

## HTTP API 与数据存储

配置以 JSON 形式保存在标准 OpenRin `site_settings` 表的 `entryNotice.config` 键中，无需数据库迁移：

```json
{
  "enabledOnPosts": true,
  "enabledOnPages": false,
  "template": "<div class=\"rin-entry-notice-card\">...</div>"
}
```

管理端接口挂载在 `/api/v1/admin/entry-notice`，要求 `site:manage` 权限：

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/v1/admin/entry-notice` | 读取当前内容声明配置（未配置时返回默认值）。 |
| `PUT /api/v1/admin/entry-notice` | 校验并保存配置（`template` 最长 32768 字符），递增 `cache.epoch` 并设置 `X-Rin-Cache-Scope: full` 以刷新缓存的详情页。 |

## 安装与配置

1. 在站点部署环境变量 `RIN_PLUGINS` 中引入本仓库（或在后台社区插件页面安装）：

```bash
RIN_PLUGINS="openRin/plugin-entry-notice#main"
```

2. 重新部署后进入管理后台 **站点设置**（`/settings`），找到 **文章内容声明** 卡片：
   - 按需勾选 **在文章详情页显示** 和/或 **在页面详情页显示**；
   - 点击 **填入默认模板** 快速启用内置的多语言 CC BY-NC-SA 4.0 转载声明卡片，或编写自定义 HTML / Markdown；
   - 点击任意变量胶囊即可在光标位置插入变量，并在下方实时预览效果；
   - 点击 **保存声明** 立即生效。
