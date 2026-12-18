import { defineAdminPlugin } from "@openrin/plugin-kernel/admin";
import EntryNoticeSettingsSection from "./admin/EntryNoticeSettingsSection.vue";
import { loadEntryNoticeAdminLocale } from "./i18n/admin-async.ts";

export const entryNoticeAdminPlugin = defineAdminPlugin({
  id: "entry-notice",
  inject: ["admin"],
  apply(ctx) {
    const admin = ctx.require("admin");
    ctx.onDispose(admin.addLocaleLoader(loadEntryNoticeAdminLocale));
    ctx.onDispose(
      admin.addSlot("settings:sections", {
        id: "entry-notice-settings",
        component: EntryNoticeSettingsSection,
        order: 25,
      }),
    );
  },
});

export default entryNoticeAdminPlugin;
