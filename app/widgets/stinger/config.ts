// Stinger Transition - konfigurasi, opsi UI, emote bawaan, dan URL builder.
// Animasi kanvas 1920x1080 transparan untuk OBS Browser Source.

import { WIDGET_FONTS } from '../_shared/constants/fonts';

export const STINGER_MAX_UPLOADS = 18;
export const STINGER_MAX_LIVE_AVATARS = 60;

// Tema visual stinger. Tema baru cukup ditambah di sini + ditangani di
// StingerCanvas (branch berdasarkan cfg.theme).
export const STINGER_THEMES = [
  {
    value: 'emote',
    label: 'Emote Cascade',
    hint: 'Emote / avatar penonton memenuhi layar dari arah yang dipilih.',
    usesImages: true,
  },
  {
    value: 'spotlight',
    label: 'Orbit Spotlight',
    hint: 'Orbit penuh layar; avatar meluncur masuk/keluar bergantian kiri–kanan mengelilingi teks "TERIMA KASIH" (memakai font tema).',
    usesImages: true,
  },
  {
    value: 'wipe',
    label: 'Swipe Bars',
    hint: 'Preset simpel: tiga bar diagonal biru menyapu layar dari kiri ke kanan lalu keluar. Tidak memakai gambar.',
    usesImages: false,
  },
  {
    value: 'iris',
    label: 'Iris Wipe',
    hint: 'Preset simpel: lingkaran biru menutup layar dari tengah lalu membuka kembali. Tidak memakai gambar.',
    usesImages: false,
  },
  {
    value: 'curtain',
    label: 'Split Curtain',
    hint: 'Preset simpel: dua panel biru menutup dari atas & bawah lalu membuka seperti tirai. Tidak memakai gambar.',
    usesImages: false,
  },
  {
    value: 'flash',
    label: 'Flash Pulse',
    hint: 'Preset simpel: kilatan putih-biru cepat dengan cincin berdenyut. Tidak memakai gambar.',
    usesImages: false,
  },
] as const;

export type StingerTheme = (typeof STINGER_THEMES)[number]['value'];

/** Tema berbasis gambar (emote/avatar) butuh pool gambar; tema preset geometris tidak. */
export function stingerThemeUsesImages(theme: string): boolean {
  return STINGER_THEMES.find((t) => t.value === theme)?.usesImages ?? true;
}

/** Tema yang menggambar teks caption memakai font tema. */
export function stingerThemeUsesFont(theme: string): boolean {
  return theme === 'spotlight' || theme === 'iris' || theme === 'curtain' || theme === 'flash';
}

export const STINGER_FONTS = WIDGET_FONTS;
export const STINGER_DEFAULT_FONT = 'Outfit';

export const STINGER_DIRECTIONS = [
  { value: 'bottom', label: 'Dari Bawah (menumpuk & jatuh)' },
  { value: 'top', label: 'Dari Atas (turun & terangkat)' },
  { value: 'left', label: 'Dari Kiri (menumpuk & keluar)' },
  { value: 'right', label: 'Dari Kanan (menumpuk & keluar)' },
] as const;

export const STINGER_SPEEDS = [
  { value: 'fast', label: 'Cepat (~1.8 dtk - transition point 0.9s)' },
  { value: 'normal', label: 'Normal (~2.4 dtk - transition point 1.2s)' },
  { value: 'slow', label: 'Santai (~3.2 dtk - transition point 1.6s)' },
] as const;

export const STINGER_TRIGGERS = [
  { value: 'gift', label: 'Gift / Donasi' },
  { value: 'manual', label: 'Manual (tombol Trigger OBS / event eksternal)' },
  { value: 'gift-manual', label: 'Gift / Donasi + Manual' },
] as const;

export const STINGER_IMAGE_SOURCES = [
  { value: 'auto', label: 'Auto - avatar live → upload → emote bawaan' },
  { value: 'upload', label: 'Hanya gambar upload' },
  { value: 'default', label: 'Hanya emote bawaan' },
] as const;

export const STINGER_SPEED_TIMINGS: Record<
  string,
  { totalDuration: number; risePhaseDuration: number; holdDuration: number; fallPhaseDuration: number }
> = {
  fast: { totalDuration: 1800, risePhaseDuration: 750, holdDuration: 250, fallPhaseDuration: 800 },
  normal: { totalDuration: 2400, risePhaseDuration: 1000, holdDuration: 350, fallPhaseDuration: 1050 },
  slow: { totalDuration: 3200, risePhaseDuration: 1350, holdDuration: 450, fallPhaseDuration: 1400 },
};

// Emote bawaan berupa SVG inline. width/height wajib ada agar rasio gambar
// tetap 1:1 saat digambar ke kanvas (bukan 300x150 bawaan SVG).
const DEFAULT_EMOTE_SVGS = [
  // 1. Maskot putih lucu
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <path d="M35 20 C35 45, 45 50, 45 50 L75 50 C75 50, 85 45, 85 20 C95 35, 95 60, 88 75 C92 95, 75 108, 60 108 C45 108, 28 95, 32 75 C25 60, 25 35, 35 20 Z" fill="#ffffff" stroke="#0f172a" stroke-width="6" stroke-linejoin="round"/>
    <ellipse cx="46" cy="76" rx="7" ry="10" fill="#0f172a"/>
    <ellipse cx="74" cy="76" rx="7" ry="10" fill="#0f172a"/>
    <path d="M42 86 Q46 102 44 105" stroke="#38bdf8" stroke-width="5" stroke-linecap="round" fill="none"/>
    <path d="M78 86 Q74 102 76 105" stroke="#38bdf8" stroke-width="5" stroke-linecap="round" fill="none"/>
  </svg>`,
  // 2. Biru terkejut
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <rect x="18" y="18" width="84" height="84" rx="22" fill="#0284c7" stroke="#ffffff" stroke-width="6"/>
    <circle cx="44" cy="52" r="7" fill="#0f172a"/>
    <circle cx="76" cy="52" r="7" fill="#0f172a"/>
    <ellipse cx="60" cy="76" rx="14" ry="16" fill="#be123c" stroke="#0f172a" stroke-width="4"/>
  </svg>`,
  // 3. Hati biru
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <path d="M60 102 C60 102, 16 74, 16 42 C16 25, 30 15, 44 15 C53 15, 60 22, 60 22 C60 22, 67 15, 76 15 C90 15, 104 25, 104 42 C104 74, 60 102, 60 102 Z" fill="#38bdf8" stroke="#ffffff" stroke-width="6"/>
    <ellipse cx="38" cy="36" rx="6" ry="10" transform="rotate(-30 38 36)" fill="#bae6fd"/>
  </svg>`,
  // 4. Mata bintang kuning
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <circle cx="60" cy="60" r="44" fill="#1e293b" stroke="#ffffff" stroke-width="6"/>
    <polygon points="42,38 47,52 60,56 47,60 42,74 37,60 24,56 37,52" fill="#facc15"/>
    <polygon points="78,38 83,52 96,56 83,60 78,74 73,60 60,56 73,52" fill="#facc15"/>
  </svg>`,
  // 5. Stiker pink senyum
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <circle cx="60" cy="60" r="44" fill="#f43f5e" stroke="#ffffff" stroke-width="6"/>
    <path d="M36 54 Q45 42 54 54" stroke="#ffffff" stroke-width="6" stroke-linecap="round" fill="none"/>
    <path d="M66 54 Q75 42 84 54" stroke="#ffffff" stroke-width="6" stroke-linecap="round" fill="none"/>
    <path d="M42 70 Q60 92 78 70 Z" fill="#ffffff"/>
  </svg>`,
  // 6. Bintang ungu
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <polygon points="60,12 72,44 106,46 80,66 89,100 60,80 31,100 40,66 14,46 48,44" fill="#a855f7" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>
    <circle cx="48" cy="54" r="5" fill="#0f172a"/>
    <circle cx="72" cy="54" r="5" fill="#0f172a"/>
    <path d="M50 66 Q60 76 70 66" stroke="#0f172a" stroke-width="5" stroke-linecap="round" fill="none"/>
  </svg>`,
  // 7. Hantu hijau
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <path d="M24 54 C24 30, 42 16, 60 16 C78 16, 96 30, 96 54 L96 100 L82 88 L70 100 L58 88 L46 100 L34 88 L24 100 Z" fill="#34d399" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>
    <circle cx="46" cy="50" r="6" fill="#0f172a"/>
    <circle cx="74" cy="50" r="6" fill="#0f172a"/>
    <path d="M48 64 Q60 74 72 64" stroke="#0f172a" stroke-width="5" stroke-linecap="round" fill="none"/>
  </svg>`,
];

export const STINGER_DEFAULT_EMOTES: string[] = DEFAULT_EMOTE_SVGS.map(
  (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
);

export type StingerSettings = {
  size: number;
  density: number;
  speed: string;
  direction: string;
  circleAvatar: boolean;
  trigger: string;
  imageSource: string;
  uploads: string;
  // Tema & font disiapkan untuk tema stinger berikutnya (mis. teks donasi).
  theme: string;
  font: string;
  [key: string]: unknown;
};

export const STINGER_DEFAULTS: StingerSettings = {
  size: 230,
  density: 360,
  speed: 'normal',
  direction: 'bottom',
  circleAvatar: true,
  trigger: 'gift-manual',
  imageSource: 'auto',
  uploads: '[]',
  theme: STINGER_THEMES[0].value,
  font: STINGER_DEFAULT_FONT,
};

export function normalizeStingerTheme(raw: unknown): string {
  if (typeof raw === 'string' && STINGER_THEMES.some((t) => t.value === raw)) return raw;
  return STINGER_DEFAULTS.theme;
}

// Font dipakai tema berbasis teks. Dibatasi ke nama family yang aman untuk
// URL & CSS; nama kosong/aneh jatuh ke font default.
export function normalizeStingerFont(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim().slice(0, 60) : '';
  if (!value || !/^[a-zA-Z0-9][a-zA-Z0-9\s-]*$/.test(value)) {
    return STINGER_DEFAULT_FONT;
  }
  return value;
}

// Nilai lama (member/chat/all) tetap diterima supaya URL/setting lama tidak
// rusak. Join & chat sekarang hanya mengumpulkan avatar, bukan memicu animasi.
export function normalizeStingerTrigger(raw: unknown): string {
  if (raw === 'gift' || raw === 'manual' || raw === 'gift-manual') return raw;
  if (raw === 'all') return 'gift-manual';
  if (raw === 'member' || raw === 'chat') return 'gift';
  return STINGER_DEFAULTS.trigger;
}

export function stingerTriggerAllowsGift(trigger: string): boolean {
  return trigger === 'gift' || trigger === 'gift-manual';
}

export function stingerTriggerAllowsManual(trigger: string): boolean {
  return trigger === 'manual' || trigger === 'gift-manual';
}

export function parseStingerUploads(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(
        (u): u is string =>
          typeof u === 'string' &&
          (u.startsWith('data:image/') || /^https?:\/\//i.test(u)) &&
          u.length <= 1_500_000,
      )
      .slice(0, STINGER_MAX_UPLOADS);
  } catch {
    return [];
  }
}

// Menerima JSON array langsung, JSON yang sudah di-encode, atau data lama
// yang dikirim lewat ?uploads=. Dipakai display & settings saat load URL.
export function parseStingerEmotesParam(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return parseStingerUploads(JSON.stringify(arr));
  } catch {}
  try {
    const arr = JSON.parse(decodeURIComponent(raw));
    if (Array.isArray(arr)) return parseStingerUploads(JSON.stringify(arr));
  } catch {}
  return [];
}

export function buildStingerUrl(base: string, s: StingerSettings): string {
  const p = new URLSearchParams();
  p.set('size', String(s.size));
  p.set('density', String(s.density));
  p.set('speed', s.speed);
  p.set('direction', s.direction);
  p.set('circle', s.circleAvatar ? '1' : '0');
  p.set('trigger', s.trigger);
  p.set('source', s.imageSource);
  p.set('theme', normalizeStingerTheme(s.theme));
  p.set('font', normalizeStingerFont(s.font));

  const uploads = parseStingerUploads(s.uploads);
  if (uploads.length && s.imageSource !== 'default') {
    p.set('emotes', JSON.stringify(uploads));
  }

  return `${base}?${p.toString()}`;
}
