import { describe, expect, it } from "bun:test";
import { renderNode, type SsrNode } from "@openrin/jsx";
import { createKernel } from "@openrin/plugin-kernel";
import type {
  SsrPageBatchContributor,
  SsrRegistryService,
  SsrSlotProvider,
} from "@openrin/plugin-kernel/ssr";
import { ENTRY_NOTICE_EXTRAS_KEY, ENTRY_NOTICE_SETTING_KEY } from "../lib/types.ts";
import { entryNoticeSsrPlugin } from "../ssr.tsx";

function setupSsrHarness() {
  const slots = new Map<
    string,
    Array<{ provider: SsrSlotProvider; options?: { order?: number } }>
  >();
  const batchContributors = new Map<string, SsrPageBatchContributor[]>();

  const registry: SsrRegistryService = {
    addPage: () => () => {},
    addSlot(slot, provider, options) {
      const list = slots.get(slot) ?? [];
      list.push({ provider, options });
      slots.set(slot, list);
      return () => {};
    },
    addNavItem: () => () => {},
    addLiveFragment: () => () => {},
    registerEnhancerTrigger: () => () => {},
    extendPageBatch(kind, contributor) {
      const list = batchContributors.get(kind) ?? [];
      list.push(contributor);
      batchContributors.set(kind, list);
      return () => {};
    },
  };

  const kernel = createKernel();
  kernel.provide("ssr", registry);
  kernel.plugin(entryNoticeSsrPlugin);

  return {
    renderAfterProse(ctx: Parameters<SsrSlotProvider>[0]): string | null {
      const entries = slots.get("entry:after-prose") ?? [];
      expect(entries.length).toBe(1);
      const node = entries[0]!.provider(ctx) as SsrNode | null;
      if (node === null || node === undefined) return null;
      return renderNode(node);
    },
    getSlotOrder(slot: string): number | undefined {
      return slots.get(slot)?.[0]?.options?.order;
    },
    getEntryBatchContributors(): SsrPageBatchContributor[] {
      return batchContributors.get("entry") ?? [];
    },
  };
}

describe("entryNoticeSsrPlugin", () => {
  it("registers entry:after-prose with order 50 so it renders after higher-priority panels", () => {
    const harness = setupSsrHarness();
    expect(harness.getSlotOrder("entry:after-prose")).toBe(50);
  });
  it("registers an entry page batch contributor that parses entryNotice.config into state.extras", () => {
    const harness = setupSsrHarness();
    const contributors = harness.getEntryBatchContributors();
    expect(contributors.length).toBe(1);

    let boundKey: unknown;
    const mockDb = {
      prepare: (_sql: string) => ({
        bind: (key: unknown) => {
          boundKey = key;
          return { sql: _sql, key };
        },
      }),
    };

    const contrib = contributors[0]!({ db: mockDb as never, params: {} });
    expect(boundKey).toBe(ENTRY_NOTICE_SETTING_KEY);
    expect(contrib?.statements?.length).toBe(1);

    const state: Record<string, unknown> = {};
    contrib?.parse?.(
      [
        {
          results: [
            {
              value_json: JSON.stringify({
                enabledOnPosts: true,
                enabledOnPages: false,
                template: "<p>Hello {post.title}</p>",
              }),
            },
          ],
        } as never,
      ],
      state,
    );

    expect((state.extras as Record<string, unknown>)[ENTRY_NOTICE_EXTRAS_KEY]).toEqual({
      enabledOnPosts: true,
      enabledOnPages: false,
      template: "<p>Hello {post.title}</p>",
    });
  });

  it("renders from extendPageBatch('entry') state.extras without relying on site.entryNotice", () => {
    const harness = setupSsrHarness();
    const contributors = harness.getEntryBatchContributors();
    expect(contributors.length).toBe(1);

    let executedSql = "";
    let boundKey: unknown;
    const mockDb = {
      prepare: (sql: string) => ({
        bind: (key: unknown) => {
          executedSql = sql;
          boundKey = key;
          return { sql, key };
        },
      }),
    };

    const contrib = contributors[0]!({ db: mockDb as never, params: {} });
    expect(executedSql).not.toMatch(/is_public/i);
    expect(boundKey).toBe(ENTRY_NOTICE_SETTING_KEY);

    const state: Record<string, unknown> = {
      entry: {
        slug: "hello",
        type: "post",
        title: "Hello",
        updatedAt: "2026-04-02T00:00:00Z",
        author: { displayName: "Alice" },
      },
    };
    contrib?.parse?.(
      [
        {
          results: [
            {
              value_json: JSON.stringify({
                enabledOnPosts: true,
                enabledOnPages: false,
                template: "<p>Notice for {post.title}</p>",
              }),
            },
          ],
        } as never,
      ],
      state,
    );

    const html = harness.renderAfterProse({
      mode: "entry",
      url: new URL("https://blog.example.com/post/hello"),
      site: {
        siteName: "Demo Blog",
        locale: "en",
        defaultLocale: "en",
      },
      model: state,
      renderIsland: () => null,
      config: {},
    });

    expect(html).toBe(
      `<aside class="rin-entry-notice" data-rin-entry-notice=""><p>Notice for Hello</p></aside>`,
    );
  });

  it("gates rendering cleanly between enabledOnPosts and enabledOnPages", () => {
    const harness = setupSsrHarness();
    const baseCtx = {
      mode: "entry",
      url: new URL("https://blog.example.com/post/demo"),
      site: {
        siteName: "Demo Blog",
        siteDescription: "Notes",
        locale: "zh-CN",
        defaultLocale: "zh-CN",
      },
      renderIsland: () => null,
      config: {},
    };

    const postHtml = harness.renderAfterProse({
      ...baseCtx,
      model: {
        entry: {
          slug: "demo",
          type: "post",
          title: "My <script>Post</script>",
          publishedAt: "2026-04-01T00:00:00Z",
          updatedAt: "2026-04-02T00:00:00Z",
          author: { displayName: "Alice" },
        },
        extras: {
          entryNotice: {
            enabledOnPosts: true,
            enabledOnPages: false,
            template: `<div class="rin-entry-notice-card">{post.title} - {post.url}</div>`,
          },
        },
      },
    });

    expect(postHtml).toBe(
      `<aside class="rin-entry-notice" data-rin-entry-notice=""><div class="rin-entry-notice-card">My &lt;script&gt;Post&lt;/script&gt; - https://blog.example.com/post/demo</div></aside>`,
    );

    const skippedPage = harness.renderAfterProse({
      ...baseCtx,
      url: new URL("https://blog.example.com/about"),
      model: {
        entry: {
          slug: "about",
          type: "page",
          title: "About",
          updatedAt: "2026-04-02T00:00:00Z",
          author: { displayName: "Alice" },
        },
        extras: {
          entryNotice: {
            enabledOnPosts: true,
            enabledOnPages: false,
            template: `<p>Notice</p>`,
          },
        },
      },
    });
    expect(skippedPage).toBeNull();

    const enabledPage = harness.renderAfterProse({
      ...baseCtx,
      url: new URL("https://blog.example.com/en/about"),
      site: {
        siteName: "Demo Blog",
        siteDescription: "Notes",
        locale: "en",
        defaultLocale: "zh-CN",
      },
      model: {
        entry: {
          slug: "about",
          type: "page",
          title: "About",
          updatedAt: "2026-04-02T00:00:00Z",
          author: { displayName: "Alice" },
        },
        extras: {
          entryNotice: {
            enabledOnPosts: false,
            enabledOnPages: true,
            template: `<p>{post.url}</p>`,
          },
        },
      },
    });
    expect(enabledPage).toBe(
      `<aside class="rin-entry-notice" data-rin-entry-notice=""><p>https://blog.example.com/en/about</p></aside>`,
    );
  });

  it("preserves site-owner template HTML during SSR while escaping dynamic entry and site variables", () => {
    const harness = setupSsrHarness();
    const html = harness.renderAfterProse({
      mode: "entry",
      url: new URL("https://blog.example.com/post/demo"),
      site: { siteName: `Demo <img src=x onerror=alert(1)>`, locale: "zh-CN", defaultLocale: "en" },
      renderIsland: () => null,
      config: {},
      model: {
        entry: {
          slug: "demo",
          type: "post",
          title: `<script>alert("title")</script>`,
          updatedAt: "2026-04-01",
          author: { displayName: `<b>Alice</b>` },
        },
        extras: {
          entryNotice: {
            enabledOnPosts: true,
            enabledOnPages: false,
            template: `<style>.n{color:inherit}</style><div class="n" style="background:url(https://cdn.example.com/bg.png)"><svg><animate attributeName="opacity" values="0;1" dur="1s" /></svg><a href="{post.url}">{post.title}</a><span>{post.author}</span><em>{site.name}</em><button type="button" onclick="copy()">Copy</button></div>`,
          },
        },
      },
    });

    expect(html).toBe(
      `<aside class="rin-entry-notice" data-rin-entry-notice=""><style>.n{color:inherit}</style><div class="n" style="background:url(https://cdn.example.com/bg.png)"><svg><animate attributeName="opacity" values="0;1" dur="1s" /></svg><a href="https://blog.example.com/zh-cn/post/demo">&lt;script&gt;alert(&quot;title&quot;)&lt;/script&gt;</a><span>&lt;b&gt;Alice&lt;/b&gt;</span><em>Demo &lt;img src=x onerror=alert(1)&gt;</em><button type="button" onclick="copy()">Copy</button></div></aside>`,
    );
  });

  it("skips rendering when template is empty or mode is not entry", () => {
    const harness = setupSsrHarness();
    const common = {
      url: new URL("https://blog.example.com/post/demo"),
      site: { siteName: "Demo", locale: "en", defaultLocale: "en" },
      renderIsland: () => null,
      config: {},
      model: {
        entry: { slug: "demo", type: "post", title: "Demo", updatedAt: "2026-04-01" },
        extras: {
          entryNotice: { enabledOnPosts: true, enabledOnPages: true, template: "   " },
        },
      },
    };

    expect(harness.renderAfterProse({ ...common, mode: "entry" })).toBeNull();
    expect(
      harness.renderAfterProse({
        ...common,
        mode: "home",
        model: {
          ...common.model,
          extras: {
            entryNotice: { enabledOnPosts: true, enabledOnPages: true, template: "<p>Hi</p>" },
          },
        },
      }),
    ).toBeNull();
  });

  it("prefers entry.path and formats dates in site.timezone during SSR", () => {
    const harness = setupSsrHarness();
    const html = harness.renderAfterProse({
      mode: "entry",
      url: new URL("https://blog.example.com/zh-cn/2026/12/hello"),
      site: {
        siteName: "Demo",
        locale: "zh-CN",
        defaultLocale: "en",
        timezone: "Asia/Shanghai",
      },
      renderIsland: () => null,
      config: {},
      model: {
        entry: {
          slug: "hello",
          type: "post",
          path: "/2026/12/hello",
          title: "Hello",
          publishedAt: "2026-12-19T16:30:00.000Z",
          updatedAt: "2026-12-19T23:59:59.000Z",
        },
        extras: {
          entryNotice: {
            enabledOnPosts: true,
            enabledOnPages: false,
            template: "<div>{post.url}|{post.publishedAt}|{post.updatedAt}</div>",
          },
        },
      },
    });

    expect(html).toBe(
      `<aside class="rin-entry-notice" data-rin-entry-notice=""><div>https://blog.example.com/zh-cn/2026/12/hello|2026-12-20|2026-12-20</div></aside>`,
    );
  });
});
