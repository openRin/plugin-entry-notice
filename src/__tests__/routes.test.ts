import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import { Router } from "@openrin/contracts/router";
import type { ServerEnv } from "@openrin/server";
import { CACHE_SCOPE_HEADER } from "@openrin/server/cache-scope";
import { AppError } from "@openrin/server/errors";
import {
  DEFAULT_ENTRY_NOTICE_CONFIG,
  ENTRY_NOTICE_MAX_TEMPLATE_LENGTH,
  ENTRY_NOTICE_SETTING_KEY,
} from "../lib/types.ts";
import { createEntryNoticeRoutes } from "../server/routes.ts";

function createSqliteD1(): { d1: D1Database; raw: Database } {
  const raw = new Database(":memory:");
  raw.exec(`
    CREATE TABLE site_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `);

  const wrapStatement = (sql: string, args: unknown[] = []) => ({
    bind: (...next: unknown[]) => wrapStatement(sql, next),
    async first<T>() {
      return (raw.query(sql).get(...(args as never[])) as T | null) ?? null;
    },
    async all<T>() {
      const results = raw.query(sql).all(...(args as never[])) as T[];
      return { results, success: true };
    },
    async run() {
      raw.query(sql).run(...(args as never[]));
      return { success: true };
    },
  });

  const d1 = {
    prepare: (sql: string) => wrapStatement(sql),
    async batch(stmts: Array<{ all: () => Promise<unknown> }>) {
      const out = [];
      for (const stmt of stmts) {
        out.push(await stmt.all());
      }
      return out;
    },
  } as unknown as D1Database;

  return { d1, raw };
}

function createTestApp(d1: D1Database, role: "admin" | "user" | null) {
  const root = new Router<ServerEnv>();
  root.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json({ error: { code: err.code, message: err.message } }, err.status as never);
    }
    return c.json({ error: { code: "INTERNAL", message: String(err) } }, 500);
  });
  root.use("*", async (c, next) => {
    c.set("rawDb", d1);
    c.set(
      "user",
      role
        ? {
            id: 1,
            username: role,
            displayName: role,
            email: null,
            avatarUrl: null,
            role,
            status: "active",
            createdAt: "2026-04-01T00:00:00Z",
          }
        : null,
    );
    await next();
  });
  root.route("/v1/admin/entry-notice", createEntryNoticeRoutes());
  return root;
}

describe("entry-notice admin routes", () => {
  it("enforces admin site:manage authentication", async () => {
    const { d1 } = createSqliteD1();

    const anonApp = createTestApp(d1, null);
    const anonRes = await anonApp.fetch(new Request("http://test/v1/admin/entry-notice"));
    expect(anonRes.status).toBe(401);

    const userApp = createTestApp(d1, "user");
    const userRes = await userApp.fetch(new Request("http://test/v1/admin/entry-notice"));
    expect(userRes.status).toBe(403);
  });

  it("reads defaults, saves validated config to site_settings, bumps cache epoch, and sets full cache scope", async () => {
    const { d1, raw } = createSqliteD1();
    const app = createTestApp(d1, "admin");

    const initialRes = await app.fetch(new Request("http://test/v1/admin/entry-notice"));
    expect(initialRes.status).toBe(200);
    expect(await initialRes.json()).toEqual(DEFAULT_ENTRY_NOTICE_CONFIG);

    const payload = {
      enabledOnPosts: true,
      enabledOnPages: false,
      template: "<div>Notice for {post.title}</div>",
    };

    const putRes = await app.fetch(
      new Request("http://test/v1/admin/entry-notice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    );

    expect(putRes.status).toBe(200);
    expect(putRes.headers.get(CACHE_SCOPE_HEADER)).toBe("full");
    expect(await putRes.json()).toEqual(payload);

    const savedRow = raw
      .query("SELECT value_json, is_public FROM site_settings WHERE key = ?")
      .get(ENTRY_NOTICE_SETTING_KEY) as { value_json: string; is_public: number } | null;
    expect(savedRow?.is_public).toBe(0);
    expect(JSON.parse(savedRow?.value_json ?? "{}")).toEqual(payload);

    const publicRows = raw
      .query("SELECT key FROM site_settings WHERE is_public = 1")
      .all() as Array<{ key: string }>;
    expect(publicRows.some((row) => row.key === ENTRY_NOTICE_SETTING_KEY)).toBe(false);

    const epochRow = raw
      .query("SELECT value_json FROM site_settings WHERE key = 'cache.epoch'")
      .get() as { value_json: string } | null;
    expect(Number(epochRow?.value_json)).toBeGreaterThanOrEqual(2);

    const getRes = await app.fetch(new Request("http://test/v1/admin/entry-notice"));
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toEqual(payload);
  });

  it("rejects invalid payloads and oversized templates", async () => {
    const { d1 } = createSqliteD1();
    const app = createTestApp(d1, "admin");

    const badTypeRes = await app.fetch(
      new Request("http://test/v1/admin/entry-notice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabledOnPosts: "yes", enabledOnPages: false, template: "" }),
      }),
    );
    expect(badTypeRes.status).toBe(400);

    const tooLongRes = await app.fetch(
      new Request("http://test/v1/admin/entry-notice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabledOnPosts: true,
          enabledOnPages: false,
          template: "x".repeat(ENTRY_NOTICE_MAX_TEMPLATE_LENGTH + 1),
        }),
      }),
    );
    expect(tooLongRes.status).toBe(400);
  });

  it("sanitizes raw HTML templates on write while preserving valid placeholders and safe HTML", async () => {
    const { d1, raw } = createSqliteD1();
    const app = createTestApp(d1, "admin");

    const dirtyTemplate = [
      `<div class="rin-entry-notice-card" onclick="alert(1)">`,
      `<script>alert("{{post.title}}")</script>`,
      `<iframe src="https://evil.example/embed"></iframe>`,
      `<style>body { display: none; }</style>`,
      `<object data="https://evil.example/obj"></object><embed src="https://evil.example/emb">`,
      `<p><strong>{post.title}</strong> by <span>{{post.author}}</span></p>`,
      `<p><a href="{{url}}">Valid</a> <a href="javascript:{{url}}">Bad1</a> <a href="vbscript:msgbox(1)">Bad2</a> <a href="data:text/html,<script>alert(1)</script>">Bad3</a> <a href="jav&#x09;ascript:alert(1)">Bad4</a></p>`,
      `<img src="https://example.com/badge.png" onerror="{{post.author}}">`,
      `<img src=x onerror=alert(1)<>`,
      `<svg><set attributeName="href" to="javascript:alert(1)"></svg>`,
      `<p style="background:\\75 rl(javascript:alert(1))">Styled</p>`,
      `</div>`,
    ].join("");

    const putRes = await app.fetch(
      new Request("http://test/v1/admin/entry-notice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabledOnPosts: true,
          enabledOnPages: false,
          template: dirtyTemplate,
        }),
      }),
    );

    expect(putRes.status).toBe(200);
    const saved = (await putRes.json()) as { template: string };
    const storedRow = raw
      .query("SELECT value_json FROM site_settings WHERE key = ?")
      .get(ENTRY_NOTICE_SETTING_KEY) as { value_json: string } | null;
    const stored = JSON.parse(storedRow?.value_json ?? "{}") as { template: string };

    expect(saved.template).toBe(stored.template);
    expect(saved.template).not.toMatch(/<script|<iframe|<style|<object|<embed/i);
    expect(saved.template).not.toMatch(/onclick|onerror|javascript:|vbscript:|data:text\/html/i);
    expect(saved.template).toContain(`<div class="rin-entry-notice-card">`);
    expect(saved.template).toContain(`<strong>{post.title}</strong>`);
    expect(saved.template).toContain(`<span>{{post.author}}</span>`);
    expect(saved.template).toContain(`<a href="{{url}}">Valid</a>`);
    expect(saved.template).toContain(`<a>Bad1</a>`);
    expect(saved.template).toContain(`<a>Bad2</a>`);
    expect(saved.template).toContain(`<a>Bad3</a>`);
    expect(saved.template).toContain(`<a>Bad4</a>`);
    expect(saved.template).toContain(`<img src="https://example.com/badge.png">`);
    expect(saved.template).not.toMatch(/<img[^>]*onerror/i);
    expect(saved.template).not.toMatch(/<set\b/i);
    expect(saved.template).toContain(`<p>Styled</p>`);
  });

  it("preserves plain Markdown templates without mangling comparison operators on write", async () => {
    const { d1 } = createSqliteD1();
    const app = createTestApp(d1, "admin");
    const markdown = "**{post.title}** (a < b and c > d)\n\nRead on [{site.name}]({{post.url}})";

    const putRes = await app.fetch(
      new Request("http://test/v1/admin/entry-notice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabledOnPosts: true,
          enabledOnPages: false,
          template: markdown,
        }),
      }),
    );

    expect(putRes.status).toBe(200);
    const saved = (await putRes.json()) as { template: string };
    expect(saved.template).toBe(markdown);
  });
});
