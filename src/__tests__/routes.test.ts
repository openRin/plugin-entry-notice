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
    expect(savedRow?.is_public).toBe(1);
    expect(JSON.parse(savedRow?.value_json ?? "{}")).toEqual(payload);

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
});
