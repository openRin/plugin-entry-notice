const DANGEROUS_CONTAINER_TAGS = new Set([
  "script", "style", "iframe", "object", "applet",
  "noscript", "template", "foreignobject", "textarea", "title",
]);
const DANGEROUS_VOID_TAGS = new Set([
  "embed", "base", "link", "meta",
  "set", "animate", "animatetransform", "animatemotion",
]);
const URL_ATTRS = new Set([
  "href", "src", "action", "formaction", "xlink:href", "poster",
  "data", "background", "cite", "longdesc", "ping", "profile", "codebase",
]);
const SRC_ONLY_URL_ATTRS = new Set(["src", "poster", "data", "background", "codebase"]);
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|gif|webp|avif);base64,[a-z0-9+/=]+$/i;
const UNSAFE_STYLE_RE = /expression\(|javascript:|vbscript:|url\(|@import|-moz-binding|behavior:/i;

const isWs = (c: number) => c === 32 || c === 9 || c === 10 || c === 13 || c === 12;
const isAlpha = (c: number) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isTagChar = (c: number) => isAlpha(c) || (c >= 48 && c <= 57) || c === 45 || c === 58;

function decodeEntitiesOnce(value: string): string {
  if (value.indexOf("&") === -1) return value;
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (full, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    })
    .replace(/&#([0-9]+);?/g, (full, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    })
    .replace(/&colon;/gi, ":")
    .replace(/&tab;/gi, "\t")
    .replace(/&newline;/gi, "\n")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'");
}

function decodeHtmlEntitiesDeep(value: string): string {
  let current = value;
  for (let i = 0; i < 3; i += 1) {
    const next = decodeEntitiesOnce(current);
    if (next === current) break;
    current = next;
  }
  return current;
}

function compactAscii(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code > 32 && code !== 127) out += value[i];
  }
  return out;
}

function isSafeNoticeUri(rawValue: string, tagName: string, attrName: string): boolean {
  const compact = compactAscii(decodeHtmlEntitiesDeep(rawValue));
  const lower = compact.toLowerCase();
  if (!lower) return false;
  if (tagName === "use") return lower.startsWith("#");
  if (lower.startsWith("#") || lower.startsWith("/") || lower.startsWith("./") || lower.startsWith("../")) {
    return !lower.startsWith("//");
  }
  if (tagName === "img" && attrName === "src" && SAFE_DATA_IMAGE_RE.test(compact)) return true;
  const colonIdx = lower.indexOf(":");
  if (colonIdx === -1) return true;
  const scheme = lower.slice(0, colonIdx);
  return SRC_ONLY_URL_ATTRS.has(attrName)
    ? scheme === "http" || scheme === "https"
    : scheme === "http" || scheme === "https" || scheme === "mailto" || scheme === "tel";
}

function isSafeInlineStyle(rawStyle: string): boolean {
  const decoded = decodeHtmlEntitiesDeep(rawStyle);
  if (decoded.includes("<") || decoded.includes(">") || decoded.includes("\\")) return false;
  const normalized = compactAscii(decoded.replace(/\/\*[\s\S]*?\*\//g, "")).toLowerCase();
  return !UNSAFE_STYLE_RE.test(normalized);
}

function findOpeningTagEnd(
  html: string,
  start: number,
): { end: number; selfClosing: boolean; closed: boolean } {
  let i = start;
  let quote: string | null = null;
  while (i < html.length) {
    const ch = html[i]!;
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      let back = i - 1;
      while (back >= start && isWs(html.charCodeAt(back))) back -= 1;
      return { end: i + 1, selfClosing: back >= start && html[back] === "/", closed: true };
    } else if (ch === "<") {
      return { end: i, selfClosing: false, closed: false };
    }
    i += 1;
  }
  return { end: html.length, selfClosing: false, closed: false };
}

function findClosingTagEnd(html: string, from: number, tagName: string): number {
  const lower = html.toLowerCase();
  const needle = `</${tagName}`;
  let pos = from;
  while (pos < lower.length) {
    const idx = lower.indexOf(needle, pos);
    if (idx === -1) return html.length;
    const after = idx + needle.length;
    const nextCode = after < lower.length ? lower.charCodeAt(after) : -1;
    if (nextCode === 62 || isWs(nextCode) || nextCode === 47) {
      const gt = lower.indexOf(">", after);
      return gt === -1 ? html.length : gt + 1;
    }
    pos = after;
  }
  return html.length;
}

function sanitizeOpeningTag(html: string, tagStart: number, nameEnd: number, tagName: string) {
  const tagNameLower = tagName.toLowerCase();
  const { end, selfClosing, closed } = findOpeningTagEnd(html, nameEnd);
  if (!closed) {
    return { output: `&lt;${html.slice(tagStart + 1, end)}`, nextIndex: end };
  }

  let limit = end > tagStart && html[end - 1] === ">" ? end - 1 : end;
  if (selfClosing) {
    let back = limit - 1;
    while (back >= nameEnd && isWs(html.charCodeAt(back))) back -= 1;
    if (back >= nameEnd && html[back] === "/") limit = back;
  }

  const keptAttrs: string[] = [];
  let i = nameEnd;
  while (i < limit) {
    while (i < limit && (isWs(html.charCodeAt(i)) || html[i] === "/")) i += 1;
    if (i >= limit) break;

    const attrStart = i;
    while (i < limit) {
      const code = html.charCodeAt(i);
      if (isWs(code) || code === 61 || code === 47 || code === 62) break;
      i += 1;
    }
    const rawAttrName = html.slice(attrStart, i);
    if (!rawAttrName) {
      i += 1;
      continue;
    }

    let wsEnd = i;
    while (wsEnd < limit && isWs(html.charCodeAt(wsEnd))) wsEnd += 1;

    let rawValue: string | undefined;
    let attrEnd = i;
    if (wsEnd < limit && html[wsEnd] === "=") {
      let valStart = wsEnd + 1;
      while (valStart < limit && isWs(html.charCodeAt(valStart))) valStart += 1;
      if (valStart < limit && (html[valStart] === '"' || html[valStart] === "'")) {
        const closeIdx = html.indexOf(html[valStart]!, valStart + 1);
        const bounded = closeIdx !== -1 && closeIdx < limit;
        rawValue = html.slice(valStart + 1, bounded ? closeIdx : limit);
        attrEnd = bounded ? closeIdx + 1 : limit;
      } else {
        let valEnd = valStart;
        while (valEnd < limit && !isWs(html.charCodeAt(valEnd))) valEnd += 1;
        rawValue = html.slice(valStart, valEnd);
        attrEnd = valEnd;
      }
    }
    i = attrEnd;

    const normalizedName = compactAscii(rawAttrName).toLowerCase();
    if (!normalizedName || normalizedName.startsWith("on") || normalizedName === "srcdoc") continue;
    if (rawValue !== undefined) {
      if (URL_ATTRS.has(normalizedName) && !isSafeNoticeUri(rawValue, tagNameLower, normalizedName)) continue;
      if (normalizedName === "style" && !isSafeInlineStyle(rawValue)) continue;
    }
    keptAttrs.push(html.slice(attrStart, attrEnd));
  }

  const attrsPart = keptAttrs.length > 0 ? ` ${keptAttrs.join(" ")}` : "";
  return { output: `<${tagName}${attrsPart}${selfClosing ? " />" : ">"}`, nextIndex: end };
}

function sanitizeNoticeHtmlOnce(html: string): string {
  const out: string[] = [];
  let i = 0;

  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      out.push(html.slice(i));
      break;
    }
    if (lt > i) out.push(html.slice(i, lt));

    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith("<!", lt) || html.startsWith("<?", lt)) {
      const gt = html.indexOf(">", lt + 2);
      i = gt === -1 ? html.length : gt + 1;
      continue;
    }
    if (lt + 1 >= html.length) {
      out.push("<");
      break;
    }

    if (html[lt + 1] === "/") {
      let nameEnd = lt + 2;
      while (nameEnd < html.length && isTagChar(html.charCodeAt(nameEnd))) nameEnd += 1;
      const closeName = html.slice(lt + 2, nameEnd).toLowerCase();
      if (!closeName) {
        out.push("</");
        i = lt + 2;
        continue;
      }
      const gt = html.indexOf(">", nameEnd);
      const nextIdx = gt === -1 ? html.length : gt + 1;
      if (!DANGEROUS_CONTAINER_TAGS.has(closeName) && !DANGEROUS_VOID_TAGS.has(closeName)) {
        out.push(html.slice(lt, nextIdx));
      }
      i = nextIdx;
      continue;
    }

    if (!isAlpha(html.charCodeAt(lt + 1))) {
      out.push("<");
      i = lt + 1;
      continue;
    }

    let nameEnd = lt + 1;
    while (nameEnd < html.length && isTagChar(html.charCodeAt(nameEnd))) nameEnd += 1;
    const tagName = html.slice(lt + 1, nameEnd);
    const tagNameLower = tagName.toLowerCase();

    if (DANGEROUS_CONTAINER_TAGS.has(tagNameLower)) {
      const { end, selfClosing, closed } = findOpeningTagEnd(html, nameEnd);
      i = !closed || selfClosing ? end : findClosingTagEnd(html, end, tagNameLower);
      continue;
    }
    if (DANGEROUS_VOID_TAGS.has(tagNameLower)) {
      i = findOpeningTagEnd(html, nameEnd).end;
      continue;
    }

    const sanitized = sanitizeOpeningTag(html, lt, nameEnd, tagName);
    out.push(sanitized.output);
    i = sanitized.nextIndex;
  }

  return out.join("");
}

/**
 * Browser-, Bun-, and Workers-safe defense-in-depth HTML sanitizer for notice templates.
 * Strips dangerous tags (script/style/iframe/object/embed/etc.), inline `on*` handlers,
 * `srcdoc`, unsafe styles, and non-safe URL schemes while preserving safe markup.
 */
export function sanitizeNoticeHtml(html: string): string {
  if (!html) return "";
  let current = html;
  for (let i = 0; i < 5; i += 1) {
    const next = sanitizeNoticeHtmlOnce(current);
    if (next === current) break;
    current = next;
  }
  return current.trim();
}
