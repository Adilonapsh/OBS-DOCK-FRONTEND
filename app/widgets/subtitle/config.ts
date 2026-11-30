// Realtime Subtitle - speech-to-text overlay untuk OBS.
// Semua state dikirim via query string (sama seperti widget lain).
export {
  SUBTITLE_THEME_OPTIONS as SUBTITLE_THEMES,
  SUBTITLE_THEME_DEFAULT,
} from './themes/registry';

export const SUBTITLE_LANGUAGES = [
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
  brutalist: { text: '#111111', interim: '#ff3b30' },
  headline: { text: '#ff3b30', interim: '#ffffff' },
  slant: { text: '#ffffff', interim: '#ff3b30' },
  journal: { text: '#262320', interim: '#262320' },
  puffy: { text: '#ffffff', interim: '#fde047' },
  neon: { text: '#e2e8f0', interim: '#22d3ee' },
};

export const SUBTITLE_DEFAULTS = {
  pos: 'b' as string,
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
  autostart: true, // di OBS selalu auto start; preview tetap manual
} as const;

export type SubtitleSettings = typeof SUBTITLE_DEFAULTS;

export function buildSubtitleUrl(base: string, s: SubtitleSettings): string {
  const p = new URLSearchParams();
  p.set('pos', s.pos || 'b');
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
  p.set('autostart', s.autostart ? '1' : '0');
  return `${base}?${p.toString()}`;
}
