import * as v from "@openrin/contracts/validate";

export const ENTRY_NOTICE_SETTING_KEY = "entryNotice.config";
export const ENTRY_NOTICE_EXTRAS_KEY = "entryNotice";
export const ENTRY_NOTICE_MAX_TEMPLATE_LENGTH = 32_768;

export interface EntryNoticeConfig {
  readonly enabledOnPosts: boolean;
  readonly enabledOnPages: boolean;
  readonly template: string;
}

export const DEFAULT_ENTRY_NOTICE_CONFIG: EntryNoticeConfig = {
  enabledOnPosts: false,
  enabledOnPages: false,
  template: "",
};

export const EntryNoticeConfigSchema = v.object({
  enabledOnPosts: v.boolean(),
  enabledOnPages: v.boolean(),
  template: v.pipe(v.string(), v.maxLength(ENTRY_NOTICE_MAX_TEMPLATE_LENGTH)),
});

export type EntryNoticeConfigInput = v.InferOutput<typeof EntryNoticeConfigSchema>;

export function normalizeEntryNoticeConfig(raw: unknown): EntryNoticeConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return DEFAULT_ENTRY_NOTICE_CONFIG;
  }
  const record = raw as Record<string, unknown>;
  const template =
    typeof record.template === "string"
      ? record.template.slice(0, ENTRY_NOTICE_MAX_TEMPLATE_LENGTH)
      : "";
  return {
    enabledOnPosts: Boolean(record.enabledOnPosts),
    enabledOnPages: Boolean(record.enabledOnPages),
    template,
  };
}

export function parseEntryNoticeConfigJson(rawJson: string | null | undefined): EntryNoticeConfig {
  if (!rawJson) return DEFAULT_ENTRY_NOTICE_CONFIG;
  try {
    return normalizeEntryNoticeConfig(JSON.parse(rawJson));
  } catch {
    return DEFAULT_ENTRY_NOTICE_CONFIG;
  }
}

export function hasEntryNoticeConfigShape(value: unknown): value is Partial<EntryNoticeConfig> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.enabledOnPosts === "boolean" ||
    typeof r.enabledOnPages === "boolean" ||
    typeof r.template === "string"
  );
}
