import { isStoredJsonUnchanged, upsertSiteSettingsWithEpochBump } from "@openrin/core";
import {
  DEFAULT_ENTRY_NOTICE_CONFIG,
  ENTRY_NOTICE_SETTING_KEY,
  type EntryNoticeConfig,
  normalizeEntryNoticeConfig,
  parseEntryNoticeConfigJson,
} from "../lib/types.ts";

const MISSING_SITE_SETTINGS_RE = /no such table:\s*site_settings/i;
// Local helper kept here because @openrin/server@1.2.2 does not export isD1ReadOnlyOrQuotaError.
const D1_READONLY_OR_QUOTA_RE =
  /\bD1_ERROR\b.*(?:daily row (?:write|read) limit|quota|exceeded.*limit|storage limit|free tier)|attempt to write a readonly database|SQLITE_READONLY|database is read-only|cannot write/i;

function matchesErrorChain(err: unknown, pattern: RegExp): boolean {
  let current: unknown = err;
  const seen = new Set<object>();
  for (let depth = 0; current != null && depth < 5; depth += 1) {
    if (typeof current === "object") {
      if (seen.has(current)) break;
      seen.add(current);
    }
    const msg = current instanceof Error ? current.message : String(current);
    if (pattern.test(msg)) return true;
    current =
      typeof current === "object" && "cause" in current
        ? (current as { cause?: unknown }).cause
        : undefined;
  }
  return false;
}

export function isMissingSiteSettingsTableError(err: unknown): boolean {
  return matchesErrorChain(err, MISSING_SITE_SETTINGS_RE);
}

export function isD1ReadOnlyOrQuotaError(err: unknown): boolean {
  return matchesErrorChain(err, D1_READONLY_OR_QUOTA_RE);
}

export async function readEntryNoticeConfig(db: D1Database): Promise<EntryNoticeConfig> {
  let row: { value_json?: string } | null;
  try {
    row = await db
      .prepare("SELECT value_json FROM site_settings WHERE key = ? LIMIT 1")
      .bind(ENTRY_NOTICE_SETTING_KEY)
      .first<{ value_json?: string }>();
  } catch (err) {
    if (isMissingSiteSettingsTableError(err)) {
      return DEFAULT_ENTRY_NOTICE_CONFIG;
    }
    throw err;
  }
  if (!row) {
    return DEFAULT_ENTRY_NOTICE_CONFIG;
  }
  return parseEntryNoticeConfigJson(row.value_json);
}

export async function writeEntryNoticeConfig(
  db: D1Database,
  input: EntryNoticeConfig,
): Promise<EntryNoticeConfig> {
  const normalized = normalizeEntryNoticeConfig(input);
  const existingRow = await db
    .prepare("SELECT value_json, is_public FROM site_settings WHERE key = ? LIMIT 1")
    .bind(ENTRY_NOTICE_SETTING_KEY)
    .first<{ value_json?: string; is_public?: number }>();
  if (existingRow?.is_public !== 1 && isStoredJsonUnchanged(existingRow?.value_json, normalized)) {
    return parseEntryNoticeConfigJson(existingRow?.value_json);
  }
  await upsertSiteSettingsWithEpochBump(db, [
    {
      key: ENTRY_NOTICE_SETTING_KEY,
      value: normalized,
      isPublic: false,
    },
  ]);
  return normalized;
}
