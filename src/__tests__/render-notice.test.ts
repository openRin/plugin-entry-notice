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

  it("strips dangerous tags, event handlers, and unsafe URLs from raw HTML templates", () => {
    const cases: Array<[string, string]> = [
      [`<script>alert(1)</script>`, ""],
      [`<div><script>alert(1)</script><p>Safe</p></div>`, "<div><p>Safe</p></div>"],
      [`<scr<script>ipt>alert(1)</scr</script>ipt>`, "&lt;script>"],
      [`<iframe src="https://evil.com"></iframe><p>Safe</p>`, "<p>Safe</p>"],
      [`<iframe src="javascript:alert(1)" /><span>ok</span>`, "<span>ok</span>"],
      [`<object data="https://evil.com/x.swf">fallback</object><p>Safe</p>`, "<p>Safe</p>"],
      [`<embed src="https://evil.com/x.swf"><p>Safe</p>`, "<p>Safe</p>"],
      [`<style>body{display:none}</style><p>Safe</p>`, "<p>Safe</p>"],
      [`<div>hi</div><!-- comment -->`, "<div>hi</div>"],
      [`<p>ok</p><script>unclosed`, "<p>ok</p>"],
      [`<img src="https://example.com/a.png" onerror="alert(1)">`, `<img src="https://example.com/a.png">`],
      [`<img src='https://example.com/a.png' ONERROR='alert(1)'>`, `<img src='https://example.com/a.png'>`],
      [`<img src=https://example.com/a.png onerror=alert(1)>`, `<img src=https://example.com/a.png>`],
      [`<img/src="https://example.com/a.png"/onerror="alert(1)">`, `<img src="https://example.com/a.png">`],
      [`<img src=x/>`, `<img src=x />`],
      [`<div onclick = "alert(1)" onmouseover=alert(2)>Click</div>`, "<div>Click</div>"],
      [`<svg onload=alert(1)><animate onbegin=alert(2)></svg>`, "<svg></svg>"],
      [`<svg><set attributeName="href" to="javascript:alert(1)"></svg>`, "<svg></svg>"],
      [`<svg><set attributeName="href" to="javascript:alert(1)"></set></svg><p>Safe</p>`, "<svg></svg><p>Safe</p>"],
      [`<svg><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="1s" /><animateMotion path="M0,0 L10,10" dur="1s" />ok</svg>`, "<svg>ok</svg>"],
      [`<a href="javascript:alert(1)">bad</a>`, "<a>bad</a>"],
      [`<a href='JAVASCRIPT:alert(1)'>bad</a>`, "<a>bad</a>"],
      [`<a href=javascript:alert(1)>bad</a>`, "<a>bad</a>"],
      [`<a href="  java&#x09;script:alert(1)">bad</a>`, "<a>bad</a>"],
      [
        `<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;alert(1)">bad</a>`,
        "<a>bad</a>",
      ],
      [`<a href="java&amp;#x09;script:alert(1)">bad</a>`, "<a>bad</a>"],
      [`<a href="java&tab;script&colon;alert(1)">bad</a>`, "<a>bad</a>"],
      [`<a href="vbscript:msgbox(1)">bad</a>`, "<a>bad</a>"],
      [`<a href="data:text/html,<script>alert(1)</script>">bad</a>`, "<a>bad</a>"],
      [
        `<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">bad</a>`,
        "<a>bad</a>",
      ],
      [
        `<form action="javascript:alert(1)"><button formaction="javascript:alert(1)">Go</button></form>`,
        "<form><button>Go</button></form>",
      ],
      [`<img src="data:image/svg+xml,<svg onload=alert(1)>">`, "<img>"],
      [`<p style="background:url(javascript:alert(1))">x</p>`, "<p>x</p>"],
      [`<p style="background:\\75 rl(javascript:alert(1))">x</p>`, "<p>x</p>"],
      [`<p style="background:u\\72 l('j\\61 vascript:alert(1)')">x</p>`, "<p>x</p>"],
      [`<p style="background:&#92;75rl(javascript:alert(1))">x</p>`, "<p>x</p>"],
      [`<p style="width:e\\78 pression(alert(1))">x</p>`, "<p>x</p>"],
      [`<p style="width:expression(alert(1))">x</p>`, "<p>x</p>"],
      [`<p style="color: #333; font-size: 0.9em">x</p>`, `<p style="color: #333; font-size: 0.9em">x</p>`],
      [`<div title="a > b">ok</div>`, `<div title="a > b">ok</div>`],
      [`<img src=x onerror=alert(1)<>`, "&lt;img src=x onerror=alert(1)<>"],
      [`<img src="x onerror=alert(1)<>`, `&lt;img src="x onerror=alert(1)<>`],
      [`<img src=x onerror=alert(1)<script>alert(2)</script>>`, "&lt;img src=x onerror=alert(1)>"],
      [`<img src=x onerror=alert(1)`, "&lt;img src=x onerror=alert(1)"],
      [`<div<img src=x onerror=alert(1)>>`, "&lt;div<img src=x>>"],
    ];

    for (const [input, expected] of cases) {
      expect(renderEntryNoticeHtml(input, BASE_CTX)).toBe(expected);
    }

    // Also block unsafe URLs injected through template variables at render time
    expect(
      renderEntryNoticeHtml(`<a href="{{post.url}}">{{site.name}}</a>`, {
        ...BASE_CTX,
        postUrl: "javascript:alert(1)",
      }),
    ).toBe("<a>OpenRin Blog</a>");

    // Preserve safe HTML and relative/mailto/hash links
    const safeHtml =
      `<div class="notice"><p><strong>{post.title}</strong> ` +
      `<a href="{{post.url}}" target="_blank" rel="noopener noreferrer">Read</a> ` +
      `<a href="mailto:hi@example.com">Mail</a> <a href="/about">About</a> <a href="#top">Top</a></p></div>`;
    expect(renderEntryNoticeHtml(safeHtml, BASE_CTX)).toBe(
      `<div class="notice"><p><strong>Hello OpenRin</strong> ` +
        `<a href="https://blog.example.com/post/hello-openrin" target="_blank" rel="noopener noreferrer">Read</a> ` +
        `<a href="mailto:hi@example.com">Mail</a> <a href="/about">About</a> <a href="#top">Top</a></p></div>`,
    );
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
