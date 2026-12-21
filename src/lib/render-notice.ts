import { buildLocalizedPath, normalizeLocaleTag } from "@openrin/i18n/routing";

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
  /<\s*(?:!doctype|html|div|section|footer|nav|header|main|article|aside|p|span|a|img|svg|style|script|iframe|object|embed|applet|noscript|template|foreignobject|textarea|form|button|meta|link|base|ul|ol|li|table|thead|tbody|tr|th|td|dl|dt|dd|blockquote|pre|code|strong|em|b|i|small|sup|sub|h[1-6]|br|hr|figure|figcaption)\b/i;
const SAFE_LINK_HREF_RE = /^(?:https?:\/\/|\/(?!\/)|mailto:)/i;
const UNSAFE_URL_SCHEME_RE = /^(?:javascript|vbscript|data):/i;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const NAIVE_DATETIME_RE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;
const MAX_DATE_FORMATTERS = 32;
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function getDateFormatter(timeZone: string): Intl.DateTimeFormat | null {
  const key = timeZone.trim() || "UTC";
  const cached = dateFormatters.get(key);
  if (cached) return cached;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: key,
    });
  } catch {
    return key === "UTC" ? null : getDateFormatter("UTC");
  }
  if (dateFormatters.size >= MAX_DATE_FORMATTERS) {
    const oldest = dateFormatters.keys().next().value;
    if (oldest !== undefined) dateFormatters.delete(oldest);
  }
  dateFormatters.set(key, formatter);
  return formatter;
}

export function hasRawHtmlNoticeTemplate(template: string): boolean {
  return RAW_HTML_TAG_RE.test(template);
}

function stripWhitespaceAndControlChars(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) continue;
    const ch = raw[i];
    if (ch && code > 0x7f && /\s/.test(ch)) continue;
    out += ch ?? "";
  }
  return out;
}

function safeDynamicUrl(raw: string): string {
  const trimmed = raw.trim();
  const compact = stripWhitespaceAndControlChars(trimmed);
  if (!compact || UNSAFE_URL_SCHEME_RE.test(compact)) return "";
  if (compact.startsWith("/") && !compact.startsWith("//")) return trimmed;
  try {
    const parsed = new URL(compact);
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      !parsed.username &&
      !parsed.password
    ) {
      return trimmed;
    }
  } catch {
    return "";
  }
  return "";
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatNoticeDate(value: string | null | undefined, timeZone = "UTC"): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (DATE_ONLY_RE.test(trimmed)) return trimmed;
  const normalized = NAIVE_DATETIME_RE.test(trimmed) ? `${trimmed.replace(" ", "T")}Z` : trimmed;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return "";
  const formatter = getDateFormatter(timeZone);
  if (!formatter) return parsed.toISOString().slice(0, 10);
  let year = "";
  let month = "";
  let day = "";
  for (const part of formatter.formatToParts(parsed)) {
    if (part.type === "year") year = part.value;
    else if (part.type === "month") month = part.value;
    else if (part.type === "day") day = part.value;
  }
  return year && month && day ? `${year}-${month}-${day}` : parsed.toISOString().slice(0, 10);
}

function normalizeEntryPath(rawPath: string | undefined): string | null {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  const pathOnly = trimmed.split(/[?#]/, 1)[0] ?? "";
  const segments = pathOnly.split("/").filter(Boolean);
  if (segments.length === 0) return null;
  const encoded = segments.map((segment) => {
    try {
      return encodeURIComponent(decodeURIComponent(segment));
    } catch {
      return encodeURIComponent(segment);
    }
  });
  return `/${encoded.join("/")}`;
}

export function buildEntryCanonicalUrl(options: {
  origin: string;
  slug: string;
  type: "post" | "page";
  path?: string;
  locale?: string;
  defaultLocale?: string;
}): string {
  const cleanOrigin = options.origin.replace(/\/+$/, "");
  const encodedSlug = encodeURIComponent(options.slug);
  const basePath =
    normalizeEntryPath(options.path) ??
    (options.type === "page" ? `/${encodedSlug}` : `/post/${encodedSlug}`);
  const locale = normalizeLocaleTag(options.locale);
  const defaultLocale = normalizeLocaleTag(options.defaultLocale);
  const localizedPath =
    locale && defaultLocale ? buildLocalizedPath(basePath, locale, defaultLocale) : basePath;
  return `${cleanOrigin}${localizedPath}`;
}

function resolveVariableMap(
  ctx: EntryNoticeTemplateContext,
): Record<EntryNoticeVariableKey, string> {
  return {
    "site.name": ctx.siteName,
    "site.url": safeDynamicUrl(ctx.siteUrl),
    "site.description": ctx.siteDescription,
    "post.title": ctx.postTitle,
    "post.url": safeDynamicUrl(ctx.postUrl),
    "post.author": ctx.postAuthor,
    "post.publishedAt": ctx.postPublishedAt,
    "post.updatedAt": ctx.postUpdatedAt,
  };
}

function expandRaw(input: string, values: Readonly<Record<string, string>>): string {
  return input.replace(VAR_TOKEN_RE, (match, dbl?: string, sgl?: string) => {
    const key = dbl ?? sgl ?? "";
    return Object.hasOwn(values, key) ? (values[key] ?? match) : match;
  });
}

export function substituteNoticeVariables(
  template: string,
  context: EntryNoticeTemplateContext,
): string {
  const values = resolveVariableMap(context);
  return template.replace(VAR_TOKEN_RE, (match, dbl?: string, sgl?: string) => {
    const key = dbl ?? sgl ?? "";
    return Object.hasOwn(values, key) ? escapeHtml(values[key as EntryNoticeVariableKey]) : match;
  });
}

function renderInlineMarkdown(text: string, values: Readonly<Record<string, string>>): string {
  const tokens: string[] = [];
  let sentinelPrefix = "@@RIN";
  while (text.includes(sentinelPrefix)) {
    sentinelPrefix += "X";
  }
  const stash = (html: string): string => `${sentinelPrefix}${tokens.push(html) - 1}@@`;

  let out = text.replace(
    /\[([^[\]\r\n]+)\]\(([^\s()<>]+)\)/g,
    (match, label: string, rawHref: string) => {
      const resolvedHref = expandRaw(rawHref, values).trim();
      if (!SAFE_LINK_HREF_RE.test(resolvedHref)) return match;
      const safeLabel = escapeHtml(expandRaw(label, values));
      return stash(
        `<a href="${escapeHtml(resolvedHref)}" rel="noopener noreferrer">${safeLabel}</a>`,
      );
    },
  );
  out = out.replace(VAR_TOKEN_RE, (match, dbl?: string, sgl?: string) => {
    const key = dbl ?? sgl ?? "";
    return Object.hasOwn(values, key) ? stash(escapeHtml(values[key] ?? "")) : match;
  });
  out = escapeHtml(out)
    .replace(/`([^`\r\n]+)`/g, (_, code: string) => stash(`<code>${code}</code>`))
    .replace(/\*\*([^*\r\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^\s*\r\n](?:[^*\r\n]*[^\s*\r\n])?)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/\r?\n/g, "<br>");
  const restoreRe = new RegExp(`${sentinelPrefix}(\\d+)@@`, "g");
  return out.replace(restoreRe, (_, idx: string) => tokens[Number(idx)] ?? "");
}

export function renderEntryNoticeHtml(
  template: string,
  context: EntryNoticeTemplateContext,
): string {
  const trimmed = template.trim();
  if (!trimmed) return "";
  if (hasRawHtmlNoticeTemplate(trimmed)) {
    return substituteNoticeVariables(trimmed, context);
  }
  const values = resolveVariableMap(context);
  return trimmed
    .split(/\r?\n[ \t]*\r?\n+/)
    .map((paragraph) => `<p>${renderInlineMarkdown(paragraph.trim(), values)}</p>`)
    .join("\n");
}
