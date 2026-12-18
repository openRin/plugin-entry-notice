export interface PreviewThemeTokens {
  readonly isDark: boolean;
  readonly bg: string;
  readonly surface: string;
  readonly surfaceMuted: string;
  readonly border: string;
  readonly text: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly accentForeground: string;
}

const LIGHT_TOKENS: PreviewThemeTokens = {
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

const DARK_TOKENS: PreviewThemeTokens = {
  isDark: true,
  bg: "#09090b",
  surface: "#141417",
  surfaceMuted: "#1e1e22",
  border: "#27272a",
  text: "#f4f4f5",
  textMuted: "#a1a1aa",
  accent: "#f4f4f5",
  accentForeground: "#09090b",
};

export function readPreviewThemeTokens(): PreviewThemeTokens {
  if (typeof document === "undefined") return LIGHT_TOKENS;
  const root = document.documentElement;
  const isDark = root.classList.contains("dark");
  const fallback = isDark ? DARK_TOKENS : LIGHT_TOKENS;
  const style = window.getComputedStyle(root);
  const pick = (name: string, def: string) => style.getPropertyValue(name).trim() || def;

  return {
    isDark,
    bg: pick("--rin-bg", fallback.bg),
    surface: pick("--rin-surface", fallback.surface),
    surfaceMuted: pick("--rin-surface-muted", fallback.surfaceMuted),
    border: pick("--rin-border", fallback.border),
    text: pick("--rin-text", fallback.text),
    textMuted: pick("--rin-text-muted", fallback.textMuted),
    accent: pick("--rin-accent", fallback.accent),
    accentForeground: pick("--rin-accent-foreground", fallback.accentForeground),
  };
}

export function buildNoticePreviewSrcdoc(
  renderedHtml: string,
  tokens: PreviewThemeTokens,
): string {
  const colorScheme = tokens.isDark ? "dark" : "light";
  return `<!doctype html>
<html class="${tokens.isDark ? "dark" : ""}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
  :root {
    --rin-bg: ${tokens.bg};
    --rin-surface: ${tokens.surface};
    --rin-surface-muted: ${tokens.surfaceMuted};
    --rin-border: ${tokens.border};
    --rin-text: ${tokens.text};
    --rin-text-muted: ${tokens.textMuted};
    --rin-accent: ${tokens.accent};
    --rin-accent-foreground: ${tokens.accentForeground};
    --rin-radius-sm: 0.375rem;
    --rin-radius-md: 0.5rem;
    --rin-radius-lg: 0.75rem;
    color-scheme: ${colorScheme};
  }
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--rin-surface);
    color: var(--rin-text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  body { padding: 14px; }
  .rin-entry-notice {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.65;
    color: var(--rin-text-muted);
  }
  .rin-entry-notice a {
    color: var(--rin-text);
    text-decoration: underline;
    text-underline-offset: 2px;
    word-break: break-all;
  }
  .rin-entry-notice-card {
    position: relative;
    padding: 1rem 1.25rem;
    border: 1px solid var(--rin-border);
    border-radius: var(--rin-radius-lg);
    background: var(--rin-surface-muted);
    overflow: hidden;
  }
  .rin-entry-notice-badge {
    position: absolute;
    top: 0;
    right: 0;
    display: inline-flex;
    align-items: center;
    padding: 0.2rem 0.65rem;
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--rin-accent-foreground);
    background: var(--rin-accent);
    border-bottom-left-radius: var(--rin-radius-md);
  }
  .rin-entry-notice-rows {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding-right: 4.5rem;
  }
  .rin-entry-notice-rows p { margin: 0; word-break: break-word; }
  .rin-entry-notice-rows strong { color: var(--rin-text); font-weight: 600; }
</style>
</head>
<body>
  <aside class="rin-entry-notice" data-rin-entry-notice="">${renderedHtml}</aside>
</body>
</html>`;
}
