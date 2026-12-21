import type { SupportedLocale } from "@openrin/contracts/lite";
import { type EntryNoticeTemplateContext, formatNoticeDate } from "./render-notice.ts";

export const DEFAULT_NOTICE_TEMPLATES: Record<SupportedLocale, string> = {
  "zh-CN": `<div class="rin-entry-notice-card">
  <span class="rin-entry-notice-badge">转载声明</span>
  <div class="rin-entry-notice-rows">
    <p><strong>文章标题：</strong>{post.title}</p>
    <p><strong>文章作者：</strong>{post.author}</p>
    <p><strong>发布时间：</strong>{post.publishedAt}</p>
    <p><strong>原文链接：</strong><a href="{post.url}">{post.url}</a></p>
    <p><strong>版权说明：</strong>本文首发于 <a href="{site.url}">{site.name}</a>，采用 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="license noopener noreferrer">CC BY-NC-SA 4.0</a> 许可协议。转载请注明出处并保留原文链接。</p>
  </div>
</div>`,

  "zh-TW": `<div class="rin-entry-notice-card">
  <span class="rin-entry-notice-badge">轉載聲明</span>
  <div class="rin-entry-notice-rows">
    <p><strong>文章標題：</strong>{post.title}</p>
    <p><strong>文章作者：</strong>{post.author}</p>
    <p><strong>發布時間：</strong>{post.publishedAt}</p>
    <p><strong>原文連結：</strong><a href="{post.url}">{post.url}</a></p>
    <p><strong>版權說明：</strong>本文首發於 <a href="{site.url}">{site.name}</a>，採用 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="license noopener noreferrer">CC BY-NC-SA 4.0</a> 授權條款。轉載請註明出處並保留原文連結。</p>
  </div>
</div>`,

  en: `<div class="rin-entry-notice-card">
  <span class="rin-entry-notice-badge">Notice</span>
  <div class="rin-entry-notice-rows">
    <p><strong>Title:</strong> {post.title}</p>
    <p><strong>Author:</strong> {post.author}</p>
    <p><strong>Published:</strong> {post.publishedAt}</p>
    <p><strong>Permalink:</strong> <a href="{post.url}">{post.url}</a></p>
    <p><strong>License:</strong> Originally published on <a href="{site.url}">{site.name}</a> under <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="license noopener noreferrer">CC BY-NC-SA 4.0</a>. Please include attribution and a link back when sharing.</p>
  </div>
</div>`,

  ja: `<div class="rin-entry-notice-card">
  <span class="rin-entry-notice-badge">転載について</span>
  <div class="rin-entry-notice-rows">
    <p><strong>記事タイトル：</strong>{post.title}</p>
    <p><strong>著者：</strong>{post.author}</p>
    <p><strong>公開日：</strong>{post.publishedAt}</p>
    <p><strong>記事 URL：</strong><a href="{post.url}">{post.url}</a></p>
    <p><strong>ライセンス：</strong>本記事は <a href="{site.url}">{site.name}</a> で公開されており、<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="license noopener noreferrer">CC BY-NC-SA 4.0</a> の下で提供されます。引用・転載の際は出典と元記事リンクをご明記ください。</p>
  </div>
</div>`,
};

export function normalizePresetLocale(locale: string | undefined): SupportedLocale {
  const lower = (locale ?? "").trim().toLowerCase();
  if (lower === "zh-tw" || lower === "zh-hk" || lower.includes("hant")) return "zh-TW";
  if (lower.startsWith("zh")) return "zh-CN";
  if (lower.startsWith("ja")) return "ja";
  return "en";
}

export function getDefaultNoticeTemplate(locale?: string): string {
  return DEFAULT_NOTICE_TEMPLATES[normalizePresetLocale(locale)];
}

const SAMPLE_DEFAULTS: Record<
  SupportedLocale,
  { siteName: string; siteDescription: string; postTitle: string; postAuthor: string }
> = {
  "zh-CN": {
    siteName: "OpenRin 博客",
    siteDescription: "轻量、模块化的边缘博客平台",
    postTitle: "深入理解边缘渲染与静态缓存",
    postAuthor: "站点作者",
  },
  "zh-TW": {
    siteName: "OpenRin 部落格",
    siteDescription: "輕量、模組化的邊緣部落格平台",
    postTitle: "深入理解邊緣渲染與靜態快取",
    postAuthor: "站點作者",
  },
  en: {
    siteName: "OpenRin Blog",
    siteDescription: "A fast, modular edge blogging platform",
    postTitle: "Understanding Edge Rendering and Static Caching",
    postAuthor: "Site Author",
  },
  ja: {
    siteName: "OpenRin ブログ",
    siteDescription: "高速でモジュラーなエッジブログプラットフォーム",
    postTitle: "エッジレンダリングと静的キャッシュの仕組み",
    postAuthor: "サイト著者",
  },
};

export function buildSampleNoticeContext(
  locale: string,
  overrides?: Partial<EntryNoticeTemplateContext>,
  options?: { timezone?: string },
): EntryNoticeTemplateContext {
  const loc = normalizePresetLocale(locale);
  const sample = SAMPLE_DEFAULTS[loc];
  const origin = (overrides?.siteUrl || "https://example.com").replace(/\/+$/, "");
  const today = formatNoticeDate(new Date().toISOString(), options?.timezone ?? "UTC");
  return {
    siteName: overrides?.siteName?.trim() || sample.siteName,
    siteUrl: origin,
    siteDescription: overrides?.siteDescription?.trim() || sample.siteDescription,
    postTitle: overrides?.postTitle?.trim() || sample.postTitle,
    postUrl: overrides?.postUrl?.trim() || `${origin}/post/sample-article`,
    postAuthor: overrides?.postAuthor?.trim() || sample.postAuthor,
    postPublishedAt: overrides?.postPublishedAt?.trim() || today,
    postUpdatedAt: overrides?.postUpdatedAt?.trim() || today,
  };
}
