import type { TranslationSections } from "@openrin/i18n/async";
import type {} from "./index.ts";

export async function loadEntryNoticeAdminLocale(locale: string): Promise<TranslationSections> {
  switch (locale) {
    case "zh-TW":
      return (await import("./dictionaries/zh-TW.ts")).entryNoticeAdmin;
    case "en":
      return (await import("./dictionaries/en.ts")).entryNoticeAdmin;
    case "ja":
      return (await import("./dictionaries/ja.ts")).entryNoticeAdmin;
    default:
      return (await import("./dictionaries/zh-CN.ts")).entryNoticeAdmin;
  }
}
