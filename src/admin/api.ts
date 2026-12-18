import { apiRequest, mutateJson } from "@openrin/admin-runtime";
import type { EntryNoticeConfig } from "../lib/types.ts";

export const entryNoticeApi = {
  getConfig(): Promise<EntryNoticeConfig> {
    return apiRequest<EntryNoticeConfig>("/api/v1/admin/entry-notice", {
      method: "GET",
    });
  },

  updateConfig(input: EntryNoticeConfig): Promise<EntryNoticeConfig> {
    return mutateJson<EntryNoticeConfig>("PUT", "/api/v1/admin/entry-notice", input);
  },
};
