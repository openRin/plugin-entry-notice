import type { SupportedLocale } from "@openrin/contracts/lite";
import type { AssertExactFlatKeys } from "@openrin/i18n";
import { registerServerErrors } from "@openrin/i18n/errors";

const ENTRY_NOTICE_ERRORS_EN = {
  "entryNotice.invalidPayload": "Invalid entry notice settings payload",
  "entryNotice.writeQuotaExceeded":
    "Database write quota exceeded or read-only mode is active; please try again later",
} as const;

export type EntryNoticeServerErrorKey = keyof typeof ENTRY_NOTICE_ERRORS_EN;

const ENTRY_NOTICE_ERRORS_ZH_CN = {
  "entryNotice.invalidPayload": "文章内容声明配置参数无效",
  "entryNotice.writeQuotaExceeded": "数据库写入配额已耗尽或处于只读状态，请稍后再试",
} as const;

const ENTRY_NOTICE_ERRORS_ZH_TW = {
  "entryNotice.invalidPayload": "文章內容聲明設定參數無效",
  "entryNotice.writeQuotaExceeded": "資料庫寫入配額已耗盡或處於唯讀狀態，請稍後再試",
} as const;

const ENTRY_NOTICE_ERRORS_JA = {
  "entryNotice.invalidPayload": "記事注記の設定パラメータが無効です",
  "entryNotice.writeQuotaExceeded":
    "データベースの書き込みクォータ超過または読み取り専用状態のため保存できません。しばらくしてから再試行してください",
} as const;

type _AssertZhCnErrors = AssertExactFlatKeys<
  typeof ENTRY_NOTICE_ERRORS_EN,
  typeof ENTRY_NOTICE_ERRORS_ZH_CN
>;
type _AssertZhTwErrors = AssertExactFlatKeys<
  typeof ENTRY_NOTICE_ERRORS_EN,
  typeof ENTRY_NOTICE_ERRORS_ZH_TW
>;
type _AssertJaErrors = AssertExactFlatKeys<
  typeof ENTRY_NOTICE_ERRORS_EN,
  typeof ENTRY_NOTICE_ERRORS_JA
>;

export type _EntryNoticeServerErrorParityChecked = [
  _AssertZhCnErrors,
  _AssertZhTwErrors,
  _AssertJaErrors,
];

declare module "@openrin/i18n" {
  interface ServerErrorKeyRegistry extends Record<EntryNoticeServerErrorKey, true> {}
}

export const ENTRY_NOTICE_SERVER_ERRORS: Record<
  SupportedLocale,
  Record<EntryNoticeServerErrorKey, string>
> = {
  en: ENTRY_NOTICE_ERRORS_EN,
  "zh-CN": ENTRY_NOTICE_ERRORS_ZH_CN,
  "zh-TW": ENTRY_NOTICE_ERRORS_ZH_TW,
  ja: ENTRY_NOTICE_ERRORS_JA,
};

let registered = false;

export function registerEntryNoticeServerErrors(): void {
  if (registered) return;
  registered = true;
  registerServerErrors("en", ENTRY_NOTICE_ERRORS_EN);
  registerServerErrors("zh-CN", ENTRY_NOTICE_ERRORS_ZH_CN);
  registerServerErrors("zh-TW", ENTRY_NOTICE_ERRORS_ZH_TW);
  registerServerErrors("ja", ENTRY_NOTICE_ERRORS_JA);
}
