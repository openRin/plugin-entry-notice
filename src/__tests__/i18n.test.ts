import { describe, expect, it } from "bun:test";
import { loadEntryNoticeAdminLocale } from "../i18n/admin-async.ts";
import { ENTRY_NOTICE_ADMIN_DICTIONARIES } from "../i18n/index.ts";
import { ENTRY_NOTICE_SERVER_ERRORS } from "../server/errors.ts";

describe("entry-notice i18n parity", () => {
  it("keeps exact key parity across all 4 admin locale dictionaries", () => {
    const enKeys = Object.keys(ENTRY_NOTICE_ADMIN_DICTIONARIES.en.entryNotice).sort();
    for (const locale of ["zh-CN", "zh-TW", "ja"] as const) {
      const keys = Object.keys(ENTRY_NOTICE_ADMIN_DICTIONARIES[locale].entryNotice).sort();
      expect(keys).toEqual(enKeys);
      for (const value of Object.values(ENTRY_NOTICE_ADMIN_DICTIONARIES[locale].entryNotice)) {
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("loads all 4 locales asynchronously via loadEntryNoticeAdminLocale", async () => {
    for (const locale of ["en", "zh-CN", "zh-TW", "ja"] as const) {
      const sections = await loadEntryNoticeAdminLocale(locale);
      expect(sections).toEqual(ENTRY_NOTICE_ADMIN_DICTIONARIES[locale]);
    }
  });

  it("keeps exact key parity across all 4 server error dictionaries", () => {
    const enKeys = Object.keys(ENTRY_NOTICE_SERVER_ERRORS.en).sort();
    for (const locale of ["zh-CN", "zh-TW", "ja"] as const) {
      expect(Object.keys(ENTRY_NOTICE_SERVER_ERRORS[locale]).sort()).toEqual(enKeys);
    }
  });

  it("does not export legacy registerEntryNoticeI18n helper", async () => {
    const mod = (await import("../i18n/index.ts")) as Record<string, unknown>;
    expect("registerEntryNoticeI18n" in mod).toBe(false);
  });
});
