import {
  type AssertExactDictionary,
  type FlattenDictionaryKeys,
  registerTranslations,
} from "@openrin/i18n";
import { entryNoticeAdmin as enAdmin } from "./dictionaries/en.ts";
import { entryNoticeAdmin as jaAdmin } from "./dictionaries/ja.ts";
import { entryNoticeAdmin as zhCNAdmin } from "./dictionaries/zh-CN.ts";
import { entryNoticeAdmin as zhTWAdmin } from "./dictionaries/zh-TW.ts";

type _ExactZhCNAdmin = AssertExactDictionary<typeof enAdmin, typeof zhCNAdmin>;
type _ExactZhTWAdmin = AssertExactDictionary<typeof enAdmin, typeof zhTWAdmin>;
type _ExactJaAdmin = AssertExactDictionary<typeof enAdmin, typeof jaAdmin>;
void (null as unknown as _ExactZhCNAdmin | _ExactZhTWAdmin | _ExactJaAdmin);

export type EntryNoticeTranslationKey = FlattenDictionaryKeys<typeof enAdmin>;

type EntryNoticeKeyMap = {
  readonly [K in EntryNoticeTranslationKey]: true;
};

declare module "@openrin/i18n" {
  interface I18nKeyRegistry extends EntryNoticeKeyMap {}
}

let registered = false;

export function registerEntryNoticeI18n(): void {
  if (registered) return;
  registered = true;
  registerTranslations("en", enAdmin);
  registerTranslations("zh-CN", zhCNAdmin);
  registerTranslations("zh-TW", zhTWAdmin);
  registerTranslations("ja", jaAdmin);
}

export const ENTRY_NOTICE_ADMIN_DICTIONARIES = {
  en: enAdmin,
  "zh-CN": zhCNAdmin,
  "zh-TW": zhTWAdmin,
  ja: jaAdmin,
} as const;
