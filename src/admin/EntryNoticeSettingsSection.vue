<script setup lang="ts">
import type { SettingsFormState } from "@openrin/admin-runtime";
import { AdminSectionCard } from "@openrin/admin-ui";
import { RinBadge, RinButton, RinCheckbox, RinColumn, RinRow, RinTextarea } from "@openrin/ui";
import { FileText, ScrollText } from "lucide-vue-next";
import { ref } from "vue";
import type { EntryNoticeTranslationKey } from "../i18n/index.ts";
import { ENTRY_NOTICE_VARIABLES, type EntryNoticeVariableKey } from "../lib/render-notice.ts";
import { ENTRY_NOTICE_MAX_TEMPLATE_LENGTH } from "../lib/types.ts";
import { useEntryNoticeSettings } from "./use-entry-notice.ts";

const props = defineProps<{
  form?: SettingsFormState;
}>();

const editorWrapRef = ref<HTMLElement | null>(null);

const VAR_DESC_KEY: Record<EntryNoticeVariableKey, EntryNoticeTranslationKey> = {
  "site.name": "entryNotice.varSiteName",
  "site.url": "entryNotice.varSiteUrl",
  "site.description": "entryNotice.varSiteDescription",
  "post.title": "entryNotice.varPostTitle",
  "post.url": "entryNotice.varPostUrl",
  "post.author": "entryNotice.varPostAuthor",
  "post.publishedAt": "entryNotice.varPostPublishedAt",
  "post.updatedAt": "entryNotice.varPostUpdatedAt",
};

const {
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
} = useEntryNoticeSettings(() => props.form, editorWrapRef);
</script>

<template>
  <AdminSectionCard
    :title="t('entryNotice.sectionTitle')"
    :description="t('entryNotice.sectionDesc')"
    :gap="4"
  >
    <template #icon>
      <ScrollText :size="16" />
    </template>

    <template #badges>
      <RinBadge :tone="isActive ? 'success' : 'muted'">
        {{ isActive ? t("entryNotice.statusActive") : t("entryNotice.statusInactive") }}
      </RinBadge>
    </template>

    <template #actions>
      <RinButton
        type="button"
        variant="secondary"
        size="sm"
        :disabled="loading || saving || loadError"
        @click="loadDefaultTemplate"
      >
        <FileText :size="14" />
        <span>{{ t("entryNotice.loadDefault") }}</span>
      </RinButton>
      <RinButton
        type="button"
        variant="primary"
        size="sm"
        :disabled="!isDirty || saving || loading || loadError"
        @click="handleSave"
      >
        {{ saving ? t("entryNotice.saving") : t("entryNotice.save") }}
      </RinButton>
    </template>

    <RinColumn :gap="4">
      <RinRow :gap="5" align="center" wrap>
        <RinCheckbox
          id="entry-notice-posts"
          v-model="enabledOnPosts"
          :disabled="loading || saving || loadError"
          :label="t('entryNotice.enabledOnPosts')"
        />
        <RinCheckbox
          id="entry-notice-pages"
          v-model="enabledOnPages"
          :disabled="loading || saving || loadError"
          :label="t('entryNotice.enabledOnPages')"
        />
      </RinRow>

      <RinColumn :gap="2">
        <span class="rin-text" data-size="xs" data-tone="muted">
          {{ t("entryNotice.variablesLabel") }}
        </span>
        <RinRow :gap="2" wrap>
          <button
            v-for="item in ENTRY_NOTICE_VARIABLES"
            :key="item.key"
            type="button"
            class="entry-notice-var-pill"
            :disabled="loading || saving || loadError"
            :title="t(VAR_DESC_KEY[item.key])"
            @click="insertVariable(item.token)"
          >
            <code>{{ item.token }}</code>
          </button>
        </RinRow>
      </RinColumn>

      <div ref="editorWrapRef" class="entry-notice-editor-wrap">
        <RinTextarea
          id="entry-notice-template"
          v-model="template"
          :label="t('entryNotice.templateLabel')"
          :placeholder="t('entryNotice.templatePlaceholder')"
          :rows="8"
          :disabled="loading || saving || loadError"
        />
        <div class="entry-notice-char-count">
          <span class="rin-text" data-size="xs" data-tone="muted">
            {{
              t("entryNotice.charCount", {
                count: template.length,
                max: ENTRY_NOTICE_MAX_TEMPLATE_LENGTH,
              })
            }}
          </span>
        </div>
      </div>

      <RinColumn :gap="2">
        <RinRow align="center" justify="between" :gap="2" wrap>
          <span class="rin-text" data-size="xs" data-weight="semibold">
            {{ t("entryNotice.previewLabel") }}
          </span>
          <span class="rin-text" data-size="xs" data-tone="muted">
            {{ t("entryNotice.previewHint") }}
          </span>
        </RinRow>

        <div class="entry-notice-preview-shell">
          <iframe
            v-if="previewSrcdoc"
            sandbox=""
            :srcdoc="previewSrcdoc"
            :title="t('entryNotice.previewTitle')"
            class="entry-notice-preview-frame"
          />
          <p v-else class="rin-text entry-notice-preview-empty" data-size="xs" data-tone="muted">
            {{ t("entryNotice.previewEmpty") }}
          </p>
        </div>
      </RinColumn>
    </RinColumn>
  </AdminSectionCard>
</template>

<style scoped lang="less">
.entry-notice-var-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.5rem;
  border: 1px solid var(--rin-border);
  border-radius: var(--rin-radius-sm);
  background: var(--rin-surface-muted);
  color: var(--rin-text);
  font-size: 0.75rem;
  line-height: 1.3;
  cursor: pointer;
  transition:
    border-color var(--rin-motion-fast),
    background-color var(--rin-motion-fast);

  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.75rem;
  }

  &:hover:not(:disabled) {
    border-color: var(--rin-accent);
    background: var(--rin-surface);
  }

  &:focus-visible {
    outline: 2px solid var(--rin-accent);
    outline-offset: 2px;
    border-color: var(--rin-accent);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}

.entry-notice-editor-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;

  :deep(textarea) {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.8125rem;
    line-height: 1.55;
  }
}

.entry-notice-char-count {
  display: flex;
  justify-content: flex-end;
}

.entry-notice-preview-shell {
  border: 1px solid var(--rin-border);
  border-radius: var(--rin-radius-md);
  background: var(--rin-surface);
  overflow: hidden;
}

.entry-notice-preview-frame {
  display: block;
  width: 100%;
  min-height: 185px;
  border: 0;
  background: transparent;
}

.entry-notice-preview-empty {
  margin: 0;
  padding: 1.25rem 1rem;
  text-align: center;
}
</style>
