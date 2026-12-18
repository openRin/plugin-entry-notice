import { Router } from "@openrin/contracts/router";
import type { ServerEnv } from "@openrin/server";
import { requirePermission } from "@openrin/server/auth";
import { setCacheScope } from "@openrin/server/cache-scope";
import { validateJson } from "@openrin/server/errors";
import { type EntryNoticeConfigInput, EntryNoticeConfigSchema } from "../lib/types.ts";
import { registerEntryNoticeServerErrors } from "./errors.ts";
import { readEntryNoticeConfig, writeEntryNoticeConfig } from "./storage.ts";

export function createEntryNoticeRoutes() {
  registerEntryNoticeServerErrors();
  const app = new Router<ServerEnv>();
  app.use("*", requirePermission("site:manage"));

  app.get("/", async (c) => {
    const config = await readEntryNoticeConfig(c.get("rawDb"));
    return c.json(config);
  });

  app.put(
    "/",
    validateJson(EntryNoticeConfigSchema, "entryNotice.invalidPayload"),
    async (c) => {
      const input = c.req.valid<EntryNoticeConfigInput>("json");
      const saved = await writeEntryNoticeConfig(c.get("rawDb"), input);
      setCacheScope(c, "full");
      return c.json(saved);
    },
  );

  return app;
}
