import { Router } from "@openrin/contracts/router";
import type { ServerEnv } from "@openrin/server";
import { requirePermission } from "@openrin/server/auth";
import { localizedErrorPayload, validateJson } from "@openrin/server/errors";
import { type EntryNoticeConfigInput, EntryNoticeConfigSchema } from "../lib/types.ts";
import { registerEntryNoticeServerErrors } from "./errors.ts";
import {
  isD1ReadOnlyOrQuotaError,
  readEntryNoticeConfig,
  writeEntryNoticeConfig,
} from "./storage.ts";

export function createEntryNoticeRoutes() {
  registerEntryNoticeServerErrors();
  const app = new Router<ServerEnv>();
  app.use("*", requirePermission("site:manage"));

  app.get("/", async (c) => {
    const config = await readEntryNoticeConfig(c.get("rawDb"));
    return c.json(config);
  });

  app.put("/", validateJson(EntryNoticeConfigSchema, "entryNotice.invalidPayload"), async (c) => {
    const input = c.req.valid<EntryNoticeConfigInput>("json");
    try {
      const saved = await writeEntryNoticeConfig(c.get("rawDb"), input);
      return c.json(saved);
    } catch (err) {
      if (!isD1ReadOnlyOrQuotaError(err)) {
        throw err;
      }
      console.warn("[entry-notice] config save degraded due to D1 quota/read-only:", err);
      // Set header directly for compatibility across @openrin/server 1.2.2 (cache-scope) and newer (d1-session).
      c.header("X-Rin-Skip-D1-Bookmark", "1");
      c.header("Cache-Control", "no-store");
      c.header("X-Rin-Degraded", "d1-write-quota");
      const payload = await localizedErrorPayload(
        c,
        "INTERNAL_ERROR",
        "entryNotice.writeQuotaExceeded",
      );
      return c.json(
        {
          error: {
            ...payload.error,
            code: "SERVICE_UNAVAILABLE",
          },
        },
        503,
      );
    }
  });

  return app;
}
