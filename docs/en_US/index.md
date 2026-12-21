# Entry Notice

`entry-notice` (`@openrin/plugin-entry-notice`) is an official standalone OpenRin plugin that renders a customizable copyright, license, or attribution notice below posts and/or standalone pages. It supports both HTML (with inline CSS) and clean Markdown templates, provides 8 HTML-escaped template variables to prevent XSS, and requires zero database migrations.

## Preview

![Rendered copyright and attribution notice card below article prose](/screenshots/plugin-entry-notice-public.webp)

![Entry Notice admin template editor with variable pills and live sandboxed preview](/screenshots/plugin-entry-notice-admin.webp)

## Installation & Configuration

### 1. Install the Plugin

- **One-click in Admin**: Open **Admin → Modules**, find `openRin/plugin-entry-notice` in the community catalog, install, and redeploy;
- **Or via environment variable**:

```bash
RIN_PLUGINS="openRin/plugin-entry-notice#main"
```

### 2. Configure in Admin Settings

After deploying, open **Admin → Settings** (`/admin/settings`) and locate the **Entry Notice** card:

1. Toggle **Show on post detail pages** and/or **Show on standalone pages**;
2. Click **Load default template** for a localized CC BY-NC-SA 4.0 attribution card, or write your own HTML/Markdown;
3. Click any variable pill to insert it at the cursor and check the live light/dark sandboxed preview;
4. Click **Save** to publish immediately and invalidate cached entry pages.

## Supported Template Variables & Example

Both single-brace `{var}` and double-brace `{{var}}` syntax are supported. Every substituted value is strictly HTML-escaped (`&`, `<`, `>`, `"`, `'`) before insertion so untrusted entry metadata cannot inject HTML or break out of attributes.

| Variable | Description |
| --- | --- |
| `{site.name}` | Site name |
| `{site.url}` | Site origin URL (e.g., `https://example.com`) |
| `{site.description}` | Site description |
| `{post.title}` | Entry title |
| `{post.url}` | Canonical entry URL (prefers `entry.path` when set, otherwise `/post/:slug` for posts and `/:slug` for pages, locale-prefixed for non-default locales) |
| `{post.author}` | Author display name |
| `{post.publishedAt}` | Published date (`YYYY-MM-DD` in site timezone) |
| `{post.updatedAt}` | Updated date (`YYYY-MM-DD` in site timezone) |

### Example Template

```html
<div class="rin-entry-notice-card">
  <span class="rin-entry-notice-badge">Notice</span>
  <div class="rin-entry-notice-rows">
    <p><strong>Title:</strong> {post.title}</p>
    <p><strong>Author:</strong> {post.author}</p>
    <p><strong>Published:</strong> {post.publishedAt}</p>
    <p><strong>Permalink:</strong> <a href="{post.url}">{post.url}</a></p>
    <p><strong>License:</strong> Originally published on <a href="{site.url}">{site.name}</a> under CC BY-NC-SA 4.0. Please include attribution and a link back when sharing.</p>
  </div>
</div>
```

<details>
<summary>Developer Reference: Manifest, Single-Batch SSR, XSS Escaping & API</summary>

### Manifest & Capabilities (`rin.plugin.json`)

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

### Rendering & Security Design

- **Zero Extra D1 RTTs**: `src/ssr.tsx` hooks into `ssr.extendPageBatch("entry", ...)` so reading `entryNotice.config` from `site_settings` piggybacks on the entry detail page's single D1 `.batch(...)`, rendering `<aside class="rin-entry-notice" data-rin-entry-notice="">` into the `entry:after-prose` slot.
- **Dual HTML & Markdown Support**: Templates containing HTML tags are sanitized through `sanitizeRenderedHtml` (`@openrin/markdown/browser`) while strictly escaping dynamic variables (allowlisting only `http:`, `https:`, and single-slash relative `/` URLs). Plain-text/Markdown templates render paragraphs, inline code, emphasis, and safe links.
- **Sandboxed Live Preview**: The Admin settings card renders live previews inside an isolated `<iframe sandbox="" :srcdoc="...">` tracking light/dark `--rin-*` theme tokens with scripts blocked.

### HTTP API & Storage

Configuration is stored as JSON in `site_settings` under `entryNotice.config` (`isPublic: false`, zero database migrations):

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
| `PUT /api/v1/admin/entry-notice` | Validates and persists configuration (`template` up to `32,768` chars), bumps `cache.epoch`, and sets `X-Rin-Cache-Scope: full` to refresh cached entry pages. |

</details>
