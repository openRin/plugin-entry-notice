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
      postTitle: `<script>alert("xss")</script>'`,
      postAuthor: `<b>Bob</b>`,
    };

    const html = renderEntryNoticeHtml(
      `<div data-title="{post.title}"><p>{site.name} - {{post.title}} by {post.author}</p></div>`,
      xssCtx,
    );

    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img ");
    expect(html).not.toContain("<b>Bob</b>");
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&#39;");
    expect(html).toContain(
      "Site &amp; &quot;Quotes&quot; &lt;img src=x onerror=alert(1)&gt;",
    );
    expect(html).toContain("&lt;b&gt;Bob&lt;/b&gt;");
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
  });

  it("formats ISO timestamps into YYYY-MM-DD", () => {
    expect(formatNoticeDate("2026-04-01T12:34:56.000Z")).toBe("2026-04-01");
    expect(formatNoticeDate("2026-04-01")).toBe("2026-04-01");
    expect(formatNoticeDate(null)).toBe("");
    expect(formatNoticeDate("not-a-date")).toBe("");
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
