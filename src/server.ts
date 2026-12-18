import { defineServerPlugin } from "@openrin/plugin-kernel/server";
import { registerEntryNoticeServerErrors } from "./server/errors.ts";

registerEntryNoticeServerErrors();

export const entryNoticeServerPlugin = defineServerPlugin({
  id: "entry-notice",
  name: "Entry Notice",
  description:
    "Configurable per-post and per-page content/copyright notice block rendered below article prose",
  defaultEnabled: true,
  inject: { required: ["router"] },
  apply(ctx) {
    registerEntryNoticeServerErrors();
    const router = ctx.require("router");
    ctx.onDispose(
      router.lazy("/v1/admin/entry-notice", () =>
        import("./server/routes.ts").then((m) => m.createEntryNoticeRoutes()),
      ),
    );
  },
});

export default entryNoticeServerPlugin;
