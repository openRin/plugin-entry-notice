import { describe, expect, it } from "bun:test";
import {
  buildSampleNoticeContext,
  DEFAULT_NOTICE_TEMPLATES,
  getDefaultNoticeTemplate,
} from "../lib/presets.ts";
import {
  buildEntryCanonicalUrl,
  type EntryNoticeTemplateContext,
  escapeHtml,
  formatNoticeDate,
  renderEntryNoticeHtml,
  substituteNoticeVariables,
} from "../lib/render-notice.ts";

const BASE_CTX: EntryNoticeTemplateContext = {
  siteName: "OpenRin Blog",
  siteUrl: "https://blog.example.com",
  siteDescription: "Fast modular blog",
  postTitle: "Hello OpenRin",
  postUrl: "https://blog.example.com/post/hello-openrin",
  postAuthor: "Alice",
  postPublishedAt: "2026-04-01",
  postUpdatedAt: "2026-04-05",
};

describe("render-notice", () => {
  it("substitutes all supported variables for both {var} and {{var}} syntax", () => {
    const template =
      "<div>{site.name}|{{site.url}}|{site.description}|{{ post.title }}|{post.url}|{{post.author}}|{post.publishedAt}|{{post.updatedAt}}|{unknown.key}</div>";
    const out = renderEntryNoticeHtml(template, BASE_CTX);
    expect(out).toBe(
      "<div>OpenRin Blog|https://blog.example.com|Fast modular blog|Hello OpenRin|https://blog.example.com/post/hello-openrin|Alice|2026-04-01|2026-04-05|{unknown.key}</div>",
    );
  });

  it("HTML-escapes XSS payloads in every variable value in HTML templates", () => {
    const xssCtx: EntryNoticeTemplateContext = {
      ...BASE_CTX,
      siteName: `Site & "Quotes" <img src=x onerror=alert(1)>`,
      siteDescription: `<svg onload=alert(1)>Desc</svg>`,
      postTitle: `<script>alert("xss")</script>'`,
      postAuthor: `<b>Bob</b>`,
      postUrl: `https://blog.example.com/post/x" onclick="alert(1)`,
    };

    const html = renderEntryNoticeHtml(
      `<div data-title="{post.title}" data-desc="{site.description}"><a href="{{post.url}}">{site.name} - {{post.title}} by {post.author}</a></div>`,
      xssCtx,
    );

    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img ");
    expect(html).not.toContain("<svg ");
    expect(html).not.toContain("<b>Bob</b>");
    expect(html).not.toContain(`onclick="alert(1)`);
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&#39;");
    expect(html).toContain("&lt;svg onload=alert(1)&gt;Desc&lt;/svg&gt;");
    expect(html).toContain("Site &amp; &quot;Quotes&quot; &lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("&lt;b&gt;Bob&lt;/b&gt;");
    expect(html).toContain(`href="https://blog.example.com/post/x&quot; onclick=&quot;alert(1)"`);
  });

  it("HTML-escapes XSS payloads and renders safe links/formatting in Markdown templates", () => {
    const md = [
      "**{post.title}** by *{post.author}*",
      "Read on [{site.name}]({post.url}) or `CC BY-NC-SA 4.0`",
      "[Bad](javascript:alert(1))",
    ].join("\n\n");

    const html = renderEntryNoticeHtml(md, {
      ...BASE_CTX,
      postTitle: `<script>alert(1)</script>`,
    });

    expect(html).not.toContain("<script>");
    expect(html).toContain("<p><strong>&lt;script&gt;alert(1)&lt;/script&gt;</strong>");
    expect(html).toContain("<em>Alice</em>");
    expect(html).toContain(
      `<a href="https://blog.example.com/post/hello-openrin" rel="noopener noreferrer">OpenRin Blog</a>`,
    );
    expect(html).toContain("<code>CC BY-NC-SA 4.0</code>");
    expect(html).not.toContain(`href="javascript:`);
  });

  it("preserves site-owner HTML, style tags, SVG SMIL animations, buttons, and background url() verbatim", () => {
    const ownerTemplate = [
      `<style>.custom-notice { background: url(https://cdn.example.com/bg.png); }</style>`,
      `<div class="custom-notice" style="background:url(https://cdn.example.com/card.webp)">`,
      `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"><animate attributeName="r" values="8;10;8" dur="2s" repeatCount="indefinite" /><set attributeName="fill" to="red" begin="click" /></circle></svg>`,
      `<p><strong>{post.title}</strong> by {{post.author}}</p>`,
      `<a href="{{post.url}}" target="_blank" rel="noopener noreferrer">Read</a>`,
      `<button type="button" onclick="navigator.clipboard.writeText(location.href)">Copy</button>`,
      `</div>`,
    ].join("");

    const rendered = renderEntryNoticeHtml(ownerTemplate, {
      ...BASE_CTX,
      postTitle: `Safe <script>alert(1)</script>`,
      postAuthor: `"Alice"`,
    });

    expect(rendered).toContain(
      `<style>.custom-notice { background: url(https://cdn.example.com/bg.png); }</style>`,
    );
    expect(rendered).toContain(`style="background:url(https://cdn.example.com/card.webp)"`);
    expect(rendered).toContain(
      `<animate attributeName="r" values="8;10;8" dur="2s" repeatCount="indefinite" />`,
    );
    expect(rendered).toContain(`<set attributeName="fill" to="red" begin="click" />`);
    expect(rendered).toContain(
      `<button type="button" onclick="navigator.clipboard.writeText(location.href)">Copy</button>`,
    );
    expect(rendered).toContain(`<strong>Safe &lt;script&gt;alert(1)&lt;/script&gt;</strong>`);
    expect(rendered).toContain(`by &quot;Alice&quot;`);
    expect(rendered).toContain(
      `<a href="https://blog.example.com/post/hello-openrin" target="_blank" rel="noopener noreferrer">Read</a>`,
    );

    // Standalone custom button template is recognized as raw HTML rather than escaped Markdown
    const buttonOnly = `<button type="button" onclick="copyNotice()">Copy {post.title}</button>`;
    expect(renderEntryNoticeHtml(buttonOnly, BASE_CTX)).toBe(
      `<button type="button" onclick="copyNotice()">Copy Hello OpenRin</button>`,
    );

    // Block dangerous URI schemes injected through dynamic URL variables including control chars & Unicode whitespace
    expect(
      renderEntryNoticeHtml(`<a href="{{post.url}}">{{site.name}}</a>`, {
        ...BASE_CTX,
        postUrl: "java\u0000script\u0001:\u00a0alert(1)",
      }),
    ).toBe(`<a href="">OpenRin Blog</a>`);
    expect(
      renderEntryNoticeHtml(`<a href="{{site.url}}">{{site.name}}</a>`, {
        ...BASE_CTX,
        siteUrl: "  vb\tscript\u007f:msgbox(1)",
      }),
    ).toBe(`<a href="">OpenRin Blog</a>`);
    expect(
      renderEntryNoticeHtml(`<a href="{{post.url}}">{{site.name}}</a>`, {
        ...BASE_CTX,
        postUrl: "data:text/html,<script>alert(1)</script>",
      }),
    ).toBe(`<a href="">OpenRin Blog</a>`);

    // Reject non-allowlisted dynamic URL variables (strict http/https/single-slash allowlist)
    expect(
      renderEntryNoticeHtml(`<a href="{{post.url}}">{{site.name}}</a>`, {
        ...BASE_CTX,
        postUrl: `<script>alert(1)</script>`,
      }),
    ).toBe(`<a href="">OpenRin Blog</a>`);
    expect(
      renderEntryNoticeHtml(`<a href="{{post.url}}">{{site.name}}</a>`, {
        ...BASE_CTX,
        postUrl: `//evil.example/phish`,
      }),
    ).toBe(`<a href="">OpenRin Blog</a>`);
    expect(
      renderEntryNoticeHtml(`<a href="{{post.url}}">{{site.name}}</a>`, {
        ...BASE_CTX,
        postUrl: `https://user:pass@example.com/secret`,
      }),
    ).toBe(`<a href="">OpenRin Blog</a>`);
  });

  it("returns empty string for empty or whitespace templates", () => {
    expect(renderEntryNoticeHtml("", BASE_CTX)).toBe("");
    expect(renderEntryNoticeHtml("   \n\t  ", BASE_CTX)).toBe("");
  });

  it("builds canonical URLs for posts, pages, and non-default locales", () => {
    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com/",
        slug: "hello-world",
        type: "post",
        locale: "zh-CN",
        defaultLocale: "zh-CN",
      }),
    ).toBe("https://blog.example.com/post/hello-world");

    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com",
        slug: "hello-world",
        type: "post",
        locale: "zh-cn",
        defaultLocale: "zh-CN",
      }),
    ).toBe("https://blog.example.com/post/hello-world");

    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com",
        slug: "hello-world",
        type: "post",
        locale: "zh-CN",
        defaultLocale: "en",
      }),
    ).toBe("https://blog.example.com/zh-cn/post/hello-world");

    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com",
        slug: "about",
        type: "page",
        locale: "zh-TW",
        defaultLocale: "en",
      }),
    ).toBe("https://blog.example.com/zh-tw/about");

    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com",
        slug: "about",
        type: "page",
        locale: "en",
        defaultLocale: "zh-CN",
      }),
    ).toBe("https://blog.example.com/en/about");

    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com",
        slug: "你好 世界",
        type: "post",
        locale: "ja",
        defaultLocale: "zh-CN",
      }),
    ).toBe("https://blog.example.com/ja/post/%E4%BD%A0%E5%A5%BD%20%E4%B8%96%E7%95%8C");

    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com",
        slug: "unlocalized",
        type: "post",
        locale: "fr",
        defaultLocale: "en",
      }),
    ).toBe("https://blog.example.com/post/unlocalized");
  });

  it("does not collide when Markdown template contains sentinel-like tokens", () => {
    const html = renderEntryNoticeHtml(
      "Literal @@RIN0@@ and **@@RINX0@@** for [{post.title}]({post.url})",
      BASE_CTX,
    );
    expect(html).toContain("Literal @@RIN0@@");
    expect(html).toContain("<strong>@@RINX0@@</strong>");
    expect(html).toContain(
      `<a href="https://blog.example.com/post/hello-openrin" rel="noopener noreferrer">Hello OpenRin</a>`,
    );
  });

  it("prefers entry.path over /post/:slug fallback and guards invalid paths", () => {
    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com/",
        slug: "hello-world",
        type: "post",
        path: "/2026/04/hello-world",
        locale: "en",
        defaultLocale: "en",
      }),
    ).toBe("https://blog.example.com/2026/04/hello-world");

    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com",
        slug: "hello-world",
        type: "post",
        path: "/posts/你好 世界?draft=1#top",
        locale: "ja",
        defaultLocale: "en",
      }),
    ).toBe("https://blog.example.com/ja/posts/%E4%BD%A0%E5%A5%BD%20%E4%B8%96%E7%95%8C");

    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com",
        slug: "hello-world",
        type: "post",
        path: "/posts/%E4%BD%A0%E5%A5%BD",
      }),
    ).toBe("https://blog.example.com/posts/%E4%BD%A0%E5%A5%BD");

    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com",
        slug: "hello-world",
        type: "post",
        path: "//evil.example.com/steal",
      }),
    ).toBe("https://blog.example.com/post/hello-world");

    expect(
      buildEntryCanonicalUrl({
        origin: "https://blog.example.com",
        slug: "hello-world",
        type: "post",
        path: "   ",
      }),
    ).toBe("https://blog.example.com/post/hello-world");
  });

  it("formats ISO and naive timestamps using the requested timezone and preserves date-only strings", () => {
    expect(formatNoticeDate("2026-04-01T12:34:56.000Z")).toBe("2026-04-01");
    expect(formatNoticeDate("2026-12-19T16:30:00.000Z", "Asia/Shanghai")).toBe("2026-12-20");
    expect(formatNoticeDate("2026-12-19 16:30:00", "Asia/Tokyo")).toBe("2026-12-20");
    expect(formatNoticeDate("2026-12-19T16:30:00.000Z", "America/New_York")).toBe("2026-12-19");
    expect(formatNoticeDate("2026-12-19T16:30:00.000Z", "Invalid/Zone")).toBe("2026-12-19");
    expect(formatNoticeDate("2026-04-01", "America/New_York")).toBe("2026-04-01");
    expect(formatNoticeDate(null)).toBe("");
    expect(formatNoticeDate("not-a-date")).toBe("");
  });

  it("supports optional timezone override in buildSampleNoticeContext", () => {
    const sample = buildSampleNoticeContext("ja", undefined, { timezone: "Asia/Tokyo" });
    expect(sample.postPublishedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sample.postUpdatedAt).toBe(sample.postPublishedAt);
  });

  it("provides valid default templates for all 4 supported locales", () => {
    for (const locale of ["zh-CN", "zh-TW", "en", "ja"] as const) {
      const tpl = DEFAULT_NOTICE_TEMPLATES[locale];
      expect(getDefaultNoticeTemplate(locale)).toBe(tpl);
      expect(tpl).toContain("rin-entry-notice-card");
      expect(tpl).toContain("rin-entry-notice-badge");
      expect(tpl).toContain("CC BY-NC-SA 4.0");
      const rendered = renderEntryNoticeHtml(tpl, buildSampleNoticeContext(locale));
      expect(rendered).not.toContain("{post.");
      expect(rendered).not.toContain("{site.");
    }
  });

  it("escapeHtml and substituteNoticeVariables escape all 5 special characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
    expect(substituteNoticeVariables(`{post.title}`, { ...BASE_CTX, postTitle: `<a'b"c&d>` })).toBe(
      "&lt;a&#39;b&quot;c&amp;d&gt;",
    );
  });
});
