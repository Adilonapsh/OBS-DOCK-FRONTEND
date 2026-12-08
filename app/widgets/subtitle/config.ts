// Realtime Subtitle - speech-to-text overlay untuk OBS.
// Semua state dikirim via query string (sama seperti widget lain).
import {
  SUBTITLE_THEME_OPTIONS,
  SUBTITLE_THEME_DEFAULT,
} from './themes/registry';

// Tema = gaya bubble (visual). Ticker Train & Fullscreen Random Ticker bukan
// tema lagi, tapi "Tipe" tampilan yang memakai bubble pilihan di atas.
export const SUBTITLE_THEMES = SUBTITLE_THEME_OPTIONS.filter(
  (t) => t.value !== 'marquee' && t.value !== 'danmaku',
);

export { SUBTITLE_THEME_DEFAULT };

export type SubtitleDisplayType = 'standard' | 'ticker' | 'fullscreen';

export const SUBTITLE_TYPES = [
  { value: 'standard', label: 'Standard - di bawah layar' },
  { value: 'ticker', label: 'Ticker - satu baris berjalan' },
  { value: 'fullscreen', label: 'Fullscreen - random ticker' },
] as const;

export function normalizeSubtitleType(value: string): SubtitleDisplayType {
  if (value === 'ticker' || value === 'fullscreen') return value;
  return 'standard';
}

// Kompatibel dengan URL lama: theme=marquee / theme=danmaku otomatis
// diterjemahkan ke tipe tampilan, bubble-nya Standard.
export function resolveSubtitleTheme(
  themeParam: string,
  typeParam: string,
): { type: SubtitleDisplayType; bubble: string } {
  const hasExplicitType = typeParam === 'standard' || typeParam === 'ticker' || typeParam === 'fullscreen';
  const explicitType = normalizeSubtitleType(typeParam);

  if (themeParam === 'marquee') {
    return { type: hasExplicitType ? explicitType : 'ticker', bubble: SUBTITLE_THEME_DEFAULT };
  }
  if (themeParam === 'danmaku') {
    return { type: hasExplicitType ? explicitType : 'fullscreen', bubble: SUBTITLE_THEME_DEFAULT };
  }

  const bubble = SUBTITLE_THEMES.some((t) => t.value === themeParam)
    ? themeParam
    : SUBTITLE_THEME_DEFAULT;
  return { type: explicitType, bubble };
}

export const SUBTITLE_LANGUAGES = [
  { value: 'auto', label: 'Auto - ikuti bahasa browser/OS' },
  { value: 'id-ID', label: 'Bahasa Indonesia' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'ja-JP', label: '日本語 (Japanese)' },
  { value: 'ko-KR', label: '한국어 (Korean)' },
  { value: 'ar-SA', label: 'العربية (Arabic)' },
  { value: 'ms-MY', label: 'Bahasa Melayu' },
  { value: 'th-TH', label: 'ภาษาไทย (Thai)' },
  { value: 'fil-PH', label: 'Filipino' },
] as const;

export const SUBTITLE_MODES = [
  { value: 'word', label: 'Per Kata (Pop)' },
  { value: 'box', label: 'Per Kotak (Kalimat)' },
] as const;

export const SUBTITLE_AVATARS = [
  { value: 'none', label: 'Tanpa Avatar' },
  { value: 'cat', label: 'Kucing' },
  { value: 'bot', label: 'Mecha Bot' },
  { value: 'ghost', label: 'Ghosty' },
  { value: 'frog', label: 'Froggy' },
] as const;

export const SUBTITLE_AVATAR_POSITIONS = [
  { value: 'left', label: 'Kiri' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Kanan' },
] as const;

export const SUBTITLE_ALIGNMENTS = [
  { value: 'left', label: 'Kiri' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Kanan' },
] as const;

// Warna bawaan tiap tema (dipakai saat textColor/interimColor dibiarkan kosong).
export const SUBTITLE_THEME_PRESETS: Record<string, { text: string; interim: string }> = {
  standard: { text: '#d1fae5', interim: '#34d399' },
  brutalist: { text: '#000000', interim: '#ff3b30' },
  headline: { text: '#ff3b30', interim: '#ffffff' },
  slant: { text: '#ffffff', interim: '#ff3b30' },
  journal: { text: '#262320', interim: '#262320' },
  puffy: { text: '#ffffff', interim: '#fde047' },
  neon: { text: '#e2e8f0', interim: '#22d3ee' },
  marquee: { text: '#f8fafc', interim: '#38bdf8' },
  danmaku: { text: '#ffffff', interim: '#38bdf8' },
};

export const SUBTITLE_DEFAULTS = {
  pos: 'b' as string,
  type: 'standard' as string,
  theme: 'standard' as string,
  mode: 'word' as string,
  fontSize: 38,
  bgOpacity: 85,
  timeout: 4,
  lang: 'id-ID',
  align: 'center' as string,
  avatar: 'none' as string,
  avatarPos: 'left' as string,
  accent: '#34d399',
  textColor: '', // '' = preset tema
  interimColor: '', // '' = preset tema
  maxWidth: 88, // vw
  paddingScale: 100, // % padding bubble
  // Opsi Brutalist (gaya bubble sama seperti widget Chat).
  brutalistBg: '#FFFFFF' as string,
  brutalistTextColor: '#000000' as string,
  brutalistBorderColor: '#000000' as string,
  brutalistShadow: 6 as number,
  brutalistHalftone: true as boolean,
  brutalistTail: true as boolean,
  brutalistItalic: true as boolean,
  brutalistUppercase: true as boolean,
  autostart: true, // di OBS selalu auto start; preview tetap manual
} as const;

export type SubtitleSettings = typeof SUBTITLE_DEFAULTS;

// Web Speech API tidak punya auto-detect bahasa dari suara. Opsi "auto" di sini
// mengikuti bahasa browser/OS (navigator.language) lalu dipetakan ke kode yang
// didukung. Fallback ke default (Indonesia) bila bahasa tidak dikenali.
const SUBTITLE_LANG_ALIASES: Record<string, string> = {
  id: 'id-ID',
  in: 'id-ID',
  en: 'en-US',
  ja: 'ja-JP',
  ko: 'ko-KR',
  ar: 'ar-SA',
  ms: 'ms-MY',
  th: 'th-TH',
  fil: 'fil-PH',
  tl: 'fil-PH',
};

export function resolveSubtitleLang(value: string): string {
  const wanted = (value || '').trim();
  if (wanted && wanted !== 'auto') return wanted;

  if (typeof navigator === 'undefined') return SUBTITLE_DEFAULTS.lang;

  const candidates = [...(navigator.languages || []), navigator.language].filter(Boolean);
  for (const raw of candidates) {
    const tag = String(raw).replace('_', '-');
    const exact = SUBTITLE_LANGUAGES.find((l) => l.value.toLowerCase() === tag.toLowerCase());
    if (exact) return exact.value;

    const base = tag.split('-')[0].toLowerCase();
    if (SUBTITLE_LANG_ALIASES[base]) return SUBTITLE_LANG_ALIASES[base];
  }

  return SUBTITLE_DEFAULTS.lang;
}

export function buildSubtitleUrl(base: string, s: SubtitleSettings): string {
  const p = new URLSearchParams();
  p.set('pos', s.pos || 'b');
  p.set('type', s.type || 'standard');
  p.set('theme', s.theme);
  p.set('mode', s.mode);
  p.set('fontSize', String(s.fontSize));
  p.set('bgOpacity', String(s.bgOpacity));
  p.set('timeout', String(s.timeout));
  p.set('lang', s.lang);
  p.set('align', s.align);
  p.set('avatar', s.avatar);
  if (s.avatar !== 'none') p.set('avatarPos', s.avatarPos);
  p.set('accent', s.accent);
  if (s.textColor) p.set('textColor', s.textColor);
  if (s.interimColor) p.set('interimColor', s.interimColor);
  p.set('maxWidth', String(s.maxWidth));
  p.set('pad', String(s.paddingScale));
  if (s.theme === 'brutalist') {
    p.set('brutalistBg', s.brutalistBg || '#FFFFFF');
    p.set('brutalistTextColor', s.brutalistTextColor || '#000000');
    p.set('brutalistBorderColor', s.brutalistBorderColor || '#000000');
    p.set('brutalistShadow', String(s.brutalistShadow ?? 6));
    p.set('brutalistHalftone', s.brutalistHalftone ? '1' : '0');
    p.set('brutalistTail', s.brutalistTail ? '1' : '0');
    p.set('brutalistItalic', s.brutalistItalic ? '1' : '0');
    p.set('brutalistUppercase', s.brutalistUppercase ? '1' : '0');
  }
  p.set('autostart', s.autostart ? '1' : '0');
  return `${base}?${p.toString()}`;
}
