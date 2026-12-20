# @openrin/plugin-entry-notice

Official standalone OpenRin plugin for displaying customizable content, copyright, and attribution notices below posts and/or standalone pages.

## Features

- **Per-Type Visibility Controls**: Independently enable or disable the notice on post detail pages (`enabledOnPosts`) and standalone pages (`enabledOnPages`).
- **Safe Template Variable Engine**: Supports `{var}` and `{{var}}` syntax for `{site.name}`, `{site.url}`, `{site.description}`, `{post.title}`, `{post.url}`, `{post.author}`, `{post.publishedAt}`, and `{post.updatedAt}`, with strict HTML-escaping of every substituted value to prevent XSS.
- **HTML & Markdown Support**: Write custom HTML/inline-CSS cards (matching rich corner-badge attribution layouts) or plain Markdown text. Includes built-in 4-locale (`zh-CN`, `zh-TW`, `en`, `ja`) CC BY-NC-SA 4.0 notice presets styled with `--rin-*` theme tokens for light and dark modes.
- **Zero-Migration Storage & Zero-RTT SSR**: Stores configuration in `site_settings` (`entryNotice.config`), piggybacks on the entry detail page's D1 batch via `ssr.extendPageBatch("entry")`, and renders into the `entry:after-prose` SSR slot.
- **Cohesive Site Settings Card**: Integrates directly into **Admin -> Settings** (`settings:sections`) with clickable cursor-inserting variable pills, one-click default template loading, and a theme-synced `<iframe sandbox="">` live preview.

## Preview

<a href="https://docs.openrin.org/screenshots/plugin-entry-notice-public.webp"><img src="https://docs.openrin.org/screenshots/plugin-entry-notice-public-1440w.webp" alt="Rendered copyright and attribution notice card below article prose" /></a>

<a href="https://docs.openrin.org/screenshots/plugin-entry-notice-admin.webp"><img src="https://docs.openrin.org/screenshots/plugin-entry-notice-admin-1440w.webp" alt="Entry Notice admin template editor with variable pills and live sandboxed preview" /></a>

## Installation

Add to `RIN_PLUGINS` in your OpenRin app deployment environment:

```bash
RIN_PLUGINS="openRin/plugin-entry-notice#main"
```

Deploy and configure under **Admin -> Settings -> Entry Notice**.

## Documentation

- [中文文档](./docs/zh_CN/index.md)
- [English Docs](./docs/en_US/index.md)

## Development

```bash
bun install
bun run check
bun run test
```
