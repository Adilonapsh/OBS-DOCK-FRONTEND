import { CUSTOM_THEME_LIMITS, customThemeTotalSize, type CustomChatTheme } from './types';

export function createCustomThemeId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback di bawah
  }
  return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Pastikan nama tema tidak kosong dan tidak melebihi batas. */
export function sanitizeCustomThemeName(name: unknown): string {
  const s = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return 'Custom';
  return s.slice(0, CUSTOM_THEME_LIMITS.maxName);
}

/**
 * Validasi & normalisasi data tema dari localStorage, file ekspor, atau URL.
 * Mengembalikan null bila struktur/ukuran tidak valid.
 */
export function normalizeCustomTheme(
  input: unknown,
  opts: { id?: string; allowEmptyCode?: boolean } = {},
): CustomChatTheme | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const o = input as Record<string, unknown>;
  const html = typeof o.html === 'string' ? o.html : '';
  const css = typeof o.css === 'string' ? o.css : '';
  const js = typeof o.js === 'string' ? o.js : '';
  if (!opts.allowEmptyCode && !html.trim() && !css.trim() && !js.trim()) return null;
  if (html.length > CUSTOM_THEME_LIMITS.maxHtml) return null;
  if (css.length > CUSTOM_THEME_LIMITS.maxCss) return null;
  if (js.length > CUSTOM_THEME_LIMITS.maxJs) return null;
  if (customThemeTotalSize({ html, css, js }) > CUSTOM_THEME_LIMITS.maxTotal) return null;
  const rawId = opts.id ?? (typeof o.id === 'string' ? o.id.trim().slice(0, 80) : '');
  return {
    id: rawId || createCustomThemeId(),
    name: sanitizeCustomThemeName(o.name),
    html,
    css,
    js,
    updatedAt: typeof o.updatedAt === 'number' && Number.isFinite(o.updatedAt) ? o.updatedAt : Date.now(),
  };
}

/** Buat nama unik di dalam daftar tema, mis. "Custom 2" atau "Neon Copy (2)". */
export function uniqueCustomThemeName(base: string, list: Array<{ name: string }>): string {
  const cleanBase = sanitizeCustomThemeName(base);
  const used = new Set(list.map((t) => t.name.trim().toLowerCase()));
  if (!used.has(cleanBase.toLowerCase())) return cleanBase;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${cleanBase} ${i}`.slice(0, CUSTOM_THEME_LIMITS.maxName);
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return `${cleanBase.slice(0, 28)} ${Date.now().toString(36)}`.slice(0, CUSTOM_THEME_LIMITS.maxName);
}
