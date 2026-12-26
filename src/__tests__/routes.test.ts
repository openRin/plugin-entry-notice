import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import { Router } from "@openrin/contracts/router";
import type { ServerEnv } from "@openrin/server";
import { AppError } from "@openrin/server/errors";
import {
  DEFAULT_ENTRY_NOTICE_CONFIG,
  ENTRY_NOTICE_MAX_TEMPLATE_LENGTH,
  ENTRY_NOTICE_SETTING_KEY,
} from "../lib/types.ts";
import { createEntryNoticeRoutes } from "../server/routes.ts";
import { isD1ReadOnlyOrQuotaError, isMissingSiteSettingsTableError } from "../server/storage.ts";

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

  it("preserves site-owner raw HTML templates verbatim on write (style, SVG SMIL, buttons, background url)", async () => {
    const { d1, raw } = createSqliteD1();
    const app = createTestApp(d1, "admin");

    const ownerTemplate = [
      `<style>.rin-entry-notice-card { background: url(https://cdn.example.com/bg.png); }</style>`,
      `<div class="rin-entry-notice-card" style="background:url(https://cdn.example.com/card.webp)">`,
      `<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"><animate attributeName="r" values="4;5;4" dur="2s" repeatCount="indefinite" /><set attributeName="fill" to="blue" begin="click" /></circle></svg>`,
      `<p><strong>{post.title}</strong> by <span>{{post.author}}</span></p>`,
      `<a href="{{post.url}}">Permalink</a>`,
      `<button type="button" onclick="navigator.clipboard.writeText(location.href)">Copy</button>`,
      `</div>`,
    ].join("");

    const putRes = await app.fetch(
      new Request("http://test/v1/admin/entry-notice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabledOnPosts: true,
          enabledOnPages: false,
          template: ownerTemplate,
        }),
      }),
    );

    expect(putRes.status).toBe(200);
    const saved = (await putRes.json()) as { template: string };
    const storedRow = raw
      .query("SELECT value_json FROM site_settings WHERE key = ?")
      .get(ENTRY_NOTICE_SETTING_KEY) as { value_json: string } | null;
    const stored = JSON.parse(storedRow?.value_json ?? "{}") as { template: string };

    expect(saved.template).toBe(ownerTemplate);
    expect(stored.template).toBe(ownerTemplate);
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

  it("propagates D1 read errors instead of silently returning empty defaults", async () => {
    const failingD1 = {
      prepare: () => ({
        bind: () => ({
          async first() {
            throw new Error("D1_ERROR: database temporarily unavailable");
          },
        }),
      }),
    } as unknown as D1Database;

    const app = createTestApp(failingD1, "admin");
    const res = await app.fetch(new Request("http://test/v1/admin/entry-notice"));
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error?: { code?: string; message?: string } };
    expect(body.error?.code).toBe("INTERNAL");
    expect(body.error?.message).toContain("database temporarily unavailable");
  });

  it("skips D1 write and cache_epoch bump when saving unchanged normalized config", async () => {
    const { d1, raw } = createSqliteD1();
    const originalBatch = d1.batch.bind(d1);
    let batchCalls = 0;
    (d1 as { batch: typeof d1.batch }).batch = async (stmts) => {
      batchCalls += 1;
      return originalBatch(stmts);
    };

    const app = createTestApp(d1, "admin");
    const payload = {
      enabledOnPosts: true,
      enabledOnPages: false,
      template: "<div>Unchanged test {post.title}</div>",
    };

    const firstPut = await app.fetch(
      new Request("http://test/v1/admin/entry-notice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    );
    expect(firstPut.status).toBe(200);
    expect(await firstPut.json()).toEqual(payload);
    expect(batchCalls).toBe(1);

    const epochAfterFirst = Number(
      (
        raw.query("SELECT value_json FROM site_settings WHERE key = 'cache.epoch'").get() as {
          value_json: string;
        }
      ).value_json,
    );

    const secondPut = await app.fetch(
      new Request("http://test/v1/admin/entry-notice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template: payload.template,
          enabledOnPages: payload.enabledOnPages,
          enabledOnPosts: payload.enabledOnPosts,
        }),
      }),
    );
    expect(secondPut.status).toBe(200);
    expect(await secondPut.json()).toEqual(payload);
    expect(batchCalls).toBe(1);

    const epochAfterSecond = Number(
      (
        raw.query("SELECT value_json FROM site_settings WHERE key = 'cache.epoch'").get() as {
          value_json: string;
        }
      ).value_json,
    );
    expect(epochAfterSecond).toBe(epochAfterFirst);

    // Changing a field still persists and bumps cache_epoch.
    const updatedPayload = { ...payload, enabledOnPages: true };
    const thirdPut = await app.fetch(
      new Request("http://test/v1/admin/entry-notice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedPayload),
      }),
    );
    expect(thirdPut.status).toBe(200);
    expect(batchCalls).toBe(2);
    const epochAfterThird = Number(
      (
        raw.query("SELECT value_json FROM site_settings WHERE key = 'cache.epoch'").get() as {
          value_json: string;
        }
      ).value_json,
    );
    expect(epochAfterThird).toBeGreaterThan(epochAfterSecond);

    // Legacy row mistakenly marked is_public=1 is repaired even when JSON matches.
    raw.query("UPDATE site_settings SET is_public = 1 WHERE key = ?").run(ENTRY_NOTICE_SETTING_KEY);
    const repairPut = await app.fetch(
      new Request("http://test/v1/admin/entry-notice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedPayload),
      }),
    );
    expect(repairPut.status).toBe(200);
    expect(batchCalls).toBe(3);
    const repairedRow = raw
      .query("SELECT is_public FROM site_settings WHERE key = ?")
      .get(ENTRY_NOTICE_SETTING_KEY) as { is_public: number } | null;
    expect(repairedRow?.is_public).toBe(0);
  });

  it("returns default config on GET / when site_settings table is missing (including wrapped cause)", async () => {
    const missingErrors = [
      new Error("D1_ERROR: no such table: site_settings"),
      new Error("query failed", { cause: new Error("no such table: site_settings") }),
    ];

    for (const err of missingErrors) {
      const missingD1 = {
        prepare: () => ({
          bind: () => ({
            async first() {
              throw err;
            },
          }),
        }),
      } as unknown as D1Database;

      const app = createTestApp(missingD1, "admin");
      const res = await app.fetch(new Request("http://test/v1/admin/entry-notice"));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(DEFAULT_ENTRY_NOTICE_CONFIG);
    }
  });

  it("returns 503 with X-Rin-Degraded on PUT / for D1 quota or read-only errors", async () => {
    const quotaErrors = [
      new Error("D1_ERROR: daily row write limit exceeded"),
      new Error("D1_ERROR: write quota exceeded"),
      new Error("batch failed", { cause: new Error("attempt to write a readonly database") }),
      new Error("SQLITE_READONLY"),
    ];

    const payload = {
      enabledOnPosts: true,
      enabledOnPages: false,
      template: "<p>Quota test</p>",
    };

    for (const err of quotaErrors) {
      const quotaD1 = {
        prepare: () => ({
          bind: () => ({
            async first() {
              return null;
            },
          }),
        }),
        async batch() {
          throw err;
        },
      } as unknown as D1Database;

      const app = createTestApp(quotaD1, "admin");
      const res = await app.fetch(
        new Request("http://test/v1/admin/entry-notice", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );
      expect(res.status).toBe(503);
      expect(res.headers.get("X-Rin-Degraded")).toBe("d1-write-quota");
      expect(res.headers.get("X-Rin-Skip-D1-Bookmark")).toBe("1");
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      const body = (await res.json()) as { error?: { code?: string; messageKey?: string } };
      expect(body.error?.code).toBe("SERVICE_UNAVAILABLE");
      expect(body.error?.messageKey).toBe("entryNotice.writeQuotaExceeded");
    }

    // Non-quota unexpected errors must still propagate as 500 without X-Rin-Degraded.
    const unexpectedD1 = {
      prepare: () => ({
        bind: () => ({
          async first() {
            return null;
          },
        }),
      }),
      async batch() {
        throw new Error("D1_ERROR: unexpected constraint failure");
      },
    } as unknown as D1Database;
    const unexpectedApp = createTestApp(unexpectedD1, "admin");
    const errRes = await unexpectedApp.fetch(
      new Request("http://test/v1/admin/entry-notice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    );
    expect(errRes.status).toBe(500);
    expect(errRes.headers.get("X-Rin-Degraded")).toBeNull();
  });

  it("bounds error cause traversal and handles cyclic causes safely", () => {
    const cyclic = new Error("wrap") as Error & { cause?: unknown };
    cyclic.cause = cyclic;
    expect(isD1ReadOnlyOrQuotaError(cyclic)).toBe(false);
    expect(isMissingSiteSettingsTableError(cyclic)).toBe(false);

    // Depth 5 (nodes 0..4) matches; depth 6 (node 5) stops before reaching root.
    const rootQuota = new Error("SQLITE_READONLY");
    let withinDepth: Error = rootQuota;
    for (let i = 0; i < 4; i += 1) {
      withinDepth = new Error(`wrap-${i}`, { cause: withinDepth });
    }
    expect(isD1ReadOnlyOrQuotaError(withinDepth)).toBe(true);
    const beyondDepth = new Error("wrap-too-deep", { cause: withinDepth });
    expect(isD1ReadOnlyOrQuotaError(beyondDepth)).toBe(false);
  });
});
