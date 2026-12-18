# Entry Notice

`entry-notice` (`@openrin/plugin-entry-notice`, repo `openRin/plugin-entry-notice`) is an official standalone OpenRin plugin that renders a customizable copyright, license, or attribution notice below the body of posts and/or standalone pages. It supports both raw HTML (including inline CSS) and clean Markdown templates, provides 8 built-in template variables with strict HTML-escaping against XSS, and requires zero database migrations.

## Architecture & Directory Layout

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
    ├── server.ts                              # Server entry: registers 4-locale errors & /v1/admin/entry-notice
    ├── ssr.tsx                                # SSR entry: extendPageBatch("entry") & entry:after-prose slot
    ├── admin.ts                               # Admin entry: addLocaleLoader & settings:sections card
    ├── styles.less                            # Default notice card styles using var(--rin-*) tokens
    ├── lib/
    │   ├── types.ts                           # EntryNoticeConfig schema, constants & normalizers
    │   ├── render-notice.ts                   # Variable engine ({var} / {{var}}), HTML-escaping & Markdown render
    │   └── presets.ts                         # Built-in 4-locale default templates & sample preview context
    ├── server/
    │   ├── errors.ts                          # Plugin-local 4-locale server error registry
    │   ├── storage.ts                         # site_settings persistence with atomic cache.epoch bump
    │   └── routes.ts                          # GET / PUT /v1/admin/entry-notice (site:manage + full cache scope)
    ├── admin/
    │   ├── api.ts                             # Admin API client
    │   ├── preview-doc.ts                     # Light/dark-aware isolated iframe srcdoc builder
    │   ├── use-entry-notice.ts                # Settings state, cursor-insertion & preview composable
    │   └── EntryNoticeSettingsSection.vue     # Settings card (toggles, variable pills, preset, editor, sandbox preview)
    └── i18n/
        ├── index.ts                           # Compile-time 4-locale key parity & I18nKeyRegistry augmentation
        ├── admin-async.ts                     # Lazy 4-locale loader for admin.addLocaleLoader
        └── dictionaries/                      # en, zh-CN, zh-TW, ja admin dictionaries
```

## Manifest & Capabilities

| Field | Value |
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

## Supported Template Variables

Both single-brace `{var}` and double-brace `{{var}}` syntax are supported. Every substituted value is HTML-escaped (`&`, `<`, `>`, `"`, `'`) before insertion so untrusted entry metadata (such as a post title containing `<script>`) can never execute as HTML or break out of attributes.

| Variable | Description |
| --- | --- |
| `{site.name}` | Site name |
| `{site.url}` | Site origin URL (e.g. `https://example.com`) |
| `{site.description}` | Site description |
| `{post.title}` | Entry title |
| `{post.url}` | Canonical entry URL (`/post/:slug` for posts, `/:slug` for pages, locale-prefixed for non-default locales) |
| `{post.author}` | Author display name |
| `{post.publishedAt}` | Published date (`YYYY-MM-DD`) |
| `{post.updatedAt}` | Updated date (`YYYY-MM-DD`) |

## Rendering & Security Design

- **Zero Extra D1 RTTs**: `src/ssr.tsx` hooks into `ssr.extendPageBatch("entry", ...)` so reading `entryNotice.config` from `site_settings` piggybacks on the entry detail page's single D1 `.batch(...)`, then renders `<aside class="rin-entry-notice" data-rin-entry-notice="">` into the `entry:after-prose` slot.
- **Dual HTML & Markdown Support**: Templates containing HTML tags keep their custom structure/styling while strictly escaping interpolated variable values. Plain-text/Markdown templates render paragraphs, line breaks, inline code, emphasis, and safe links (`https:`, `http:`, `/`, `mailto:`), blocking unsafe URI schemes such as `javascript:`.
- **Sandboxed Live Preview**: The Admin settings card renders live previews inside an isolated `<iframe sandbox="" :srcdoc="...">` that dynamically tracks the Admin console's light and dark `--rin-*` theme tokens while blocking script execution.

## HTTP API & Storage

Configuration is stored as JSON in the standard OpenRin `site_settings` table under key `entryNotice.config` — zero database migrations required:

```json
{
  "enabledOnPosts": true,
  "enabledOnPages": false,
  "template": "<div class=\"rin-entry-notice-card\">...</div>"
}
```

Admin routes are mounted at `/api/v1/admin/entry-notice` and protected by `requirePermission("site:manage")`:

| Method & Path | Description |
| --- | --- |
| `GET /api/v1/admin/entry-notice` | Returns the current notice configuration (or defaults when unset). |
| `PUT /api/v1/admin/entry-notice` | Validates and persists configuration (`template` up to 32,768 characters), bumps `cache.epoch`, and sets `X-Rin-Cache-Scope: full` to refresh cached entry pages. |

## Installation & Configuration

1. Add the repository to `RIN_PLUGINS` in your OpenRin deployment environment (or install via Community Plugins):

```bash
RIN_PLUGINS="openRin/plugin-entry-notice#main"
```

2. Redeploy and open **Admin -> Settings** (`/settings`), then locate the **Entry Notice** card:
   - Toggle **Show on post detail pages** and/or **Show on standalone pages**;
   - Click **Load default template** for a ready-to-use localized CC BY-NC-SA 4.0 attribution card, or author your own HTML/Markdown template;
   - Click any variable pill to insert it at the cursor and verify the live sandboxed preview;
   - Click **Save** to publish changes and invalidate cached entry pages.
