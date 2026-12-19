import { buildLocalizedPath, normalizeLocaleTag } from "@openrin/i18n/routing";
import { sanitizeNoticeHtml } from "./sanitize-notice-html.ts";

export { sanitizeNoticeHtml };

export type EntryNoticeVariableKey =
  | "site.name"
  | "site.url"
  | "site.description"
  | "post.title"
  | "post.url"
  | "post.author"
  | "post.publishedAt"
  | "post.updatedAt";

export interface EntryNoticeTemplateContext {
  readonly siteName: string;
  readonly siteUrl: string;
  readonly siteDescription: string;
  readonly postTitle: string;
  readonly postUrl: string;
  readonly postAuthor: string;
  readonly postPublishedAt: string;
  readonly postUpdatedAt: string;
}

export interface EntryNoticeVariableMeta {
  readonly key: EntryNoticeVariableKey;
  readonly token: `{${EntryNoticeVariableKey}}`;
}

export const ENTRY_NOTICE_VARIABLES: readonly EntryNoticeVariableMeta[] = [
  { key: "site.name", token: "{site.name}" },
  { key: "site.url", token: "{site.url}" },
  { key: "site.description", token: "{site.description}" },
  { key: "post.title", token: "{post.title}" },
  { key: "post.url", token: "{post.url}" },
  { key: "post.author", token: "{post.author}" },
  { key: "post.publishedAt", token: "{post.publishedAt}" },
  { key: "post.updatedAt", token: "{post.updatedAt}" },
] as const;

const VAR_TOKEN_RE = /\{\{\s*([a-zA-Z][a-zA-Z0-9.]*)\s*\}\}|\{\s*([a-zA-Z][a-zA-Z0-9.]*)\s*\}/g;
const RAW_HTML_TAG_RE =
  /<\s*(?:!doctype|html|div|section|footer|nav|header|main|article|aside|p|span|a|img|svg|style|script|iframe|object|embed|applet|noscript|template|foreignobject|textarea|form|meta|link|base|ul|ol|li|table|thead|tbody|tr|th|td|dl|dt|dd|blockquote|pre|code|strong|em|b|i|small|sup|sub|h[1-6]|br|hr|figure|figcaption)\b/i;
const SAFE_LINK_HREF_RE = /^(?:https?:\/\/|\/(?!\/)|mailto:)/i;

export function hasRawHtmlNoticeTemplate(template: string): boolean {
  return RAW_HTML_TAG_RE.test(template);
}

export function maskNoticePlaceholders(template: string): {
  masked: string;
  prefix: string;
  placeholders: string[];
} {
  let prefix: string;
  do {
    prefix = `__RIN_NOTICE_PH_${crypto.randomUUID().replace(/-/g, "")}_`;
  } while (template.includes(prefix));
  const placeholders: string[] = [];
  const masked = template.replace(VAR_TOKEN_RE, (match) => {
    const idx = placeholders.push(match) - 1;
    return `${prefix}${idx}__`;
  });
  return { masked, prefix, placeholders };
}

export function restoreNoticePlaceholders(
  html: string,
  prefix: string,
  placeholders: readonly string[],
): string {
  if (placeholders.length === 0) return html;
  const restoreRe = new RegExp(`${prefix}(\\d+)__`, "g");
  return html.replace(restoreRe, (_, idxStr: string) => {
    const idx = Number(idxStr);
    return placeholders[idx] ?? "";
  });
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatNoticeDate(value: string | null | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  const isoPrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoPrefix?.[1]) return isoPrefix[1];
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

export function buildEntryCanonicalUrl(options: {
  origin: string;
  slug: string;
  type: "post" | "page";
  locale?: string;
  defaultLocale?: string;
}): string {
  const cleanOrigin = options.origin.replace(/\/+$/, "");
  const encodedSlug = encodeURIComponent(options.slug);
  const basePath = options.type === "page" ? `/${encodedSlug}` : `/post/${encodedSlug}`;
  const locale = normalizeLocaleTag(options.locale);
  const defaultLocale = normalizeLocaleTag(options.defaultLocale);
  const localizedPath =
    locale && defaultLocale ? buildLocalizedPath(basePath, locale, defaultLocale) : basePath;
  return `${cleanOrigin}${localizedPath}`;
}

function resolveVariableMap(ctx: EntryNoticeTemplateContext): Record<EntryNoticeVariableKey, string> {
  return {
    "site.name": ctx.siteName,
    "site.url": ctx.siteUrl,
    "site.description": ctx.siteDescription,
    "post.title": ctx.postTitle,
    "post.url": ctx.postUrl,
    "post.author": ctx.postAuthor,
    "post.publishedAt": ctx.postPublishedAt,
    "post.updatedAt": ctx.postUpdatedAt,
  };
}

function expandRaw(input: string, values: Readonly<Record<string, string>>): string {
  return input.replace(VAR_TOKEN_RE, (match, dbl?: string, sgl?: string) => {
    const key = dbl ?? sgl ?? "";
    return Object.prototype.hasOwnProperty.call(values, key) ? values[key]! : match;
  });
}

export function substituteNoticeVariables(
  template: string,
  context: EntryNoticeTemplateContext,
): string {
  const values = resolveVariableMap(context);
  return template.replace(VAR_TOKEN_RE, (match, dbl?: string, sgl?: string) => {
    const key = dbl ?? sgl ?? "";
    return Object.prototype.hasOwnProperty.call(values, key)
      ? escapeHtml(values[key as EntryNoticeVariableKey])
      : match;
  });
}

function renderInlineMarkdown(text: string, values: Readonly<Record<string, string>>): string {
  const tokens: string[] = [];
  const stash = (html: string): string => `\u0000RIN${tokens.push(html) - 1}\u0000`;

  let out = text.replace(
    /\[([^[\]\r\n]+)\]\(([^\s()<>]+)\)/g,
    (match, label: string, rawHref: string) => {
      const resolvedHref = expandRaw(rawHref, values).trim();
      if (!SAFE_LINK_HREF_RE.test(resolvedHref)) return match;
      const safeLabel = escapeHtml(expandRaw(label, values));
      return stash(`<a href="${escapeHtml(resolvedHref)}" rel="noopener noreferrer">${safeLabel}</a>`);
    },
  );
  out = out.replace(VAR_TOKEN_RE, (match, dbl?: string, sgl?: string) => {
    const key = dbl ?? sgl ?? "";
    return Object.prototype.hasOwnProperty.call(values, key) ? stash(escapeHtml(values[key]!)) : match;
  });
  out = escapeHtml(out)
    .replace(/`([^`\r\n]+)`/g, (_, code: string) => stash(`<code>${code}</code>`))
    .replace(/\*\*([^*\r\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^\s*\r\n](?:[^*\r\n]*[^\s*\r\n])?)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/\r?\n/g, "<br>");
  return out.replace(/\u0000RIN(\d+)\u0000/g, (_, idx: string) => tokens[Number(idx)] ?? "");
}

export function renderEntryNoticeHtml(template: string, context: EntryNoticeTemplateContext): string {
  const trimmed = template.trim();
  if (!trimmed) return "";
  if (hasRawHtmlNoticeTemplate(trimmed)) {
    return sanitizeNoticeHtml(substituteNoticeVariables(trimmed, context));
  }
  const values = resolveVariableMap(context);
  return trimmed
    .split(/\r?\n[ \t]*\r?\n+/)
    .map((paragraph) => `<p>${renderInlineMarkdown(paragraph.trim(), values)}</p>`)
    .join("\n");
}
