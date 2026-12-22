import {
  type SettingsFormState,
  sessionState,
  toastApiError,
  useAdminI18n,
} from "@openrin/admin-runtime";
import { resolveEffectiveTimeZone } from "@openrin/contracts/lite";
import { normalizeLocaleTag } from "@openrin/i18n/routing";
import { sanitizeRenderedHtml } from "@openrin/markdown/browser";
import { toast } from "@openrin/ui";
import { computed, nextTick, onMounted, onUnmounted, type Ref, ref } from "vue";
import { buildSampleNoticeContext, getDefaultNoticeTemplate } from "../lib/presets.ts";
import { hasRawHtmlNoticeTemplate, renderEntryNoticeHtml } from "../lib/render-notice.ts";
import { DEFAULT_ENTRY_NOTICE_CONFIG, type EntryNoticeConfig } from "../lib/types.ts";
import { entryNoticeApi } from "./api.ts";
import { buildNoticePreviewSrcdoc, readPreviewThemeTokens } from "./preview-doc.ts";

export function useEntryNoticeSettings(
  getForm: () => SettingsFormState | undefined,
  editorWrapRef: Ref<HTMLElement | null>,
) {
  const { locale, t } = useAdminI18n();

  const loading = ref(true);
  const loadError = ref(false);
  const saving = ref(false);
  const enabledOnPosts = ref(DEFAULT_ENTRY_NOTICE_CONFIG.enabledOnPosts);
  const enabledOnPages = ref(DEFAULT_ENTRY_NOTICE_CONFIG.enabledOnPages);
  const template = ref(DEFAULT_ENTRY_NOTICE_CONFIG.template);
  const savedSnapshot = ref("");
  const themeRevision = ref(0);

  function currentSnapshot(): string {
    return JSON.stringify({
      enabledOnPosts: enabledOnPosts.value,
      enabledOnPages: enabledOnPages.value,
      template: template.value,
    });
  }

  function applyConfig(cfg: EntryNoticeConfig) {
    enabledOnPosts.value = Boolean(cfg.enabledOnPosts);
    enabledOnPages.value = Boolean(cfg.enabledOnPages);
    template.value = cfg.template ?? "";
    savedSnapshot.value = currentSnapshot();
  }

  const isDirty = computed(
    () => Boolean(savedSnapshot.value) && currentSnapshot() !== savedSnapshot.value,
  );
  const isActive = computed(
    () => (enabledOnPosts.value || enabledOnPages.value) && template.value.trim().length > 0,
  );

  const previewSrcdoc = computed(() => {
    void themeRevision.value;
    if (!template.value.trim()) return "";
    const form = getForm();
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://example.com";
    const previewLocale = normalizeLocaleTag(locale.value) ?? "en";
    const previewTimeZone = resolveEffectiveTimeZone(form?.timezone, previewLocale);
    const rawRenderedHtml = renderEntryNoticeHtml(
      template.value,
      buildSampleNoticeContext(
        locale.value,
        {
          siteName: form?.siteName,
          siteUrl: origin,
          siteDescription: form?.siteDescription,
          postAuthor: sessionState.user?.displayName || sessionState.user?.username,
        },
        { timezone: previewTimeZone },
      ),
    );
    const safeHtml =
      rawRenderedHtml && hasRawHtmlNoticeTemplate(template.value)
        ? sanitizeRenderedHtml(rawRenderedHtml, { allowStyleBlocks: true })
        : rawRenderedHtml;
    return safeHtml ? buildNoticePreviewSrcdoc(safeHtml, readPreviewThemeTokens()) : "";
  });

  function insertVariable(token: string) {
    const el = editorWrapRef.value?.querySelector("textarea") ?? null;
    if (!el) {
      template.value = `${template.value}${token}`;
      return;
    }
    const start = el.selectionStart ?? template.value.length;
    const end = el.selectionEnd ?? start;
    template.value = `${template.value.slice(0, start)}${token}${template.value.slice(end)}`;
    const cursor = start + token.length;
    void nextTick().then(() => {
      el.focus();
      el.setSelectionRange(cursor, cursor);
    });
  }

  function loadDefaultTemplate() {
    template.value = getDefaultNoticeTemplate(locale.value);
    if (!enabledOnPosts.value && !enabledOnPages.value) {
      enabledOnPosts.value = true;
    }
    toast.info(t("entryNotice.defaultLoaded"));
  }

  async function handleSave() {
    if (saving.value || !isDirty.value) return;
    saving.value = true;
    try {
      const saved = await entryNoticeApi.updateConfig({
        enabledOnPosts: enabledOnPosts.value,
        enabledOnPages: enabledOnPages.value,
        template: template.value,
      });
      applyConfig(saved);
      toast.success(t("entryNotice.saved"));
    } catch (err) {
      toastApiError(err, t("entryNotice.saveFailed"));
    } finally {
      saving.value = false;
    }
  }

  let themeObserver: MutationObserver | null = null;

  onMounted(async () => {
    if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
      themeObserver = new MutationObserver(() => {
        themeRevision.value += 1;
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class", "style"],
      });
    }
    try {
      applyConfig(await entryNoticeApi.getConfig());
      loadError.value = false;
    } catch (err) {
      loadError.value = true;
      savedSnapshot.value = "";
      toastApiError(err, t("entryNotice.loadFailed"));
    } finally {
      loading.value = false;
    }
  });

  onUnmounted(() => {
    themeObserver?.disconnect();
    themeObserver = null;
  });

  return {
    t,
    loading,
    loadError,
    saving,
    enabledOnPosts,
    enabledOnPages,
    template,
    isDirty,
    isActive,
    previewSrcdoc,
    insertVariable,
    loadDefaultTemplate,
    handleSave,
  };
}
