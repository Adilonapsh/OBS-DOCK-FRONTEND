'use client';

import { useEffect, useState, useRef, useCallback, Suspense, type CSSProperties } from 'react';
import { useSearchParams } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import { getSocketUrl } from '../../_shared/utils/socket';
import { getStringParam, getIntParam, getBoolParam } from '../../_shared/utils/url';
import { loadGoogleFont } from '../../_shared/utils/font';
import { getPositionStyle } from '../../_shared/constants/positions';
import { AutoScale } from '../../_shared/components/AutoScale';
import { contrastText, hexToRgba, isLightBg, readableOn, shadeHex, READABLE_SHADOW } from '../../_shared/utils/color';
import {
  ClassicTheme,
  MatteTheme,
  MatteDarkTheme,
  CompactTheme,
  CompactInvertedTheme,
  SimpleTheme,
  CardTheme,
  VinylTheme,
  VinylDiscTheme,
  ColorPaletteTheme,
} from '../../media-player/themes';
import BrutalistMusicTheme from '../themes/Brutalist';
import WaveTheme from '../../_shared/components/WaveTheme';
import Retro8BitMusicTheme from '../themes/Retro8Bit';

type SongKind = 'youtube' | 'audio';

function ytThumb(videoId?: string): string | null {
  if (!videoId) return null;
  return `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
}

type AccentPalette = {
  Vibrant: string;
  Muted: string;
  DarkVibrant: string;
  DarkMuted: string;
  LightVibrant: string;
  LightMuted: string;
};

const vibrantDefaults: AccentPalette = {
  Vibrant: '#22c55e',
  Muted: '#6b7280',
  DarkVibrant: '#1d1d1d',
  DarkMuted: '#111827',
  LightVibrant: '#22c55e',
  LightMuted: '#e5e7eb',
};

// Sama seperti media-player: ekstrak palet dari thumbnail/cover art.
// Berlapis agar tidak pernah gagal diam-diam:
// 1) node-vibrant (kualitas terbaik) → 2) canvas manual (tanpa dependensi,
//    aman bila chunk/worker Vibrant gagal dimuat) → 3) hue dari judul lagu
//    (untuk MP3 tanpa cover art - tiap lagu tetap dapat warna sendiri).
function hashHue(s: string): number {
  let h = 0;
  const str = String(s || 'music');
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h % 360;
}

function hslHex(h: number, s: number, l: number): string {
  s = Math.max(0, Math.min(100, s)) / 100;
  l = Math.max(0, Math.min(100, l)) / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}

function paletteFromHue(hue: number): AccentPalette {
  return {
    Vibrant: hslHex(hue, 85, 55),
    Muted: hslHex(hue, 25, 55),
    DarkVibrant: hslHex(hue, 70, 26),
    DarkMuted: hslHex(hue, 35, 11),
    LightVibrant: hslHex(hue, 95, 65),
    LightMuted: hslHex(hue, 25, 85),
  };
}

type RGB = { r: number; g: number; b: number };

async function canvasPalette(src: string): Promise<AccentPalette | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('thumb load gagal'));
      img.src = src;
    });
    const S = 48;
    const cv = document.createElement('canvas');
    cv.width = S;
    cv.height = S;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, S, S);
    const d = ctx.getImageData(0, 0, S, S).data;
    let r = 0, g = 0, b = 0, n = 0;
    let vr = 0, vg = 0, vb = 0, vn = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const R = d[i], G = d[i + 1], B = d[i + 2];
      r += R; g += G; b += B; n++;
      const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      const li = (mx + mn) / 2 / 255;
      if (sat > 0.3 && li > 0.12 && li < 0.92) { vr += R; vg += G; vb += B; vn++; }
    }
    if (!n) return null;
    const avg: RGB = { r: r / n, g: g / n, b: b / n };
    const vib: RGB = vn > 0 ? { r: vr / vn, g: vg / vn, b: vb / vn } : avg;
    const hex = (c: RGB) =>
      '#' + [c.r, c.g, c.b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
    const scale = (c: RGB, t: number): RGB => ({ r: c.r * t, g: c.g * t, b: c.b * t });
    const mix = (c: RGB, o: RGB, t: number): RGB => ({ r: c.r + (o.r - c.r) * t, g: c.g + (o.g - c.g) * t, b: c.b + (o.b - c.b) * t });
    const white: RGB = { r: 255, g: 255, b: 255 };
    return {
      Vibrant: hex(vib),
      Muted: hex(avg),
      DarkVibrant: hex(scale(vib, 0.45)),
      DarkMuted: hex(scale(avg, 0.22)),
      LightVibrant: hex(mix(vib, white, 0.25)),
      LightMuted: hex(mix(avg, white, 0.55)),
    };
  } catch {
    return null;
  }
}

async function getVibrantPalette(src: string | null, seed = ''): Promise<AccentPalette> {
  const hueFallback = () => paletteFromHue(hashHue(seed));
  if (!src || src.includes('placeholder.com')) return hueFallback();
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mod: any = await import('node-vibrant');
    const Vibrant = mod.Vibrant || mod.default;
    const builder = Vibrant.from(src);
    if (builder.maxDimension) builder.maxDimension(200);
    const swatches = await builder.getPalette();
    const pick = (k: string) => swatches[k]?.hex as string | undefined;
    const vib = pick('Vibrant');
    const lightVib = pick('LightVibrant');
    // Vibrant kadang mengembalikan semua-null (canvas tainted dsb) → fallback canvas.
    if (!vib && !lightVib) {
      return (await canvasPalette(src)) || hueFallback();
    }
    return {
      Vibrant: vib || vibrantDefaults.Vibrant,
      Muted: pick('Muted') || vibrantDefaults.Muted,
      DarkVibrant: pick('DarkVibrant') || vibrantDefaults.DarkVibrant,
      DarkMuted: pick('DarkMuted') || vibrantDefaults.DarkMuted,
      LightVibrant: lightVib || vibrantDefaults.LightVibrant,
      LightMuted: pick('LightMuted') || vibrantDefaults.LightMuted,
    };
  } catch {
    return (await canvasPalette(src)) || hueFallback();
  }
}

// Pilihan animasi panel antrean (?queueAnim=...) -> kelas CSS.
const QUEUE_ANIM_CLASS: Record<string, string> = {
  'slide-from-bottom': 'qanim qanim-slide-up',
  'slide-from-top': 'qanim qanim-slide-down',
  'slide-from-left': 'qanim qanim-slide-left',
  'slide-from-right': 'qanim qanim-slide-right',
  'fade': 'qanim qanim-fade',
  'zoom': 'qanim qanim-zoom',
  'bounce': 'qanim qanim-bounce',
  'flip': 'qanim qanim-flip',
};

// ===== Gaya antrean per tema (biar panel queue ikut bahasa visual tema yang dipilih) =====
type QueueSkin = {
  cardClass: string;
  cardStyle: CSSProperties;
  useThumbBg: boolean;
  headerStyle: CSSProperties;
  rowClass: string;
  rowStyle: (isCurrent: boolean, idx: number) => CSSProperties;
  numStyle: (isCurrent: boolean, idx: number) => CSSProperties;
  titleStyle: (isCurrent: boolean) => CSSProperties;
  requesterStyle: (isCurrent: boolean) => CSSProperties;
  badgeStyle: CSSProperties;
  thumbClass: string;
  thumbStyle: (isCurrent: boolean) => CSSProperties;
  stripColors?: string[];
  accentBar?: boolean;
};

function withAlpha(color: string, pct: number): string {
  if (!color || color === 'transparent') return 'transparent';
  if (color.startsWith('#')) return hexToRgba(color, pct);
  if (color.startsWith('rgb(')) return color.replace('rgb(', 'rgba(').replace(')', `, ${Math.max(0, Math.min(100, pct)) / 100})`);
  return color;
}

function buildQueueSkin({
  theme,
  accent,
  bgColor,
  textColor,
  palette,
  expanded,
  pixel,
}: {
  theme: string;
  accent: string;
  bgColor: string;
  textColor: string;
  palette: AccentPalette;
  expanded: boolean;
  pixel?: boolean;
}): QueueSkin {
  const safeAccent = accent && accent !== 'transparent' ? accent : '#22c55e';
  const safeBg = bgColor && bgColor !== 'transparent' ? bgColor : '#0a0a0a';
  const safeText = textColor && textColor !== 'transparent' ? textColor : '#ffffff';
  const headerBase: CSSProperties = { fontSize: 8, letterSpacing: '0.1em', fontWeight: 900, textTransform: 'uppercase' };
  const pill = (bg: string, darkText = '#141414'): CSSProperties => ({
    background: bg,
    color: contrastText(bg, '#ffffff', darkText),
    padding: '1px 6px',
    borderRadius: 999,
    lineHeight: 1.35,
  });

  switch (theme) {
    case 'classic': {
      return {
        cardClass: 'relative w-full overflow-hidden rounded-2xl px-3 py-2 border border-white/10 backdrop-blur-xl',
        cardStyle: { color: safeText },
        useThumbBg: true,
        headerStyle: { ...headerBase, color: withAlpha(safeText, 58), textShadow: READABLE_SHADOW },
        rowClass: 'rounded-lg px-1.5 py-1',
        rowStyle: (isCurrent) => ({ background: isCurrent ? 'rgba(255,255,255,0.12)' : 'transparent' }),
        numStyle: (isCurrent) => ({ color: safeAccent, opacity: isCurrent ? 1 : 0.82, textShadow: READABLE_SHADOW }),
        titleStyle: (isCurrent) => ({ color: safeText, opacity: isCurrent ? 1 : 0.92, textShadow: READABLE_SHADOW }),
        requesterStyle: (isCurrent) => ({ color: withAlpha(safeText, 84), textShadow: READABLE_SHADOW, opacity: isCurrent ? 1 : 0.86 }),
        badgeStyle: pill(safeAccent),
        thumbClass: 'w-8 h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 4 }),
      };
    }
    case 'matte':
    case 'card': {
      const isCard = theme === 'card';
      const numColor = readableOn('#ffffff', safeAccent, 4.5, safeAccent, '#111111');
      return {
        cardClass: 'relative w-full overflow-hidden rounded-2xl px-3 py-2 border border-zinc-200',
        cardStyle: {
          background: '#ffffff',
          color: '#18181b',
          boxShadow: isCard ? '0 25px 50px -12px rgba(0,0,0,0.45)' : '0 10px 25px -5px rgba(0,0,0,0.22)',
        },
        useThumbBg: false,
        headerStyle: { ...headerBase, color: 'rgba(0,0,0,0.48)' },
        rowClass: 'rounded-lg px-1.5 py-1',
        rowStyle: (isCurrent) => ({ background: isCurrent ? 'rgba(0,0,0,0.06)' : 'transparent' }),
        numStyle: (isCurrent) => ({ color: numColor, opacity: isCurrent ? 1 : 0.78 }),
        titleStyle: (isCurrent) => ({ color: '#18181b', opacity: isCurrent ? 1 : 0.94 }),
        requesterStyle: () => ({ color: '#6b7280' }),
        badgeStyle: pill(safeAccent, '#111111'),
        thumbClass: 'w-8 h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 4 }),
      };
    }
    case 'mattedark':
      return {
        cardClass: 'relative w-full overflow-hidden rounded-2xl px-3 py-2 border border-white/10',
        cardStyle: { background: safeBg, color: '#ffffff' },
        useThumbBg: false,
        headerStyle: { ...headerBase, color: 'rgba(255,255,255,0.5)' },
        rowClass: 'rounded-lg px-1.5 py-1',
        rowStyle: (isCurrent) => ({ background: isCurrent ? 'rgba(255,255,255,0.10)' : 'transparent' }),
        numStyle: (isCurrent) => ({ color: readableOn(safeBg, safeAccent, 3, '#ffffff', '#111111'), opacity: isCurrent ? 1 : 0.8 }),
        titleStyle: (isCurrent) => ({ color: '#ffffff', opacity: isCurrent ? 1 : 0.9 }),
        requesterStyle: () => ({ color: 'rgba(255,255,255,0.8)' }),
        badgeStyle: pill(safeAccent),
        thumbClass: 'w-8 h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 4 }),
      };
    case 'compact':
      return {
        cardClass: `relative w-full overflow-hidden px-3 py-2 border border-white/10 shadow-lg ${expanded ? 'rounded-2xl' : 'rounded-full'}`,
        cardStyle: { background: withAlpha(safeBg, 100), color: '#ffffff' },
        useThumbBg: false,
        headerStyle: { ...headerBase, color: 'rgba(255,255,255,0.5)' },
        rowClass: 'rounded-full px-1.5 py-1',
        rowStyle: (isCurrent) => ({ background: isCurrent ? 'rgba(255,255,255,0.10)' : 'transparent' }),
        numStyle: (isCurrent) => ({ color: readableOn(safeBg, safeAccent, 3, '#ffffff', '#111111'), opacity: isCurrent ? 1 : 0.8 }),
        titleStyle: (isCurrent) => ({ color: '#ffffff', opacity: isCurrent ? 1 : 0.9 }),
        requesterStyle: () => ({ color: 'rgba(255,255,255,0.8)' }),
        badgeStyle: pill(safeAccent),
        thumbClass: 'w-[18px] h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 999 }),
      };
    case 'compactinverted':
      return {
        cardClass: `relative w-full overflow-hidden px-3 py-2 border border-black/10 shadow-lg ${expanded ? 'rounded-2xl' : 'rounded-full'}`,
        cardStyle: { background: '#ffffff', color: '#111111' },
        useThumbBg: false,
        headerStyle: { ...headerBase, color: 'rgba(0,0,0,0.45)' },
        rowClass: 'rounded-full px-1.5 py-1',
        rowStyle: (isCurrent) => ({ background: isCurrent ? 'rgba(0,0,0,0.06)' : 'transparent' }),
        numStyle: (isCurrent) => ({ color: readableOn('#ffffff', safeAccent, 4.5, safeAccent, '#111111'), opacity: isCurrent ? 1 : 0.78 }),
        titleStyle: (isCurrent) => ({ color: '#111111', opacity: isCurrent ? 1 : 0.94 }),
        requesterStyle: () => ({ color: '#52525b' }),
        badgeStyle: pill(safeAccent, '#111111'),
        thumbClass: 'w-[18px] h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 999 }),
      };
    case 'simple':
      return {
        cardClass: 'relative w-full overflow-visible px-0 py-1',
        cardStyle: { background: 'transparent', color: '#ffffff' },
        useThumbBg: false,
        headerStyle: { ...headerBase, color: 'rgba(255,255,255,0.72)', textShadow: READABLE_SHADOW },
        rowClass: 'py-0.5',
        rowStyle: () => ({ background: 'transparent' }),
        numStyle: (isCurrent) => ({ color: safeAccent, opacity: isCurrent ? 1 : 0.82, textShadow: READABLE_SHADOW }),
        titleStyle: (isCurrent) => ({ color: '#ffffff', opacity: isCurrent ? 1 : 0.92, textShadow: READABLE_SHADOW }),
        requesterStyle: () => ({ color: 'rgba(255,255,255,0.86)', textShadow: READABLE_SHADOW }),
        badgeStyle: { color: withAlpha(safeAccent, 100), textShadow: READABLE_SHADOW, padding: 0, borderRadius: 0 },
        thumbClass: 'w-8 h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 4, boxShadow: '0 1px 6px rgba(0,0,0,0.55)' }),
      };
    case 'vinyl':
      return {
        cardClass: `relative w-full overflow-hidden px-3 py-2 border border-white/10 shadow-xl backdrop-blur ${expanded ? 'rounded-2xl' : 'rounded-full'}`,
        cardStyle: { background: 'rgba(0,0,0,0.80)', color: '#ffffff' },
        useThumbBg: false,
        headerStyle: { ...headerBase, color: 'rgba(255,255,255,0.5)' },
        rowClass: 'rounded-full px-1.5 py-1',
        rowStyle: (isCurrent) => ({ background: isCurrent ? 'rgba(255,255,255,0.10)' : 'transparent' }),
        numStyle: (isCurrent) => ({ color: readableOn('#000000', safeAccent, 3, safeAccent, '#ffffff'), opacity: isCurrent ? 1 : 0.8 }),
        titleStyle: (isCurrent) => ({ color: '#ffffff', opacity: isCurrent ? 1 : 0.9 }),
        requesterStyle: () => ({ color: 'rgba(255,255,255,0.82)' }),
        badgeStyle: pill(safeAccent),
        thumbClass: 'w-[18px] h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 999, border: '2px solid rgba(255,255,255,0.2)' }),
      };
    case 'vinyl-disc':
      return {
        cardClass: `relative w-full overflow-hidden px-3 py-2 backdrop-blur shadow-xl ${expanded ? 'rounded-2xl' : 'rounded-full'}`,
        cardStyle: {
          background: 'rgba(18,18,22,0.80)',
          color: '#ffffff',
          border: `1px solid ${withAlpha(safeAccent, 55)}`,
          boxShadow: `0 0 28px ${withAlpha(safeAccent, 42)}`,
        },
        useThumbBg: false,
        headerStyle: { ...headerBase, color: 'rgba(255,255,255,0.55)' },
        rowClass: 'rounded-full px-1.5 py-1',
        rowStyle: (isCurrent) => ({ background: isCurrent ? 'rgba(255,255,255,0.10)' : 'transparent' }),
        numStyle: (isCurrent) => ({ color: safeAccent, opacity: isCurrent ? 1 : 0.82 }),
        titleStyle: (isCurrent) => ({ color: '#ffffff', opacity: isCurrent ? 1 : 0.9 }),
        requesterStyle: () => ({ color: 'rgba(255,255,255,0.82)' }),
        badgeStyle: pill(safeAccent),
        thumbClass: 'w-[18px] h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 999, border: `1.5px solid ${withAlpha(safeAccent, 75)}` }),
      };
    case 'color-palette':
      return {
        cardClass: 'relative w-full overflow-hidden rounded-2xl px-3 pt-4 pb-2 border border-white/10',
        cardStyle: { background: '#0f0f0f', color: '#ffffff' },
        useThumbBg: false,
        headerStyle: { ...headerBase, color: 'rgba(255,255,255,0.55)' },
        rowClass: 'rounded-lg px-1.5 py-1',
        rowStyle: (isCurrent) => ({ background: isCurrent ? 'rgba(255,255,255,0.09)' : 'transparent' }),
        numStyle: (isCurrent) => ({ color: readableOn('#0f0f0f', safeAccent, 3, safeAccent, '#ffffff'), opacity: isCurrent ? 1 : 0.82 }),
        titleStyle: (isCurrent) => ({ color: '#ffffff', opacity: isCurrent ? 1 : 0.9 }),
        requesterStyle: () => ({ color: 'rgba(255,255,255,0.82)' }),
        badgeStyle: pill(safeAccent),
        thumbClass: 'w-8 h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 4 }),
        stripColors: [palette.Vibrant, palette.Muted, palette.DarkVibrant, palette.DarkMuted, palette.LightVibrant],
      };
    case 'brutalist':
      return {
        cardClass: 'relative w-full overflow-hidden px-3 pt-4 pb-2',
        cardStyle: { background: '#ffffff', border: '4px solid #000000', borderRadius: 0, boxShadow: '5px 5px 0 #000000', color: '#000000' },
        useThumbBg: false,
        accentBar: true,
        headerStyle: { ...headerBase, color: '#000000', fontSize: 9, letterSpacing: '0.08em' },
        rowClass: 'px-1.5 py-1',
        rowStyle: (isCurrent) => ({ background: isCurrent ? '#000000' : 'transparent', border: '2px solid #000000' }),
        numStyle: (isCurrent) => ({
          background: safeAccent,
          color: contrastText(safeAccent, '#ffffff', '#000000'),
          border: '2px solid #000000',
          padding: '1px 4px',
          borderRadius: 0,
          fontWeight: 900,
        }),
        titleStyle: (isCurrent) => ({ color: isCurrent ? '#ffffff' : '#000000' }),
        requesterStyle: (isCurrent) => ({ color: isCurrent ? 'rgba(255,255,255,0.86)' : 'rgba(0,0,0,0.65)' }),
        badgeStyle: { ...pill(safeAccent, '#000000'), borderRadius: 0, border: '2px solid #000000', padding: '1px 5px' },
        thumbClass: 'w-8 h-[18px] object-cover shrink-0',
        thumbStyle: (isCurrent) => ({ borderRadius: 0, border: `2px solid ${isCurrent ? '#ffffff' : '#000000'}` }),
      };
    case 'wave':
      return {
        cardClass: `relative w-full overflow-hidden shadow-xl ${expanded ? 'rounded-[28px]' : 'rounded-full'}`,
        cardStyle: {
          background: `radial-gradient(circle at 15% 140%, ${withAlpha(safeAccent, 55)}, transparent 60%), radial-gradient(circle at 85% -40%, ${withAlpha(safeAccent, 35)}, transparent 55%), #0c0c0c`,
          border: `1px solid ${withAlpha(safeAccent, 45)}`,
          color: '#ffffff',
        },
        useThumbBg: false,
        headerStyle: { ...headerBase, color: 'rgba(255,255,255,0.55)' },
        rowClass: 'rounded-full px-1.5 py-1',
        rowStyle: (isCurrent) => ({ background: isCurrent ? 'rgba(255,255,255,0.10)' : 'transparent' }),
        numStyle: (isCurrent) => ({ color: readableOn('#0c0c0c', safeAccent, 3, safeAccent, '#ffffff'), opacity: isCurrent ? 1 : 0.82 }),
        titleStyle: (isCurrent) => ({ color: '#ffffff', opacity: isCurrent ? 1 : 0.9 }),
        requesterStyle: () => ({ color: 'rgba(255,255,255,0.82)' }),
        badgeStyle: pill(safeAccent),
        thumbClass: 'w-[18px] h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 999, border: '2px solid #0c0c0c' }),
      };
    case 'retro8bit':
      return {
        cardClass: 'relative w-full overflow-hidden px-3 py-2',
        cardStyle: {
          background: safeBg,
          border: `2px solid ${safeAccent}`,
          borderRadius: 0,
          boxShadow: `4px 4px 0 ${shadeHex(safeBg, 0.5)}`,
          color: '#ffffff',
        },
        useThumbBg: false,
        headerStyle: { ...headerBase, color: 'rgba(255,255,255,0.55)', fontSize: 7, letterSpacing: '0.2em' },
        rowClass: '',
        rowStyle: (isCurrent) => ({
          background: isCurrent ? 'rgba(255,255,255,0.12)' : 'transparent',
          padding: '3px 4px',
          borderRadius: 0,
        }),
        numStyle: (isCurrent) => ({ color: safeAccent, opacity: isCurrent ? 1 : 0.85 }),
        titleStyle: (isCurrent) => ({ color: '#ffffff', opacity: isCurrent ? 1 : 0.9 }),
        requesterStyle: () => ({ color: 'rgba(255,255,255,0.8)' }),
        badgeStyle: { background: safeAccent, color: contrastText(safeAccent, '#ffffff', '#000000'), padding: '2px 5px', borderRadius: 0 },
        thumbClass: 'w-8 h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 0, border: `2px solid ${safeAccent}` }),
      };
    case 'standard':
    default: {
      const light = isLightBg(safeBg);
      return {
        cardClass: 'relative w-full overflow-hidden rounded-2xl px-3 py-2 border border-white/10 backdrop-blur-xl',
        cardStyle: {
          background: withAlpha(safeBg, 84),
          color: safeText,
          boxShadow: '0 10px 25px -8px rgba(0,0,0,0.35)',
        },
        useThumbBg: false,
        headerStyle: { ...headerBase, color: withAlpha(safeText, 58) },
        rowClass: 'rounded-lg px-1.5 py-1',
        rowStyle: (isCurrent) => ({ background: isCurrent ? (light ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.10)') : 'transparent' }),
        numStyle: (isCurrent) => ({ color: readableOn(safeBg, safeAccent, 3, '#ffffff', '#111111'), opacity: isCurrent ? 1 : 0.8 }),
        titleStyle: (isCurrent) => ({ color: safeText, opacity: isCurrent ? 1 : 0.92 }),
        requesterStyle: () => ({ color: withAlpha(safeText, 82) }),
        badgeStyle: pill(safeAccent),
        thumbClass: 'w-8 h-[18px] object-cover shrink-0',
        thumbStyle: () => ({ borderRadius: 4 }),
      };
    }
  }
}

function QueueRotator({ queue, currentIndex, accent, showQueue, maxQueue, showAll, collapseSec, reopenSec, queueAnim, peekSeq, theme, bgColor, textColor, palette, className, pixel }: {
  queue: Song[];
  currentIndex: number;
  accent: string;
  showQueue: boolean;
  maxQueue: number;
  showAll: boolean;
  collapseSec: number;
  reopenSec: number;
  queueAnim: string;
  peekSeq: number;
  theme: string;
  bgColor: string;
  textColor: string;
  palette: AccentPalette;
  className?: string;
  pixel?: boolean;
}) {
  const queueSig = queue.map((s) => s.id).join(',');
  const safeCurrentIndex = queue.length ? Math.min(Math.max(0, currentIndex), queue.length - 1) : -1;
  const currentSong = safeCurrentIndex >= 0 ? queue[safeCurrentIndex] : null;

  // Urutan putar: semua kecuali yang sedang main, mulai dari setelah current.
  const upcoming = (() => {
    if (queue.length <= 1) return [];
    const after = queue.slice(safeCurrentIndex + 1);
    const before = queue.slice(0, safeCurrentIndex);
    // current sendiri dilewati; kalau currentIndex di tengah, before = lagu yang sudah lewat → taruh belakang
    const ordered = [...after, ...before].filter((s) => s.id !== currentSong?.id);
    return ordered.slice(0, Math.max(1, maxQueue));
  })();

  const [rotIdx, setRotIdx] = useState(0);
  const [leaving, setLeaving] = useState(false);
  // Mode "tampilkan semua antrean": terbuka saat antrean / lagu aktif berubah,
  // lalu otomatis melipat kembali ke tampilan bergilir setelah collapseSec detik,
  // dan muncul lagi setelah reopenSec detik (bila reopenSec > 0).
  const [expanded, setExpanded] = useState(showAll);
  // Crossfade BG: simpan thumb sebelumnya sebagai overlay yang fade-out
  // di atas BG baru, jadi pergantian album terasa smooth.
  const [bgPrev, setBgPrev] = useState<string | null>(null);
  const prevThumbRef = useRef<string | null>(null);
  // Mode intip: dipicu command chat `!queue`, buka daftar lengkap sementara
  // meskipun opsi "Tampilkan Semua Antrean" mati.
  const [peekOpen, setPeekOpen] = useState(false);
  const lastPeekSeqRef = useRef(peekSeq);
  const effectiveExpanded = expanded || peekOpen;
  const skin = buildQueueSkin({ theme, accent, bgColor, textColor, palette, expanded: effectiveExpanded, pixel });

  // Paksa buka lagi setiap antrean berubah / lagu aktif berganti.
  useEffect(() => {
    if (!showAll || queue.length === 0) return;
    setExpanded(true);
  }, [showAll, queueSig, safeCurrentIndex, queue.length]);

  // Siklus buka -> lipat -> muncul lagi.
  useEffect(() => {
    if (!showAll || queue.length === 0) {
      setExpanded(false);
      return;
    }
    if (expanded) {
      if (collapseSec <= 0) return;
      const t = setTimeout(() => setExpanded(false), collapseSec * 1000);
      return () => clearTimeout(t);
    }
    if (collapseSec <= 0 || reopenSec <= 0) return;
    const t = setTimeout(() => setExpanded(true), reopenSec * 1000);
    return () => clearTimeout(t);
  }, [expanded, showAll, collapseSec, reopenSec, queueSig, safeCurrentIndex, queue.length, peekSeq]);

  // Command `!queue`: buka daftar lengkap sementara lalu lipat lagi.
  useEffect(() => {
    if (peekSeq <= 0 || peekSeq === lastPeekSeqRef.current) return;
    lastPeekSeqRef.current = peekSeq;
    setPeekOpen(true);
  }, [peekSeq]);

  useEffect(() => {
    if (!peekOpen) return;
    // Kalau collapseSec 0 (daftar penuh diatur tetap terbuka), tetap tutup
    // setelah 10 detik agar mode intip tidak menempel selamanya.
    const holdMs = (collapseSec > 0 ? collapseSec : 10) * 1000;
    const t = setTimeout(() => setPeekOpen(false), holdMs);
    return () => clearTimeout(t);
  }, [peekOpen, peekSeq, collapseSec]);

  // Reset bila queue berubah (lagu habis / reorder) agar tidak out-of-bounds.
  useEffect(() => {
    setRotIdx(0);
    setLeaving(false);
  }, [queueSig, safeCurrentIndex]);

  // Siklus: tampil (fade up) → tahan → fade down → next.
  useEffect(() => {
    if (effectiveExpanded) {
      setLeaving(false);
      return;
    }
    if (upcoming.length <= 1) return;
    const HOLD_MS = 2600;
    const OUT_MS = 450;
    const hold = setTimeout(() => setLeaving(true), HOLD_MS);
    const next = setTimeout(() => {
      setRotIdx((i) => (i + 1) % upcoming.length);
      setLeaving(false);
    }, HOLD_MS + OUT_MS);
    return () => {
      clearTimeout(hold);
      clearTimeout(next);
    };
  }, [effectiveExpanded, rotIdx, upcoming.length, queueSig, safeCurrentIndex]);

  const showExpandedList = ((showAll && expanded) || peekOpen) && queue.length > 0;
  const item = upcoming[Math.min(rotIdx, upcoming.length - 1)];
  // Nomor antrian asli (1-based) biar konsisten dengan dock.
  const origIdx = item ? queue.findIndex((s) => s.id === item.id) : -1;
  const thumb = showExpandedList ? (currentSong ? ytThumb(currentSong.videoId) : null) : item ? ytThumb(item.videoId) : null;

  // BG crossfade: tiap thumb berubah, overlay BG lama di-fade-out di atas BG baru.
  const bgThumb = skin.useThumbBg ? (thumb ?? null) : null;
  useEffect(() => {
    const p = prevThumbRef.current;
    if (p === bgThumb) return;
    prevThumbRef.current = bgThumb;
    if (p) {
      setBgPrev(p);
      const timer = setTimeout(() => setBgPrev(null), 650);
      return () => clearTimeout(timer);
    }
    setBgPrev(null);
  }, [bgThumb]);

  if (!showQueue) return null;
  if (!showExpandedList && (upcoming.length === 0 || !item)) return null;

  const bgOf = (th: string | null): CSSProperties => {
    if (!skin.useThumbBg) return {};
    if (th) {
      return { background: `linear-gradient(0deg, ${withAlpha(bgColor, 92)}, ${withAlpha(bgColor, 62)}), url('${th}') center/cover` };
    }
    return { background: withAlpha(bgColor, 90) };
  };
  const pixelFont = pixel ? "'Press Start 2P', monospace" : undefined;
  // Kunci animasi: berubah saat panel muncul, membuka daftar penuh, atau melipat kembali.
  // Elemen konten di-remount agar animasi pilihan user diputar ulang dengan mulus.
  const animSig = showQueue && (showExpandedList || (upcoming.length > 0 && !!item)) ? (showExpandedList ? 'all' : 'rot') : '';
  const animClass = QUEUE_ANIM_CLASS[queueAnim] || '';

  return (
    <div
      className={`${skin.cardClass} ${className || ''}`}
      style={{ ...skin.cardStyle, ...bgOf(thumb) }}
    >
      {skin.accentBar && (
        <div aria-hidden className="absolute inset-x-0 top-0" style={{ height: 7, background: accent, borderBottom: '3px solid #000000' }} />
      )}
      {skin.stripColors && (
        <div aria-hidden className="absolute inset-x-0 top-0 flex" style={{ height: 6 }}>
          {skin.stripColors.map((c, i) => (
            <div key={`${c}-${i}`} className="flex-1" style={{ background: c }} />
          ))}
        </div>
      )}
      {skin.useThumbBg && bgPrev && bgPrev !== thumb && (
        <div key={bgPrev} className="absolute inset-0 queue-bg-fadeout" style={bgOf(bgPrev)} />
      )}
      <div key={animSig} className={`relative ${animClass}`}>
      {showExpandedList ? (
        <>
          <div style={{ ...skin.headerStyle, ...(pixel ? { fontFamily: pixelFont, fontSize: 7, letterSpacing: '0.2em' } : {}) }}>
            Antrean ({queue.length})
          </div>
          <div className="mt-1.5 space-y-1">
            {queue.map((song, idx) => {
              const isCurrent = idx === safeCurrentIndex;
              const rowThumb = ytThumb(song.videoId);
              return (
                <div
                  key={song.id}
                  className={`flex items-center gap-2 min-w-0 pointer-events-none select-none ${skin.rowClass}`}
                  style={skin.rowStyle(isCurrent, idx)}
                >
                  <span
                    className={`font-mono shrink-0 tabular-nums ${isCurrent ? 'font-black' : ''}`}
                    style={{ ...skin.numStyle(isCurrent, idx), fontSize: pixel ? 7 : 10, fontFamily: pixelFont }}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  {rowThumb ? (
                    <img src={rowThumb} alt="" className={skin.thumbClass} style={skin.thumbStyle(isCurrent)} loading="lazy" />
                  ) : null}
                  <span
                    className={`truncate flex-1 ${isCurrent ? 'font-black' : 'font-bold'}`}
                    style={{ ...skin.titleStyle(isCurrent), fontSize: pixel ? 8 : 11, fontFamily: pixelFont }}
                  >
                    {song.title}
                  </span>
                  {isCurrent && (
                    <span
                      className="shrink-0 font-black uppercase"
                      style={{ ...skin.badgeStyle, fontSize: pixel ? 6 : 8, letterSpacing: '0.08em', fontFamily: pixelFont }}
                    >
                      ▶ Play
                    </span>
                  )}
                  {song.requestedBy && (
                    <span
                      className="truncate shrink-0 max-w-[100px]"
                      style={{ ...skin.requesterStyle(isCurrent), fontSize: pixel ? 7 : 10, fontFamily: pixelFont }}
                    >
                      {song.requestedBy}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : item ? (
        <>
          <div style={{ ...skin.headerStyle, ...(pixel ? { fontFamily: pixelFont, fontSize: 7, letterSpacing: '0.2em' } : {}) }}>
            Up Next ({queue.length - 1})
          </div>
          <div
            key={item.id}
            className={`flex items-center gap-2 min-w-0 mt-1 pointer-events-none select-none ${leaving ? 'queue-fade-down' : 'queue-fade-up'}`}
          >
            <span className="font-mono shrink-0 tabular-nums" style={{ ...skin.numStyle(false, origIdx), fontSize: pixel ? 7 : 10, fontFamily: pixelFont }}>
              {origIdx >= 0 ? String(origIdx + 1).padStart(2, '0') : '•'}
            </span>
            {thumb ? (
              <img src={thumb} alt="" className={skin.thumbClass} style={skin.thumbStyle(false)} loading="lazy" />
            ) : null}
            <span
              className="truncate flex-1 font-black"
              style={{ ...skin.titleStyle(false), fontSize: pixel ? 9 : 12, fontFamily: pixelFont }}
            >
              {item.title}
            </span>
            {item.requestedBy && (
              <span
                className="truncate shrink-0 max-w-[100px]"
                style={{ ...skin.requesterStyle(false), fontSize: pixel ? 7 : 10, fontFamily: pixelFont }}
              >
                {item.requestedBy}
              </span>
            )}
          </div>
        </>
      ) : null}
      </div>
    </div>
  );
}

type Song = {
  id: string;
  url: string;
  videoId?: string;
  kind: SongKind;
  title: string;
  requestedBy?: string;
  platform?: string;
  addedAt?: number;
};

type SongUpdate = {
  room: string;
  queue: Song[];
  currentIndex: number;
  isPlaying: boolean;
  position: number;
  duration: number;
  // Volume output (0-100) + mute dari Dock / Mobile Dock.
  volume?: number;
  muted?: boolean;
  reporterId?: string | null;
  // Nomor urut perintah lompat posisi dari server. Display HANYA seek
  // saat angka ini berubah; laporan progres rutin (tiap detik) diabaikan
  // agar lagu tidak restart/mundur sendiri.
  seekSeq?: number;
};

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          width?: string | number;
          height?: string | number;
          videoId?: string;
          playerVars?: Record<string, unknown>;
          events?: {
            onReady?: (e: { target: YTPlayer }) => void;
            onStateChange?: (e: { data: number; target: YTPlayer }) => void;
            onError?: () => void;
          };
        },
      ) => YTPlayer;
      PlayerState?: { ENDED: number; PLAYING: number; PAUSED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

type YTPlayer = {
  loadVideoById: (id: string, startSeconds?: number) => void;
  cueVideoById: (id: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (s: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  mute: () => void;
  unMute: () => void;
  setVolume: (v: number) => void;
  destroy?: () => void;
};

const YT_SCRIPT = 'https://www.youtube.com/iframe_api';
let ytScriptLoading: Promise<void> | null = null;

function loadYouTubeAPI(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytScriptLoading) return ytScriptLoading;
  ytScriptLoading = new Promise<void>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    // Fallback kalau callback tidak terpanggil - polling YT.Player
    const poll = setInterval(() => {
      if (window.YT?.Player) {
        clearInterval(poll);
        resolve();
      }
    }, 300);
    setTimeout(() => {
      clearInterval(poll);
      resolve();
    }, 15000);
    if (!document.querySelector(`script[src="${YT_SCRIPT}"]`)) {
      const tag = document.createElement('script');
      tag.src = YT_SCRIPT;
      document.head.appendChild(tag);
    }
  });
  return ytScriptLoading;
}

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

function MusicInner() {
  const searchParams = useSearchParams();
  const params = new URLSearchParams(searchParams.toString());
  const privateKey = getStringParam(params, 'key', getStringParam(params, 'privateKey', getStringParam(params, 'room', '')));
  const obsMode = getBoolParam(params, 'obs', false) || getBoolParam(params, 'transparent', false);
  const simulate = getBoolParam(params, 'simulate', false) || getBoolParam(params, 'preview', false);

  const theme = getStringParam(params, 'theme', 'standard');
  const font = getStringParam(params, 'font', 'Outfit');
  const fontSize = getIntParam(params, 'fontSize', 16);
  const accent = getStringParam(params, 'accent', '#22c55e');
  const showQueue = getBoolParam(params, 'showQueue', true);
  const maxQueue = Math.max(1, Math.min(10, getIntParam(params, 'maxQueue', 5)));
  // Opsi daftar antrean penuh: terbuka saat antrean berubah lalu melipat otomatis.
  const queueShowAll = getBoolParam(params, 'queueShowAll', false);
  const queueCollapseSec = Math.max(0, Math.min(120, getIntParam(params, 'queueCollapseSec', 10)));
  const queueReopenSec = Math.max(0, Math.min(300, getIntParam(params, 'queueReopenSec', 20)));
  const queueAnim = getStringParam(params, 'queueAnim', 'slide-from-bottom');
  const showProgress = getBoolParam(params, 'showProgress', true);
  const queuePos: string = getStringParam(params, 'queuePos', 'bottom');
  const waveLayout = getStringParam(params, 'waveLayout', 'horizontal') === 'vertical' ? 'vertical' : 'horizontal';
  const waveDensity = Math.max(1, Math.min(4, getIntParam(params, 'waveDensity', 2)));
  const waveSpeed = Math.max(0.6, Math.min(2.2, Number(params.get('waveSpeed') ?? 1)));
  const marqueeSpeed = Math.max(0.4, Math.min(2.5, Number(params.get('marqueeSpeed') ?? 1)));
  // Param shell ala media-player (biar tema port tampil persis)
  const maxWidth = getIntParam(params, 'maxWidth', 500);
  const verticalAlignment = getStringParam(params, 'verticalAlignment', 'align-to-center');
  const textAlignment = getStringParam(params, 'textAlignment', 'left');
  const useCustomColors = getBoolParam(params, 'useCustomColors', false);
  const color1 = getStringParam(params, 'color1', '#ffffff');
  const color2 = getStringParam(params, 'color2', '#1d1d1d');
  const autoHide = getBoolParam(params, 'autoHide', false);
  const showWhilePaused = getBoolParam(params, 'showWhilePaused', true);
  const swapArtistTrack = getBoolParam(params, 'swapArtistTrack', false);
  const showPrimary = getBoolParam(params, 'showPrimary', true);
  const showSecondary = getBoolParam(params, 'showSecondary', true);
  const displayDuration = getIntParam(params, 'displayDuration', 5);
  const showAnimation = getStringParam(params, 'showAnimation', 'slide-in-from-bottom');
  const hideAnimation = getStringParam(params, 'hideAnimation', 'slide-out-bottom');
  // Auto color dari thumbnail (ala media-player). ?autoColor=0 untuk paksa manual.
  const autoColor = getBoolParam(params, 'autoColor', true);
  // Judul lagu ikut warna aksen. ?colorText=0 untuk putih polos.
  const colorText = getBoolParam(params, 'colorText', true);
  // Fade-out saat queue habis: visual + volume. ?fadeOut=0 untuk mati langsung.
  const fadeOut = getBoolParam(params, 'fadeOut', true);  const fadeOutMs = Math.max(200, Math.min(3000, getIntParam(params, 'fadeOutMs', 800)));
  // Jarum piringan hitam (tema Vinyl Disc).
  const showTonearm = getBoolParam(params, 'showTonearm', true);
  const showTextRing = getBoolParam(params, 'showTextRing', true);
  const vinylDiscOutline = getBoolParam(params, 'vinylDiscOutline', true);
  const vinylDiscSpin = Math.max(5, Math.min(120, getIntParam(params, 'vinylDiscSpin', 35)));
  // Label nama + hex di tema Color Palette. ?paletteLabels=0 untuk sembunyikan.
  const paletteLabels = getBoolParam(params, 'paletteLabels', true);
  // ?muted=1 → tab ini bisu permanen dan TIDAK pernah jadi reporter.
  // Pakai untuk preview browser agar tidak rebutan posisi dengan OBS.
  const forceMuted = getBoolParam(params, 'muted', false) || getBoolParam(params, 'mute', false);
  const qpRow = queuePos === 'left' || queuePos === 'right';
  const qpFirst = queuePos === 'top' || queuePos === 'left';
  const qpLast = queuePos === 'bottom' || queuePos === 'right';
  const qpNarrow = queuePos === 'left' || queuePos === 'right' ? 'w-[240px]' : undefined;
  const pos = getStringParam(params, 'pos', 'bl');
  const posStyle = getPositionStyle(pos);

  const [queue, setQueue] = useState<Song[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  // Penanda permintaan tampilkan antrean dari chat (!queue).
  const [queuePeekSeq, setQueuePeekSeq] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [connected, setConnected] = useState(false);
  const [visible, setVisible] = useState(true);
  const [animClass, setAnimClass] = useState<string>(showAnimation);
  // Palet auto-color dari thumbnail lagu aktif (ala media-player).
  const [palette, setPalette] = useState<AccentPalette>(vibrantDefaults);
  // Fade-out saat queue habis: tahan lagu terakhir di layar sambil opacity → 0,
  // lalu lepas setelah fadeOutMs. Selama fading, audio ikut di-fade volumenya.
  const [displaySong, setDisplaySong] = useState<Song | null>(null);
  const [fadingOut, setFadingOut] = useState(false);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Identitas tab ini - server hanya menerima laporan progres dari SATU reporter
  // agar banyak tab/OBS source tidak saling menimpa posisi. Semua tab tetap
  // memutar audio masing-masing (biar kedengaran di tiap tempat), dan semua
  // tab mengikuti seek dari dock.
  const [clientId] = useState(() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
  const clientIdRef = useRef(clientId);
  const [reporterId, setReporterId] = useState<string | null>(null);
  const isLeader = !reporterId || reporterId === clientId;
  // Cermin untuk dibaca dari callback/interval (tanpa akses ref saat render).
  const leaderRef = useRef(true);
  useEffect(() => { leaderRef.current = isLeader; }, [isLeader]);

  // Deteksi audio diblokir browser (autoplay policy) - tampilkan tombol suara.
  const [audioBlocked, setAudioBlocked] = useState(false);
  const blockedRef = useRef(false);
  const lastAdvanceRef = useRef({ pos: -1, at: 0 });
  const markBlocked = () => {
    if (!blockedRef.current) {
      blockedRef.current = true;
      setAudioBlocked(true);
    }
  };

  // Gesture pengguna membuka suara permanen (per load halaman).
  // Sebelum ada gesture: tab browser memutar BISU (diizinkan policy) agar
  // progres tetap jalan & sync; OBS (obs=1) langsung coba bersuara.
  const [unblocked, setUnblocked] = useState(false);
  const unblockedRef = useRef(false);

  // Late-joiner (pindah scene / buka tab belakangan): kejar posisi server
  // saat lagu dimuat, agar semua tema/scene langsung sync.
  const pendingSeekRef = useRef(0);
  // Perintah seek terakhir dari server yang sudah diikuti.
  // Laporan progres rutin tanpa seekSeq baru WAJIB diabaikan.
  const lastSeekSeqRef = useRef<number | null>(null);
  // URL audio yang sudah dimuat - bandingkan via ref, bukan a.src
  // (a.src ternormalisasi browser sehingga perbandingan string gagal).
  // Disimpan per lagu (id+url) agar request URL yang sama 2x tetap restart.
  const lastAudioUrlRef = useRef('');
  const lastAudioIdRef = useRef('');

  // visibility ala media-player: autoHide setelah displayDuration
  const setVisibility = (v: boolean) => {
    if (hideTimeoutRef.current) { clearTimeout(hideTimeoutRef.current); hideTimeoutRef.current = null; }
    if (v) {
      setAnimClass(showAnimation);
      setVisible(true);
      if (autoHide) {
        hideTimeoutRef.current = setTimeout(() => setVisibility(false), displayDuration * 1000);
      }
    } else {
      setAnimClass(hideAnimation);
      setTimeout(() => setVisible(false), 500);
    }
  };

  useEffect(() => () => {
    if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
  }, []);

  const socketRef = useRef<Socket | null>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const ytReadyRef = useRef(false);
  const lastVideoRef = useRef('');
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const liveRef = useRef({ isPlaying: false, currentId: '', position: 0, duration: 0 });
  liveRef.current.isPlaying = isPlaying;
  // Jenis lagu aktif untuk reporter progres (dibaca lewat ref agar interval
  // tidak dibuat ulang tiap song-update).
  const liveSong = queue.length ? queue[Math.min(currentIndex, queue.length - 1)] : null;
  const liveSongKindRef = useRef<SongKind>('youtube');
  liveSongKindRef.current = liveSong?.kind || 'youtube';
  // Pantau heartbeat reporter lain: kalau reporterId tidak pernah mengirim
  // update > 7 dtk, kunci dianggap basi dan display ini boleh mengambil alih.
  const reporterIdRef = useRef<string | null>(null);
  const lastReporterBeatRef = useRef(0);
  // Volume output dari Dock / Mobile Dock (0..1) + mute terpisah. Dipakai
  // semua tempat yang menyetel volume player (sync, keep-alive OBS, fade).
  const volumeRef = useRef(1);
  const userMutedRef = useRef(false);
  const outputGain = useCallback(() => {
    if (forceMuted || userMutedRef.current) return 0;
    return Math.max(0, Math.min(1, volumeRef.current));
  }, [forceMuted]);
  const applyOutputGain = useCallback(() => {
    const gain = outputGain();
    try { if (audioRef.current) audioRef.current.volume = gain; } catch { /* abaikan */ }
    try {
      if (ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.setVolume(Math.round(gain * 100));
      }
    } catch { /* abaikan */ }
  }, [outputGain]);

  useEffect(() => loadGoogleFont(font, '400;700;900', 'music-font'), [font]);

  // --- Mode simulate: data demo lokal, progress jalan tanpa socket ---
  useEffect(() => {
    if (!simulate) return;
    const demo: Song[] = [
      { id: 'demo1', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ', kind: 'youtube', title: 'Demo Song - Never Gonna Give You Up', requestedBy: 'Penonton_A', platform: 'tiktok', addedAt: Date.now() },
      { id: 'demo2', url: 'https://example.com/demo.mp3', kind: 'audio', title: 'Demo Track Berikutnya (MP3)', requestedBy: 'Penonton_B', platform: 'youtube', addedAt: Date.now() },
    ];
    setQueue(demo);
    setCurrentIndex(0);
    setIsPlaying(true);
    setPosition(0);
    setDuration(214);
    const id = setInterval(() => {
      setPosition((p) => {
        if (p + 1 >= 214) {
          setCurrentIndex((ci) => (ci + 1) % demo.length);
          return 0;
        }
        return p + 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [simulate]);

  // --- Socket: terima song-update ---
  useEffect(() => {
    if (simulate) return;
    const socket: Socket = io(getSocketUrl(), { transports: ['websocket', 'polling'] });
    socketRef.current = socket;
    const room = privateKey || '';
    const auth = { key: privateKey, privateKey, room };
    socket.on('connect', () => {
      setConnected(true);
      socket.emit('join-room', room);
      socket.emit('song-get', auth);
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('song-queue-reveal', (data: { room?: string } | undefined) => {
      if (data && data.room && data.room !== room) return;
      setQueuePeekSeq((n) => n + 1);
    });
    socket.on('song-update', (data: SongUpdate & { room?: string }) => {
      // Backend broadcast global - hanya terima update milik room sendiri
      // agar queue tidak tertukar antar streamer / tidak kosong karena room lain.
      if (data && data.room && data.room !== room) return;
      if (typeof data.reporterId === 'string' || data.reporterId === null || data.reporterId === undefined) {
        const rid = data.reporterId ?? null;
        reporterIdRef.current = rid;
        lastReporterBeatRef.current = rid ? Date.now() : 0;
        setReporterId(rid);
      }
      // Volume + mute dari dock/mobile dock: terapkan langsung ke player yang
      // sedang aktif tanpa menunggu efek sync berikutnya.
      const prevVol = volumeRef.current;
      const prevMuted = userMutedRef.current;
      if (typeof data.volume === 'number' && isFinite(data.volume)) {
        volumeRef.current = Math.max(0, Math.min(100, Math.round(data.volume))) / 100;
      }
      userMutedRef.current = data.muted === true || volumeRef.current <= 0;
      if (volumeRef.current !== prevVol || userMutedRef.current !== prevMuted) applyOutputGain();
      const q = Array.isArray(data.queue) ? data.queue : [];
      setQueue(q);
      const idx = Math.max(0, Math.min(typeof data.currentIndex === 'number' ? data.currentIndex : 0, Math.max(0, q.length - 1)));
      setCurrentIndex(q.length ? idx : 0);
      setIsPlaying(!!data.isPlaying);
      const cur = q[idx];
      const prevId = liveRef.current.currentId;
      const incomingSeq = typeof (data as SongUpdate).seekSeq === 'number' ? (data as SongUpdate).seekSeq as number : null;
      if (cur && cur.id !== prevId) {
        liveRef.current.currentId = cur.id;
        setPosition(typeof data.position === 'number' ? data.position : 0);
        // Ingat posisi server - player yang baru dimuat langsung kejar ke sini
        // (penting saat pindah scene / tab dibuka belakangan).
        pendingSeekRef.current = typeof data.position === 'number' && data.position > 2 ? data.position : 0;
        if (incomingSeq !== null) lastSeekSeqRef.current = incomingSeq;
        setVisibility(true);
      } else if (incomingSeq !== null && lastSeekSeqRef.current !== null && incomingSeq !== lastSeekSeqRef.current) {
        // PERINTAH SEEK eksplisit dari dock (seek/choose/next/prev) - semua tab wajib ikut.
        lastSeekSeqRef.current = incomingSeq;
        const target = typeof data.position === 'number' ? data.position : 0;
        const a = audioRef.current;
        if (cur?.kind === 'audio' && a) {
          try {
            if (lastAudioIdRef.current !== cur.id || lastAudioUrlRef.current !== (cur.url || '')) {
              lastAudioIdRef.current = cur.id;
              lastAudioUrlRef.current = cur.url || '';
              a.src = cur.url || '';
            }
            a.currentTime = target;
          } catch { /* abaikan */ }
        }
        const yt = ytPlayerRef.current;
        if (cur?.kind === 'youtube' && yt && ytReadyRef.current) {
          try { yt.seekTo(target, true); } catch { /* abaikan */ }
        } else if (cur?.kind === 'youtube') {
          pendingSeekRef.current = target;
        }
        setPosition(target);
      } else if (incomingSeq !== null && lastSeekSeqRef.current === null) {
        // Sinkronisasi awal (tab baru join, lagu sama): catat seq tanpa seek
        // agar tidak lompat; posisi lokal dari player yang berjalan.
        lastSeekSeqRef.current = incomingSeq;
      }
      // Catatan: laporan progres rutin (tiap detik dari reporter) SENGAJA tidak
      // menggeser posisi player. Dulu kode seek saat selisih >3 detik → lagu
      // mental balik/restart sendiri tiap ada request baru atau saat dua tab
      // (OBS + preview) rebutan reporter. Sync = lagu yang sama, bukan ms sama.
      if (typeof data.duration === 'number' && data.duration > 0) setDuration(data.duration);
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [privateKey, simulate, applyOutputGain]);

  // Display murni penampil: satu-satunya kontrol yang dikirim adalah 'next'
  // otomatis saat lagu selesai (disertai songId agar server bisa dedup bila
  // banyak tab melapor bersamaan). Kontrol lain (seek/play/pause) hanya dari dock.
  const emitEnded = () => {
    const s = socketRef.current;
    if (!s || simulate) return;
    const room = privateKey || '';
    s.emit('song-control', {
      key: privateKey,
      privateKey,
      room,
      clientId: clientIdRef.current,
      action: 'next',
      songId: liveRef.current.currentId,
      // Bedakan lagu habis natural (player ENDED) dari skip manual di dock.
      // Backend memakai ini untuk event Streamer.bot "song ended".
      reason: 'ended',
    });
  };

  const current: Song | null = queue.length ? queue[Math.min(currentIndex, queue.length - 1)] : null;
  const curId = current?.id || '';
  const curKind = current?.kind || 'youtube';
  const curVideoId = current?.videoId || '';
  const curUrl = current?.url || '';
  const curThumb = ytThumb(current?.videoId);
  // Ada musik yang benar-benar bunyi (bukan pause/stop/queue kosong).
  // SEMUA transisi audible → tidak audible wajib fade-out: pause, stop,
  // hapus queue, clear, maupun lagu habis natural.
  const audible = !!current && isPlaying;

  // --- Auto color: ekstrak palet dari thumbnail tiap ganti lagu (ala media-player) ---
  // Seed = judul lagu agar MP3 tanpa cover art tetap dapat warna sendiri per lagu.
  useEffect(() => {
    if (!autoColor) return;
    let cancelled = false;
    getVibrantPalette(curThumb, current?.title || curId).then((pal) => {
      if (!cancelled) setPalette(pal);
    });
    return () => { cancelled = true; };
  }, [curThumb, curId, autoColor]);

  // --- Fade-out: tiap transisi "ada musik bunyi" → "tidak ada yang bunyi" ---
  // Mencakup: pause/stop dari dock, hapus/clear queue, lagu habis natural.
  // Saat queue habis: tahan lagu terakhir + turunkan volume bertahap (tanpa ini
  // audio lama terus bunyi karena efek sync early-return saat !current).
  // Saat pause/stop: player (YT/audio) sudah di-pause instan oleh efek sync,
  // jadi cukup fade visual; lagu ditahan agar play → fade-in mulus.
  useEffect(() => {
    if (simulate) return;
    if (audible && current) {
      if (fadeTimerRef.current) { clearTimeout(fadeTimerRef.current); fadeTimerRef.current = null; }
      setFadingOut(false);
      setDisplaySong(current);
      return;
    }
    if (current) {
      // Pause/stop, queue masih utuh - fade visual saja, tahan lagu untuk fade-in.
      setDisplaySong(current);
      setFadingOut(true);
      return;
    }
    // Queue kosong: kalau tidak ada lagu yang ditahan, tidak ada yang perlu di-fade.
    if (!displaySong) return;
    if (!fadeOut) {
      // Tanpa fade: stop langsung.
      try { audioRef.current?.pause(); } catch { /* abaikan */ }
      try {
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.pauseVideo();
        }
      } catch { /* abaikan */ }
      setFadingOut(false);
      if (fadeTimerRef.current) { clearTimeout(fadeTimerRef.current); fadeTimerRef.current = null; }
      fadeTimerRef.current = setTimeout(() => setDisplaySong(null), 50);
      return;
    }
    setFadingOut(true);
    // Ramp volume → 0 selama fadeOutMs, lalu pause + lepas tampilan.
    const steps = 10;
    const stepMs = Math.max(20, Math.floor(fadeOutMs / steps));
    let step = 0;
    // Ramp dari volume output saat ini (bukan selalu 100%) agar tidak ada
    // lonjakan volume saat fade-out dimulai.
    const baseGain = outputGain();
    const tick = setInterval(() => {
      step += 1;
      const v = Math.max(0, baseGain * (1 - step / steps));
      try {
        if (audioRef.current) audioRef.current.volume = v;
      } catch { /* abaikan */ }
      try {
        if (ytPlayerRef.current && ytReadyRef.current) ytPlayerRef.current.setVolume(Math.round(v * 100));
      } catch { /* abaikan */ }
      if (step >= steps) {
        clearInterval(tick);
        try { audioRef.current?.pause(); } catch { /* abaikan */ }
        try {
          if (ytPlayerRef.current && ytReadyRef.current) ytPlayerRef.current.pauseVideo();
        } catch { /* abaikan */ }
      }
    }, stepMs);
    if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    fadeTimerRef.current = setTimeout(() => {
      clearInterval(tick);
      setDisplaySong(null);
      setFadingOut(false);
      // Kembalikan ke volume output yang sedang aktif (bisa < 100% / mute).
      applyOutputGain();
    }, fadeOutMs + 100);
    return () => clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, isPlaying, simulate, fadeOut, fadeOutMs]);

  useEffect(() => () => {
    if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
  }, []);

  // --- YT IFrame API: load sekali ---
  useEffect(() => {
    if (simulate) return;
    let cancelled = false;
    loadYouTubeAPI().then(() => {
      if (cancelled || !window.YT?.Player || !ytHostRef.current || ytPlayerRef.current) return;
      try {
        ytPlayerRef.current = new window.YT.Player(ytHostRef.current, {
          width: 2,
          height: 2,
          playerVars: { autoplay: 0, controls: 0 },
          events: {
            onReady: () => { ytReadyRef.current = true; },
            onStateChange: (e) => {
              const ended = window.YT?.PlayerState?.ENDED ?? 0;
              if (e.data === ended) emitEnded();
            },
            onError: () => { markBlocked(); },
          },
        });
      } catch { /* player gagal dibuat - audio tetap jalan */ }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulate]);

  // --- Sinkron player mengikuti current + isPlaying (semua tab bunyi) ---
  useEffect(() => {
    if (simulate || !current) return;
    if (curKind === 'youtube') {
      let cancelled = false;
      loadYouTubeAPI().then(() => {
        if (cancelled || !window.YT?.Player) return;
        // Buat player susulan kalau efek init belum sempat (race)
        if (!ytPlayerRef.current && ytHostRef.current) {
          try {
            ytPlayerRef.current = new window.YT.Player(ytHostRef.current, {
              width: 2,
              height: 2,
              playerVars: { autoplay: 1, controls: 0 },
              events: {
                onReady: () => { ytReadyRef.current = true; },
                onStateChange: (e) => {
                  const ended = window.YT?.PlayerState?.ENDED ?? 0;
                  if (e.data === ended) emitEnded();
                },
                onError: () => { markBlocked(); },
              },
            });
          } catch { return; }
        }
        const yt = ytPlayerRef.current;
        if (!yt) return;
        const apply = () => {
          if (cancelled) return;
          try {
            // Suara diizinkan: OBS langsung, tab browser setelah ada gesture.
            // Sebelum itu putar bisu (diizinkan policy) agar progres tetap jalan & sync.
            // ?muted=1 selalu bisu (preview pendamping OBS).
            const allowSound = !forceMuted && (obsMode || unblockedRef.current);
            // Muat ulang HANYA bila lagu berganti (id beda, bukan videoId -
            // request URL/video yang sama 2x tetap reload dari awal).
            // Resume / play-pause cukup play/pause tanpa reload.
            if (lastVideoRef.current !== curId) {
              lastVideoRef.current = curId || '';
              if (curVideoId) yt.loadVideoById(curVideoId);
              // Kejar posisi server (pindah scene / tab dibuka belakangan)
              const ps = pendingSeekRef.current;
              if (ps > 0) {
                try { yt.seekTo(ps, true); } catch { /* poll akan retry */ }
              }
            }
            if (!allowSound) { try { yt.mute(); } catch { /* abaikan */ } }
            else { try { yt.unMute(); yt.setVolume(Math.round(outputGain() * 100)); } catch { /* abaikan */ } }
            if (liveRef.current.isPlaying) yt.playVideo();
            else yt.pauseVideo();
          } catch { /* coba lagi tick berikut */ }
        };
        if (ytReadyRef.current) apply();
        else {
          const t = setTimeout(apply, 800);
          return () => clearTimeout(t);
        }
      });
      return () => { cancelled = true; };
    } else {
      const a = audioRef.current;
      if (!a) return;
      // Reload bila GANTI LAGU (id beda) walaupun URL-nya sama (request duplikat),
      // atau URL-nya memang beda. Bandingkan via ref - a.src ternormalisasi
      // browser (absolute URL) sehingga `a.src !== curUrl` selalu true dan
      // lagu restart dari 0 setiap render.
      if (lastAudioIdRef.current !== curId || lastAudioUrlRef.current !== curUrl) {
        lastAudioIdRef.current = curId;
        lastAudioUrlRef.current = curUrl;
        a.src = curUrl;
      }
      a.volume = outputGain();
      a.muted = forceMuted ? true : !(obsMode || unblockedRef.current);
      if (liveRef.current.isPlaying) {
        a.play().catch((err) => {
          // Browser memblokir autoplay tanpa gesture.
          if (err?.name === 'NotAllowedError') {
            markBlocked();
            if (obsMode) {
              // OBS mengizinkan autoplay. Mulai bisu dulu (paling aman), lalu
              // buka suara begitu playback benar-benar jalan. Keep-alive OBS
              // di bawah juga akan membuka suara kalau langkah ini kelewat.
              try {
                a.muted = true;
                a.play()
                  .then(() => {
                    if (!forceMuted && obsMode) a.muted = false;
                  })
                  .catch(() => {});
              } catch { /* abaikan */ }
            } else {
              // Tab browser biasa: putar bisu dulu agar progres tetap sync,
              // suara dibuka saat ada klik.
              try { a.muted = true; a.play().catch(() => {}); } catch { /* abaikan */ }
            }
          }
        });
      } else a.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curId, curKind, curVideoId, curUrl, isPlaying, simulate, forceMuted]);

  // --- OBS: keep-alive audio ---
  // Di OBS Browser Source, autoplay seharusnya diizinkan. Tetap jaga supaya
  // player tidak pernah tertinggal dalam keadaan mute (mis. setelah buffering
  // atau saat video diganti), karena di OBS tidak ada klik untuk membuka suara.
  useEffect(() => {
    if (!obsMode || forceMuted || simulate) return;
    const keepAlive = () => {
      if (!liveRef.current.isPlaying) return;
      const song = queue[Math.min(currentIndex, Math.max(0, queue.length - 1))];
      if (!song) return;
      try {
        const gain = outputGain();
        if (song.kind === 'audio') {
          const a = audioRef.current;
          if (!a) return;
          if (a.muted) a.muted = false;
          if (Math.abs(a.volume - gain) > 0.005) a.volume = gain;
          if (a.paused) a.play().catch(() => {});
        } else if (song.kind === 'youtube') {
          const yt = ytPlayerRef.current;
          if (!yt || !ytReadyRef.current) return;
          try { yt.unMute(); yt.setVolume(Math.round(gain * 100)); } catch { /* player belum siap */ }
          yt.playVideo();
        }
      } catch { /* player belum siap */ }
    };
    keepAlive();
    const id = setInterval(keepAlive, 1500);
    return () => clearInterval(id);
  }, [obsMode, forceMuted, simulate, isPlaying, queue, currentIndex, outputGain]);

  // --- Poll posisi media (UI) + deteksi audio macet/diblokir ---
  useEffect(() => {
    if (simulate) return;
    const id = setInterval(() => {
      const cur = liveRef.current;
      // Deteksi macet: seharusnya jalan tapi posisi tidak maju >6 detik
      // (autoplay diblokir / stream gagal) → tampilkan tombol suara.
      if (cur.isPlaying) {
        if (Math.abs(cur.position - lastAdvanceRef.current.pos) > 0.01) {
          lastAdvanceRef.current = { pos: cur.position, at: Date.now() };
          if (blockedRef.current) {
            blockedRef.current = false;
            setAudioBlocked(false);
          }
        } else if (Date.now() - lastAdvanceRef.current.at > 6000) {
          markBlocked();
          // Kemungkinan autoplay diblokir / buffering.
          if (obsMode) {
            // Di OBS jangan pernah mute: tidak ada klik untuk membuka suara.
            try {
              const song = queue[Math.min(currentIndex, queue.length - 1)];
              if (song?.kind === 'youtube' && ytReadyRef.current && ytPlayerRef.current) {
                ytPlayerRef.current.unMute();
                ytPlayerRef.current.setVolume(Math.round(outputGain() * 100));
                ytPlayerRef.current.playVideo();
              } else if (song?.kind === 'audio' && audioRef.current) {
                audioRef.current.muted = false;
                audioRef.current.volume = outputGain();
                audioRef.current.play().catch(() => {});
              }
            } catch { /* abaikan */ }
          } else if (!unblockedRef.current) {
            // Tab browser biasa: putar bisu dulu agar progres tetap jalan &
            // sync antar scene, suara dibuka saat ada klik.
            try {
              const song = queue[Math.min(currentIndex, queue.length - 1)];
              if (song?.kind === 'youtube' && ytReadyRef.current && ytPlayerRef.current) {
                ytPlayerRef.current.mute();
                ytPlayerRef.current.playVideo();
              } else if (song?.kind === 'audio' && audioRef.current) {
                audioRef.current.muted = true;
                audioRef.current.play().catch(() => {});
              }
            } catch { /* abaikan */ }
          }
        }
      } else {
        lastAdvanceRef.current = { pos: cur.position, at: Date.now() };
      }
      if (!cur.isPlaying) return;
      const song = queue[Math.min(currentIndex, queue.length - 1)];
      if (!song) return;
      // Retry kejar posisi server bila apply() sebelumnya belum siap
      if (pendingSeekRef.current > 0) {
        const ps = pendingSeekRef.current;
        try {
          if (song.kind === 'audio' && audioRef.current && isFinite(audioRef.current.duration)) {
            audioRef.current.currentTime = ps;
            pendingSeekRef.current = 0;
          } else if (song.kind === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
            ytPlayerRef.current.seekTo(ps, true);
            pendingSeekRef.current = 0;
          }
        } catch { /* coba lagi tick berikut */ }
      }
      if (song.kind === 'audio' && audioRef.current) {
        const a = audioRef.current;
        if (isFinite(a.currentTime)) {
          setPosition(a.currentTime);
          liveRef.current.position = a.currentTime;
        }
        if (isFinite(a.duration) && a.duration > 0) {
          setDuration(a.duration);
          liveRef.current.duration = a.duration;
        }
      } else if (song.kind === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        try {
          const t = ytPlayerRef.current.getCurrentTime();
          const d = ytPlayerRef.current.getDuration();
          if (isFinite(t)) {
            setPosition(t);
            liveRef.current.position = t;
          }
          if (isFinite(d) && d > 0) {
            setDuration(d);
            liveRef.current.duration = d;
          }
        } catch { /* player belum siap */ }
      }
    }, 500);
    return () => clearInterval(id);
  }, [simulate, queue, currentIndex, outputGain]);

  // --- Lapor progress ke server tiap 0,5 detik (hanya reporter) ---
  useEffect(() => {
    if (simulate || forceMuted) return;
    const id = setInterval(() => {
      const s = socketRef.current;
      if (!s || !liveRef.current.isPlaying) return;
      const rid = reporterIdRef.current;
      const lockStale = !!rid && rid !== clientIdRef.current && Date.now() - lastReporterBeatRef.current > 7000;
      if (!leaderRef.current && !lockStale) return;
      // Ambil posisi tepat saat kirim (bukan sampel polling 500ms terakhir)
      // supaya overlay lirik tidak tertinggal beberapa ratus ms.
      let position = liveRef.current.position;
      let duration = liveRef.current.duration;
      let advancing = false;
      const kind = liveSongKindRef.current;
      try {
        if (kind === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
          const yt = ytPlayerRef.current;
          const t = yt.getCurrentTime();
          if (isFinite(t)) position = t;
          const d = yt.getDuration();
          if (isFinite(d) && d > 0) duration = d;
          // Hanya state PLAYING (1) = audio benar-benar berjalan. Saat YouTube
          // masih loading/buffering (state 3/5/0) jangan laporkan maju supaya
          // lirik tidak jalan mendahului lagu lalu lompat mundur.
          try { advancing = yt.getPlayerState() === 1; } catch { advancing = false; }
        } else if (kind === 'audio' && audioRef.current) {
          const a = audioRef.current;
          if (isFinite(a.currentTime)) position = a.currentTime;
          if (isFinite(a.duration) && a.duration > 0) duration = a.duration;
          advancing = !a.paused && !a.ended && !a.seeking && a.readyState >= 3;
        }
      } catch { /* player belum siap */ }
      liveRef.current.position = position;
      liveRef.current.duration = duration;
      const room = privateKey || '';
      s.emit('song-progress', {
        key: privateKey,
        privateKey,
        room,
        clientId: clientIdRef.current,
        // Nomor urut seek terakhir yang sudah diterapkan player ini. Backend
        // memakainya untuk percaya posisi baru segera setelah ganti lagu/seek,
        // tanpa menunggu masa tenggang 2,5 detik (penyebab lirik telat).
        seekSeq: lastSeekSeqRef.current ?? 0,
        position,
        duration,
        isPlaying: true,
        // false saat buffering/loading: overlay lirik membekukan waktu di
        // posisi ini sampai audio benar-benar berbunyi.
        advancing,
      });
    }, 500);
    return () => clearInterval(id);
  }, [privateKey, simulate, reporterId, forceMuted]);

  const fontFamily = `'${font}', sans-serif`;  const pct = duration > 0 ? Math.max(0, Math.min(100, (position / duration) * 100)) : 0;

  const msToTime = (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  // Adapter: state lagu → props tema media-player (dipakai ulang langsung).
  // Saat fading-out (queue habis), pakai lagu terakhir agar animasi keluar smooth.
  const shownSong = current ?? displaySong;
  const shownThumb = ytThumb(shownSong?.videoId) || curThumb;
  const alignmentCls = verticalAlignment === 'align-to-top' ? 'items-start' : verticalAlignment === 'align-to-bottom' ? 'items-end' : 'items-center';
  const textAlignCls = textAlignment === 'center' ? 'text-center' : textAlignment === 'right' ? 'text-right' : 'text-left';
  // Prioritas warna: custom > auto (vibrant dari thumbnail) > aksen manual.
  const autoAccent = palette.LightVibrant || palette.Vibrant || accent;
  const autoBg = palette.DarkMuted || palette.DarkVibrant || '#000000';
  const resolvedBg = useCustomColors ? color2 : autoColor ? autoBg : '#000000';
  const resolvedAccent = useCustomColors ? color1 : autoColor ? autoAccent : accent;
  // Teks judul ikut aksen hanya kalau kontrasnya cukup terhadap background.
  // Kalau warna dari thumbnail terlalu gelap/terang, otomatis fallback ke
  // putih/hitam supaya judul tetap kebaca di OBS.
  const accentText = useCustomColors ? color1 : autoColor ? (palette.Vibrant || autoAccent) : accent;
  const resolvedText = useCustomColors
    ? readableOn(resolvedBg, color1)
    : colorText
      ? readableOn(resolvedBg, accentText)
      : contrastText(resolvedBg, '#ffffff', '#111111');
  // Baris peminta/requester: jangan pakai putih transparan tipis lagi.
  const requesterText = isLightBg(resolvedBg) ? 'rgba(17,17,17,0.82)' : 'rgba(255,255,255,0.86)';
  const primaryText = swapArtistTrack ? (shownSong?.requestedBy || '') : (shownSong?.title || '');
  const secondaryText = swapArtistTrack ? (shownSong?.title || '') : (shownSong?.requestedBy || '');
  const mediaProps = {
    track: primaryText,
    artist: secondaryText,
    art: shownThumb || '',
    bgArt: shownThumb || '',
    palette: {
      Vibrant: autoColor && !useCustomColors ? palette.Vibrant : resolvedAccent,
      Muted: autoColor && !useCustomColors ? palette.Muted : resolvedAccent,
      DarkVibrant: autoColor && !useCustomColors ? palette.DarkVibrant : resolvedAccent,
      DarkMuted: resolvedBg,
      LightVibrant: autoColor && !useCustomColors ? palette.LightVibrant : resolvedAccent,
      LightMuted: autoColor && !useCustomColors ? palette.LightMuted : resolvedAccent,
    },
    accent: resolvedAccent,
    bgColor: resolvedBg,
    textColor: resolvedText,
    progressPercent: pct,
    currentPos: Math.round(position * 1000),
    timeline: duration > 0
      ? {
          Position: Math.round(position * 1000),
          EndTime: Math.round(duration * 1000),
          LastUpdatedTime: new Date().toISOString(),
        }
      : null,
    showAlbumArt: !!curThumb,
    showProgressBar: showProgress,
    showPrimary,
    showSecondary,
    isPausedOverlay: !isPlaying,
    playbackStatus: isPlaying ? 4 : 5,
    textAlignCls,
    msToTime,
    error: null,
    smtcBridgeAddress: '',
    smtcBridgePort: '',
    obsMode,
    showTonearm,
    showTextRing,
    vinylDiscOutline,
    vinylDiscFollowThumbnail: autoColor && !useCustomColors,
    vinylDiscSpin,
    showPaletteLabels: paletteLabels,
  };

  const wrapperVisible = visible || !autoHide || showWhilePaused;
  const themeWrapper = `theme-${theme}`;

  // Klik/sentuhan pengguna = gesture yang membuka blokir autoplay browser.
  // Dipanggil dari tombol suara maupun listener global (klik di mana saja).
  const unblockAudio = () => {
    if (forceMuted) return; // preview muted permanen - jangan pernah buka suara
    unblockedRef.current = true;
    setUnblocked(true);
    blockedRef.current = false;
    setAudioBlocked(false);
    lastAdvanceRef.current = { pos: liveRef.current.position, at: Date.now() };
    pendingSeekRef.current = 0;
    let ytDone = false;
    const tryPlay = () => {
      try {
        const a = audioRef.current;
        if (a && current?.kind === 'audio') {
          if (lastAudioIdRef.current !== curId || lastAudioUrlRef.current !== curUrl) {
            lastAudioIdRef.current = curId;
            lastAudioUrlRef.current = curUrl;
            a.src = curUrl;
          }
          a.muted = false;
          a.volume = outputGain();
          a.play().catch(() => { /* tetap diblokir - tombol muncul lagi */ });
        }
      } catch { /* abaikan */ }
      try {
        if (current?.kind === 'youtube' && ytReadyRef.current && ytPlayerRef.current) {
          if (lastVideoRef.current !== curId && curVideoId) {
            lastVideoRef.current = curId;
            ytPlayerRef.current.loadVideoById(curVideoId);
          }
          ytPlayerRef.current.unMute();
          ytPlayerRef.current.setVolume(Math.round(outputGain() * 100));
          ytPlayerRef.current.playVideo();
          ytDone = true;
        }
      } catch { /* abaikan */ }
    };
    tryPlay();
    // Player YouTube kadang belum siap saat diklik - coba lagi sampai siap (maks 10 detik).
    if (current?.kind === 'youtube' && !ytDone) {
      const t = setInterval(() => {
        tryPlay();
        if (ytDone) clearInterval(t);
      }, 500);
      setTimeout(() => clearInterval(t), 10000);
    }
  };

  // Cermin stabil untuk listener global (daftar sekali, selalu panggil versi terbaru).
  const unblockRef = useRef(unblockAudio);
  useEffect(() => { unblockRef.current = unblockAudio; });

  // Gesture pertama di mana saja langsung buka suara - ala widget donasi.
  useEffect(() => {
    if (simulate) return;
    const h = () => {
      if (!unblockedRef.current) unblockRef.current();
    };
    window.addEventListener('pointerdown', h);
    window.addEventListener('keydown', h);
    window.addEventListener('touchstart', h);
    return () => {
      window.removeEventListener('pointerdown', h);
      window.removeEventListener('keydown', h);
      window.removeEventListener('touchstart', h);
    };
  }, [simulate]);

  // Force html/body transparent saat obs=1 (seperti media-player)
  useEffect(() => {
    if (!obsMode) return;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    return () => { document.documentElement.style.background = ''; document.body.style.background = ''; };
  }, [obsMode]);

  // Penanda build di console - untuk memastikan tab/OBS menjalankan kode terbaru
  // (cache basi adalah penyebab umum "fitur baru tidak jalan").
  useEffect(() => {
    console.info(
      `[music-display] build=2026-10-03-fade-v3 fadeOut=${fadeOut} fadeOutMs=${fadeOutMs} autoColor=${autoColor} colorText=${colorText} theme=${theme}`,
    );
  }, [fadeOut, fadeOutMs, autoColor, colorText, theme]);

  return (
    <div className="w-screen h-screen overflow-hidden bg-transparent" style={{ fontFamily }}>
      {obsMode && <style>{`html,body{background:transparent !important;--background:transparent !important}`}</style>}
      <style>{`.music-eq { display: inline-flex; align-items: flex-end; gap: 2px; height: 14px; }
        .music-eq span { width: 3px; border-radius: 1px; animation: musicEq 0.9s ease-in-out infinite; }
        .music-eq span:nth-child(2) { animation-delay: 0.2s; }
        .music-eq span:nth-child(3) { animation-delay: 0.4s; }
        @keyframes musicEq { 0%, 100% { height: 4px; opacity: 0.6; } 50% { height: 14px; opacity: 1; } }
        #music-player-root { --accent: ${resolvedAccent}; --bg: ${resolvedBg}; --text: ${resolvedText}; }
        .marquee-track { display:block; overflow:hidden; white-space:nowrap; position:relative; }
        .marquee-content { display:inline-block; padding-right: 24px; animation: marquee 10s linear infinite; }
        @keyframes marquee { 0%{transform:translateX(0)} 100%{transform:translateX(-50%)} }
        @keyframes fade-in { from{opacity:0} to{opacity:1} }
        @keyframes fade-out { from{opacity:1} to{opacity:0} }
        @keyframes slide-in-from-top { from{transform:translateY(-20px);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes slide-in-from-bottom { from{transform:translateY(20px);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes slide-in-from-left { from{transform:translateX(-20px);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes slide-in-from-right { from{transform:translateX(20px);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes slide-out-top { to{transform:translateY(-20px);opacity:0} }
        @keyframes slide-out-bottom { to{transform:translateY(20px);opacity:0} }
        @keyframes slide-out-left { to{transform:translateX(-20px);opacity:0} }
        @keyframes slide-out-right { to{transform:translateX(20px);opacity:0} }
        @keyframes queue-fade-up { from{transform:translateY(14px);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes queue-fade-down { from{transform:translateY(0);opacity:1} to{transform:translateY(12px);opacity:0} }
        @keyframes queue-bg-fadeout { from{opacity:1} to{opacity:0} }
        .queue-fade-up { animation: queue-fade-up 0.5s ease forwards }
        .queue-fade-down { animation: queue-fade-down 0.45s ease forwards }
        .queue-bg-fadeout { animation: queue-bg-fadeout 0.6s ease forwards }
        @keyframes qanim-slide-up { from{opacity:0;transform:translateY(18px)} to{opacity:1;transform:translateY(0)} }
        @keyframes qanim-slide-down { from{opacity:0;transform:translateY(-18px)} to{opacity:1;transform:translateY(0)} }
        @keyframes qanim-slide-left { from{opacity:0;transform:translateX(-24px)} to{opacity:1;transform:translateX(0)} }
        @keyframes qanim-slide-right { from{opacity:0;transform:translateX(24px)} to{opacity:1;transform:translateX(0)} }
        @keyframes qanim-fade { from{opacity:0} to{opacity:1} }
        @keyframes qanim-zoom { from{opacity:0;transform:scale(0.86)} to{opacity:1;transform:scale(1)} }
        @keyframes qanim-bounce { 0%{opacity:0;transform:translateY(22px) scale(0.96)} 55%{opacity:1;transform:translateY(-5px) scale(1.02)} 78%{transform:translateY(2px) scale(0.995)} 100%{opacity:1;transform:translateY(0) scale(1)} }
        @keyframes qanim-flip { from{opacity:0;transform:perspective(700px) rotateX(-80deg)} to{opacity:1;transform:perspective(700px) rotateX(0deg)} }
        .qanim { animation-duration: 0.5s; animation-timing-function: cubic-bezier(0.22,1,0.36,1); animation-fill-mode: both; }
        .qanim-slide-up { animation-name: qanim-slide-up }
        .qanim-slide-down { animation-name: qanim-slide-down }
        .qanim-slide-left { animation-name: qanim-slide-left }
        .qanim-slide-right { animation-name: qanim-slide-right }
        .qanim-fade { animation-name: qanim-fade }
        .qanim-zoom { animation-name: qanim-zoom }
        .qanim-bounce { animation-name: qanim-bounce; animation-duration: 0.65s; animation-timing-function: cubic-bezier(0.34,1.56,0.64,1) }
        .qanim-flip { animation-name: qanim-flip; transform-origin: 50% 0% }
        .anim-fade-in { animation: fade-in 0.5s ease forwards }
        .anim-fade-out { animation: fade-out 0.5s ease forwards }
        .anim-slide-in-from-top { animation: slide-in-from-top 0.5s ease forwards }
        .anim-slide-in-from-bottom { animation: slide-in-from-bottom 0.5s ease forwards }
        .anim-slide-in-from-left { animation: slide-in-from-left 0.5s ease forwards }
        .anim-slide-in-from-right { animation: slide-in-from-right 0.5s ease forwards }
        .anim-slide-out-top { animation: slide-out-top 0.5s ease forwards }
        .anim-slide-out-bottom { animation: slide-out-bottom 0.5s ease forwards }
        .anim-slide-out-left { animation: slide-out-left 0.5s ease forwards }
        .anim-slide-out-right { animation: slide-out-right 0.5s ease forwards }`}</style>
      {/* Player tersembunyi 2x2px (YouTube) + audio */}
      <div ref={ytHostRef} style={{ width: 2, height: 2, position: 'absolute', bottom: 0, right: 0, opacity: 0, pointerEvents: 'none' }} />
      <audio
        ref={audioRef}
        onEnded={() => emitEnded()}
        onError={() => { markBlocked(); }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (isFinite(d) && d > 0) {
            setDuration(d);
            liveRef.current.duration = d;
          }
          // Langsung kejar posisi server (pindah scene / tab telat dibuka)
          if (pendingSeekRef.current > 0) {
            try { e.currentTarget.currentTime = pendingSeekRef.current; } catch { /* abaikan */ }
            pendingSeekRef.current = 0;
          }
        }}
      />
      {/* Browser memblokir suara autoplay - klik untuk membuka.
          Disembunyikan di mode OBS agar tidak bocor ke stream. */}
      {!simulate && !obsMode && current && (audioBlocked || (isPlaying && !unblocked)) && (
        <button
          onClick={unblockAudio}
          className="fixed top-3 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-yellow-400 text-black text-[11px] font-black uppercase tracking-widest rounded-full shadow-2xl hover:bg-yellow-300 cursor-pointer"
        >
          🔊 Klik untuk mengaktifkan suara
        </button>
      )}
      {/* Indikator pause di preview (non-OBS): widget di-fade sesuai aturan main,
          jadi kasih tahu user lagunya pause - play lagi dari dock. */}
      {!simulate && !obsMode && current && !isPlaying && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 bg-white/10 border border-white/15 rounded-full text-white/70 text-[10px] font-black uppercase tracking-widest backdrop-blur">
          ⏸ Paused - play dari dock untuk fade-in
        </div>
      )}
      <div id="music-player-root" className={`w-full h-full flex p-4 ${alignmentCls} ${themeWrapper}`} style={{ ...posStyle, background: obsMode ? 'transparent' : undefined } as React.CSSProperties}>
        {shownSong ? (
          <AutoScale defaultBase={500} baseWidth={theme === 'retro8bit' ? 566 : maxWidth > 0 ? maxWidth : theme === 'color-palette' ? 500 : theme === 'minimal' ? 420 : 340}>
          <div
            // Saat fadingOut, class animasi entrance WAJIB dilepas: keyframe-nya pakai
            // fill `forwards` (opacity:1) yang menimpa inline opacity:0 sehingga fade
            // tidak pernah kelihatan dan widget hilang mendadak.
            className={`flex flex-col gap-2 relative w-full overflow-hidden ${wrapperVisible && !fadingOut ? '' : 'opacity-0 pointer-events-none'} ${fadingOut ? '' : 'anim-' + animClass} theme-${theme}`}
            // Transition selalu dipasang agar fade-in saat resume juga mulus.
            style={{ opacity: fadingOut ? 0 : 1, transition: `opacity ${fadeOutMs}ms ease`, pointerEvents: fadingOut ? 'none' : undefined } as React.CSSProperties}
          >
          <div className={qpRow ? 'flex flex-row items-start gap-2' : 'flex flex-col gap-2'}>
          {qpFirst && (
            <QueueRotator queue={queue} currentIndex={currentIndex} accent={resolvedAccent} showQueue={showQueue && theme !== 'minimal'} maxQueue={maxQueue} showAll={queueShowAll} collapseSec={queueCollapseSec} reopenSec={queueReopenSec} queueAnim={queueAnim} peekSeq={queuePeekSeq} theme={theme} bgColor={resolvedBg} textColor={resolvedText} palette={palette} className={qpNarrow} pixel={theme === 'retro8bit'} />
          )}
          {theme === 'minimal' ? (
            <div className="max-w-[420px]">
              <div className="flex items-center gap-2">
                {isPlaying && !fadingOut && (
                  <span className="music-eq shrink-0">
                    <span style={{ background: resolvedAccent }} />
                    <span style={{ background: resolvedAccent }} />
                    <span style={{ background: resolvedAccent }} />
                  </span>
                )}
                <div className="font-black truncate leading-tight" style={{ fontSize, color: resolvedText, textShadow: READABLE_SHADOW }}>
                  {shownSong.title}
                </div>
              </div>
              {shownSong.requestedBy && (
                <div className="text-[11px] font-bold truncate mt-0.5" style={{ color: requesterText, textShadow: READABLE_SHADOW }}>req. {shownSong.requestedBy}</div>
              )}
              {showProgress && (
                <div className="mt-1.5 h-[3px] rounded-full bg-white/15 overflow-hidden w-48 max-w-full">
                  <div className="h-full rounded-full transition-[width]" style={{ width: `${pct}%`, background: resolvedAccent }} />
                </div>
              )}
            </div>
          ) : theme === 'classic' ? (
            <ClassicTheme {...mediaProps} />
          ) : theme === 'matte' ? (
            <MatteTheme {...mediaProps} />
          ) : theme === 'mattedark' ? (
            <MatteDarkTheme {...mediaProps} />
          ) : theme === 'compact' ? (
            <CompactTheme {...mediaProps} />
          ) : theme === 'compactinverted' ? (
            <CompactInvertedTheme {...mediaProps} />
          ) : theme === 'simple' ? (
            <SimpleTheme {...mediaProps} />
          ) : theme === 'card' ? (
            <CardTheme {...mediaProps} />
          ) : theme === 'vinyl' ? (
            <VinylTheme {...mediaProps} />
          ) : theme === 'vinyl-disc' ? (
            <VinylDiscTheme {...mediaProps} />
          ) : theme === 'color-palette' ? (
            <ColorPaletteTheme {...mediaProps} />
          ) : theme === 'brutalist' ? (
            <BrutalistMusicTheme {...mediaProps} />
          ) : theme === 'wave' ? (
            <WaveTheme {...mediaProps} layout={waveLayout} waveDensity={waveDensity} waveSpeed={waveSpeed} marqueeSpeed={marqueeSpeed} />
          ) : theme === 'retro8bit' ? (
            <Retro8BitMusicTheme {...mediaProps} />
          ) : (
            <div className="w-full rounded-2xl overflow-hidden border border-white/10 backdrop-blur-md shadow-2xl" style={{ background: autoColor && !useCustomColors ? `${resolvedBg}e6` : 'rgba(0,0,0,0.7)' }}>
              <div className="flex items-center gap-2.5 px-3 py-2.5">
                {ytThumb(shownSong.videoId) ? (
                  <img src={ytThumb(shownSong.videoId) as string} alt="" className="w-14 h-8 rounded-lg object-cover shrink-0" loading="lazy" />
                ) : (
                  <span className="w-9 h-9 rounded-xl grid place-items-center shrink-0" style={{ background: `${resolvedAccent}26` }}>
                    {isPlaying && !fadingOut ? (
                      <span className="music-eq">
                        <span style={{ background: resolvedAccent }} />
                        <span style={{ background: resolvedAccent }} />
                        <span style={{ background: resolvedAccent }} />
                      </span>
                    ) : (
                      <span className="text-[13px] font-black" style={{ color: resolvedAccent }}>♪</span>
                    )}
                  </span>
                )}
                <div className="flex-1 min-w-0">
                  <div className="font-black truncate leading-tight" style={{ fontSize, color: resolvedText }}>{shownSong.title}</div>
                  <div className="text-[11px] font-bold truncate" style={{ color: requesterText }}>
                    {shownSong.requestedBy ? `req. ${shownSong.requestedBy}` : shownSong.kind === 'youtube' ? 'YouTube' : 'Audio'}
                    {duration > 0 ? ` • ${fmt(position)} / ${fmt(duration)}` : ''}
                  </div>
                </div>
                <span className="text-[9px] font-black uppercase tracking-widest px-2 py-1 rounded-full text-black shrink-0" style={{ background: resolvedAccent }}>
                  {fadingOut ? 'End' : isPlaying ? 'Play' : 'Pause'}
                </span>
              </div>
              {showProgress && (
                <div className="h-0.5 bg-white/10">
                  <div className="h-full transition-[width]" style={{ width: `${pct}%`, background: resolvedAccent }} />
                </div>
              )}
            </div>
          )}
          {qpLast && (
            <QueueRotator queue={queue} currentIndex={currentIndex} accent={resolvedAccent} showQueue={showQueue && theme !== 'minimal'} maxQueue={maxQueue} showAll={queueShowAll} collapseSec={queueCollapseSec} reopenSec={queueReopenSec} queueAnim={queueAnim} peekSeq={queuePeekSeq} theme={theme} bgColor={resolvedBg} textColor={resolvedText} palette={palette} className={qpNarrow} pixel={theme === 'retro8bit'} />
          )}
          </div>
          </div>
          </AutoScale>
        ) : (
          !obsMode && (
            <div className="px-3 py-1.5 bg-yellow-500/20 border border-yellow-500/30 rounded-full text-yellow-300 text-[10px] font-black uppercase tracking-widest">
              {simulate ? 'SIMULATE' : connected ? 'Menunggu request lagu… !song <url>' : 'Menghubungkan…'}
            </div>
          )
        )}
      </div>
    </div>
  );
}

export default function MusicDisplayPage() {
  return (
    <Suspense fallback={<div className="w-screen h-screen bg-transparent" />}>
      <MusicInner />
    </Suspense>
  );
}
