# AGENTS.md — `@openrin/plugin-entry-notice`

Official standalone content/copyright notice plugin (`rin.plugin.json`, `manifestVersion: 2`, id `entry-notice`) for OpenRin apps: per-post and per-page visibility toggles, XSS-safe `{var}`/`{{var}}` template engine supporting raw HTML and Markdown, zero-migration `site_settings` persistence (`entryNotice.config`), zero-RTT `entry:after-prose` SSR rendering, and an Admin **Settings** card (`settings:sections`) with sandboxed live preview and 4-locale i18n.

## Commands & Layout

- `bun run`: `check` (`tsc --noEmit`), `test` (`bun test`).
- Layout: `rin.plugin.json`, `src/lib/*` (config schema, safe template renderer, 4-locale presets), `src/server.ts` + `src/server/*` (`/v1/admin/entry-notice`, `site_settings` persistence, 4-locale server errors), `src/ssr.tsx` (`extendPageBatch("entry")` + `entry:after-prose` slot), `src/styles.less`, `src/admin.ts` + `src/admin/*` (Vue 3 `settings:sections` card + sandboxed preview builder), `src/i18n/*` (`admin.addLocaleLoader`), `src/__tests__/*`, `docs/zh_CN/` & `docs/en_US/`.

## Branching & Release Governance

- Develop on `main` (`dev` is source-only — never publish `dev` to npm on push).
- Release train: `main` → daily `nightly` (when changed) → `release/X.Y` branch (`alpha` → `rc` → `release`). Features land on `main` only; bugfixes land on `main` first and cherry-pick to active `release/*` when applicable.
- Commits: Conventional (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).

## Issue & PR Fix Protocol

When fixing `#N`:
1. Keep changes strictly localized to this plugin (`src/`, `rin.plugin.json`, `docs/`).
2. Verify with full checks (`bun run check && bun run test`) and concrete evidence.
3. Commit with `Fixes #N`, push `main` (and cherry-pick to active `release/*` if applicable).
4. Comment on `#N` in `en_US` with the fix summary, verification evidence, and commit SHA(s).

## Architecture & Engineering Boundaries

- **Files**: Target `<300` lines per non-test source file. No `.mjs` (`.ts`/`.tsx`/`.js` only).
- **Frameworks & UI**: Vue 3 (`<script setup lang="ts">`, typed `defineProps`/`defineEmits`) + `@openrin/ui` `Rin*` primitives (`RinCheckbox`/`RinTextarea`/`RinButton`/`RinBadge`, zero-CLS `toast`) + `lucide-vue-next` (`:size="N"`, no hand-written `<svg>`). Never add React.
- **Styling**: Pure `.less` (no Tailwind). Use host CSS vars (`var(--rin-*)`) directly — NEVER bare-`@import "@openrin/ui/styles/*.less"` in plugins/themes.
- **I18N**: Plugin-owned translations live inside `src/i18n/` and load lazily via `admin.addLocaleLoader(...)` (with compile-time `AssertExactDictionary` parity checks across `en`, `zh-CN`, `zh-TW`, `ja`).
- **Caching & D1 Consistency**: Use typed `@openrin/server/cache-scope` helpers (`setCacheScope(c, "full")`) and `upsertSiteSettingsWithEpochBump` — never hardcode raw `X-Rin-Cache-Scope` headers.
- **Security & Workers**: Workers-native APIs only; zero `waitUntil`; no Node-only APIs in runtime code. `strict: true`, avoid `any`; validate inputs with `@openrin/contracts/validate`; HTML-escape every substituted template variable value (`&`, `<`, `>`, `"`, `'`); render Admin live previews inside `<iframe sandbox="" :srcdoc="...">`.
- **Docs Sync (Mandatory)**: Update bilingual docs in `docs/zh_CN/index.md` (`# 文章内容声明`) and `docs/en_US/index.md` (`# Entry Notice`) whenever user-facing features, template variables, API routes, or `rin.plugin.json` change. Never leak prerelease version strings into `docs/`.
