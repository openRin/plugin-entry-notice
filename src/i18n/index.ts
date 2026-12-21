import type { AssertExactDictionary, FlattenDictionaryKeys } from "@openrin/i18n";
import { entryNoticeAdmin as enAdmin } from "./dictionaries/en.ts";
import { entryNoticeAdmin as jaAdmin } from "./dictionaries/ja.ts";
import { entryNoticeAdmin as zhCNAdmin } from "./dictionaries/zh-CN.ts";
import { entryNoticeAdmin as zhTWAdmin } from "./dictionaries/zh-TW.ts";

type _ExactZhCNAdmin = AssertExactDictionary<typeof enAdmin, typeof zhCNAdmin>;
type _ExactZhTWAdmin = AssertExactDictionary<typeof enAdmin, typeof zhTWAdmin>;
type _ExactJaAdmin = AssertExactDictionary<typeof enAdmin, typeof jaAdmin>;

export type _EntryNoticeAdminParityChecked = [
  _ExactZhCNAdmin,
  _ExactZhTWAdmin,
  _ExactJaAdmin,
];

export type EntryNoticeTranslationKey = FlattenDictionaryKeys<typeof enAdmin>;

type EntryNoticeKeyMap = {
  readonly [K in EntryNoticeTranslationKey]: true;
};

declare module "@openrin/i18n" {
  interface I18nKeyRegistry extends EntryNoticeKeyMap {}
}

export const ENTRY_NOTICE_ADMIN_DICTIONARIES = {
  en: enAdmin,
  "zh-CN": zhCNAdmin,
  "zh-TW": zhTWAdmin,
  ja: jaAdmin,
} as const;
