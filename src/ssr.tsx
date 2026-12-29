/** @jsxImportSource @openrin/jsx */
import { resolveEffectiveTimeZone } from "@openrin/contracts/lite";
import { normalizeLocaleTag } from "@openrin/i18n/routing";
import { RawHtml } from "@openrin/jsx";
import { sanitizeRenderedHtml } from "@openrin/markdown/browser";
import { defineSsrPlugin, type SsrRegistryService } from "@openrin/plugin-kernel/ssr";
import {
  buildEntryCanonicalUrl,
  formatNoticeDate,
  hasRawHtmlNoticeTemplate,
  renderEntryNoticeHtml,
} from "./lib/render-notice.ts";
import {
  DEFAULT_ENTRY_NOTICE_CONFIG,
  ENTRY_NOTICE_EXTRAS_KEY,
  ENTRY_NOTICE_SETTING_KEY,
  type EntryNoticeConfig,
  hasEntryNoticeConfigShape,
  normalizeEntryNoticeConfig,
  parseEntryNoticeConfigJson,
} from "./lib/types.ts";

interface SsrEntryShape {
  readonly slug?: string;
  readonly type?: string;
  readonly path?: string;
  readonly title?: string;
  readonly isProtected?: boolean;
  readonly publishedAt?: string | null;
  readonly updatedAt?: string;
  readonly author?: {
    readonly displayName?: string;
    readonly username?: string;
  };
}

interface SsrSiteShape {
  readonly siteName?: string;
  readonly siteDescription?: string;
  readonly locale?: string;
  readonly defaultLocale?: string;
  readonly timezone?: string;
  readonly entryNotice?: unknown;
}

function resolveNoticeConfigFromSlot(
  model: Record<string, unknown>,
  site: SsrSiteShape,
  pluginConfig: Record<string, unknown>,
): EntryNoticeConfig {
  const extras =
    model.extras && typeof model.extras === "object"
      ? (model.extras as Record<string, unknown>)
      : undefined;

  const candidates = [
    extras?.[ENTRY_NOTICE_EXTRAS_KEY],
    model[ENTRY_NOTICE_EXTRAS_KEY],
    site.entryNotice,
    pluginConfig,
  ];
  for (const candidate of candidates) {
    if (hasEntryNoticeConfigShape(candidate)) {
      return normalizeEntryNoticeConfig(candidate);
    }
  }
  return DEFAULT_ENTRY_NOTICE_CONFIG;
}

export const entryNoticeSsrPlugin = defineSsrPlugin({
  id: "entry-notice",
  inject: ["ssr"],
  apply(ctx) {
    const ssr = ctx.require("ssr") as SsrRegistryService;

    ctx.onDispose(
      ssr.extendPageBatch("entry", ({ db }) => ({
        statements: [
          db
            .prepare("SELECT value_json FROM site_settings WHERE key = ? LIMIT 1")
            .bind(ENTRY_NOTICE_SETTING_KEY),
        ],
        parse(results, state) {
          const row = results[0]?.results?.[0] as { value_json?: string } | undefined;
          const extras =
            state.extras && typeof state.extras === "object"
              ? (state.extras as Record<string, unknown>)
              : {};
          extras[ENTRY_NOTICE_EXTRAS_KEY] = parseEntryNoticeConfigJson(row?.value_json);
          state.extras = extras;
        },
      })),
    );

    ctx.onDispose(
      ssr.addSlot(
        "entry:after-prose",
        ({ mode, url, site, model, config }) => {
          if (mode !== "entry") return null;

          const entry = model.entry as SsrEntryShape | undefined;
          if (!entry || typeof entry.slug !== "string" || entry.isProtected) return null;

          const siteView = site as SsrSiteShape;
          const noticeConfig = resolveNoticeConfigFromSlot(model, siteView, config);
          const entryType: "post" | "page" = entry.type === "page" ? "page" : "post";
          const enabled =
            entryType === "page" ? noticeConfig.enabledOnPages : noticeConfig.enabledOnPosts;
          if (!enabled || !noticeConfig.template.trim()) return null;

          const postUrl = buildEntryCanonicalUrl({
            origin: url.origin,
            slug: entry.slug,
            type: entryType,
            path: entry.path,
            locale: siteView.locale,
            defaultLocale: siteView.defaultLocale,
          });

          const effectiveLocale =
            normalizeLocaleTag(siteView.defaultLocale) ??
            normalizeLocaleTag(siteView.locale) ??
            "en";
          const timeZone = resolveEffectiveTimeZone(siteView.timezone, effectiveLocale);
          const publishedAt = formatNoticeDate(entry.publishedAt ?? entry.updatedAt, timeZone);
          const updatedAt = formatNoticeDate(entry.updatedAt ?? entry.publishedAt, timeZone);
          const rawRenderedHtml = renderEntryNoticeHtml(noticeConfig.template, {
            siteName: typeof siteView.siteName === "string" ? siteView.siteName : "",
            siteUrl: url.origin,
            siteDescription:
              typeof siteView.siteDescription === "string" ? siteView.siteDescription : "",
            postTitle: typeof entry.title === "string" ? entry.title : "",
            postUrl,
            postAuthor: entry.author?.displayName ?? entry.author?.username ?? "",
            postPublishedAt: publishedAt,
            postUpdatedAt: updatedAt,
          });

          if (!rawRenderedHtml) return null;
          // Use @openrin/markdown/browser's synchronous sanitizeRenderedHtml because
          // ssr.addSlot handlers must return synchronously, whereas
          // @openrin/markdown/edge's sanitizeRenderedHtmlRewriter is async.
          const safeHtml = hasRawHtmlNoticeTemplate(noticeConfig.template)
            ? sanitizeRenderedHtml(rawRenderedHtml, { allowStyleBlocks: true })
            : rawRenderedHtml;

          return (
            <aside class="rin-entry-notice" data-rin-entry-notice="">
              <RawHtml html={safeHtml} />
            </aside>
          );
        },
        { order: 50 },
      ),
    );
  },
});

export default entryNoticeSsrPlugin;
