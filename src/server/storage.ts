import { upsertSiteSettingsWithEpochBump } from "@openrin/core";
import { sanitizeRenderedHtml } from "@openrin/markdown/edge";
import {
  hasRawHtmlNoticeTemplate,
  maskNoticePlaceholders,
  restoreNoticePlaceholders,
  sanitizeNoticeHtml,
} from "../lib/render-notice.ts";
import {
  DEFAULT_ENTRY_NOTICE_CONFIG,
  ENTRY_NOTICE_SETTING_KEY,
  type EntryNoticeConfig,
  normalizeEntryNoticeConfig,
  parseEntryNoticeConfigJson,
} from "../lib/types.ts";

export async function sanitizeNoticeTemplateForStorage(template: string): Promise<string> {
  if (!template.trim() || !hasRawHtmlNoticeTemplate(template)) {
    return template;
  }
  const { masked, prefix, placeholders } = maskNoticePlaceholders(template.trim());
  const sdkSanitized = await sanitizeRenderedHtml(masked);
  const restored = restoreNoticePlaceholders(sdkSanitized, prefix, placeholders);
  return sanitizeNoticeHtml(restored);
}

export async function readEntryNoticeConfig(db: D1Database): Promise<EntryNoticeConfig> {
  try {
    const row = await db
      .prepare("SELECT value_json FROM site_settings WHERE key = ? LIMIT 1")
      .bind(ENTRY_NOTICE_SETTING_KEY)
      .first<{ value_json?: string }>();
    return parseEntryNoticeConfigJson(row?.value_json);
  } catch {
    return DEFAULT_ENTRY_NOTICE_CONFIG;
  }
}

export async function writeEntryNoticeConfig(
  db: D1Database,
  input: EntryNoticeConfig,
): Promise<EntryNoticeConfig> {
  const normalized = normalizeEntryNoticeConfig(input);
  const sanitizedConfig: EntryNoticeConfig = {
    ...normalized,
    template: await sanitizeNoticeTemplateForStorage(normalized.template),
  };
  await upsertSiteSettingsWithEpochBump(db, [
    {
      key: ENTRY_NOTICE_SETTING_KEY,
      value: sanitizedConfig,
      isPublic: false,
    },
  ]);
  return sanitizedConfig;
}
