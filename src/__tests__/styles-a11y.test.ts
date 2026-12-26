import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildNoticePreviewSrcdoc } from "../admin/preview-doc.ts";

const stylesPath = resolve(import.meta.dir, "../styles.less");
const vuePath = resolve(import.meta.dir, "../admin/EntryNoticeSettingsSection.vue");

const previewTokens = {
  isDark: false,
  bg: "#f4f4f5",
  surface: "#ffffff",
  surfaceMuted: "#f4f4f5",
  border: "#e4e4e7",
  text: "#18181b",
  textMuted: "#71717a",
  accent: "#18181b",
  accentForeground: "#ffffff",
};

describe("entry-notice layout and accessibility styles", () => {
  it("uses grid/flex layout without fixed 4.5rem padding, break-all, or left accent borders", () => {
    const css = readFileSync(stylesPath, "utf8");
    const preview = buildNoticePreviewSrcdoc(
      `<div class="rin-entry-notice-card"><span class="rin-entry-notice-badge">転載について</span><div class="rin-entry-notice-rows"><p>Hello</p></div></div>`,
      previewTokens,
    );
    const vue = readFileSync(vuePath, "utf8");

    for (const source of [css, preview]) {
      expect(source).not.toContain("4.5rem");
      expect(source).not.toContain("word-break: break-all");
      expect(source).not.toContain("word-break: break-word");
      expect(source).not.toMatch(/border-left|border-inline-start/);
      expect(source).toContain("display: grid;");
      expect(source).toContain("grid-template-columns: minmax(0, 1fr) auto;");
      expect(source).toContain("overflow-wrap: anywhere;");
      expect(source).toContain(":focus-visible");
      expect(source).toContain("@media (max-width: 640px)");
    }

    expect(css).not.toContain(":where(.rin-entry-notice");
    expect(vue).toContain("&:focus-visible");
    expect(vue).toContain("@media (prefers-reduced-motion: reduce)");
    expect(vue).toContain("transition: none;");
    expect(vue).not.toMatch(/border-left|border-inline-start/);
  });
});
