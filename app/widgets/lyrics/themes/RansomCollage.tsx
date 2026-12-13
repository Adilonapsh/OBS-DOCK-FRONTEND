'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { LyricsThemeProps } from './types';
import { buildWordTimings, type LyricWordTiming } from '../../_shared/utils/lyrics';
import './RansomCollage.css';

// Ransom Note Collage - mengikuti HTML referensi "Ransom Note Collage Kinetic
// Lyric Studio": tiap huruf lirik jadi potongan kertas majalah dengan font,
// warna, sudut, dan ukuran acak; muncul satu per satu (stamp-in) lalu
// mengambang halus. Hanya SATU bait aktif yang tampil, transparan untuk OBS.

export const themeMeta = { value: 'ransom-collage', label: 'Ransom Note - Collage' } as const;

type CssVars = CSSProperties & Record<`--${string}`, string | number>;

// Palet potongan kertas majalah (persis referensi).
const PAPER_SWATCHES = [
  { bg: '#f8fafc', fg: '#1e293b' },
  { bg: '#f8fafc', fg: '#b91c1c' },
  { bg: '#f8fafc', fg: '#15803d' },
  { bg: '#f8fafc', fg: '#1d4ed8' },
  { bg: '#18181b', fg: '#f8fafc' },
  { bg: '#dc2626', fg: '#ffffff' },
  { bg: '#dc2626', fg: '#fde047' },
  { bg: '#3b5998', fg: '#f8fafc' },
  { bg: '#fde047', fg: '#dc2626' },
  { bg: '#fef08a', fg: '#1e3a8a' },
  { bg: '#a7f3d0', fg: '#065f46' },
  { bg: '#ddd6fe', fg: '#c2410c' },
] as const;

// 7 variasi font majalah untuk kolase.
const MAG_FONTS = [
  { family: "'Playfair Display', serif", weight: 800 },
  { family: "'Anton', sans-serif", weight: 400 },
  { family: "'Abril Fatface', serif", weight: 400 },
  { family: "'Fredoka', sans-serif", weight: 700 },
  { family: "'Bungee', sans-serif", weight: 400 },
  { family: "'Cinzel', serif", weight: 800 },
  { family: "'Permanent Marker', cursive", weight: 400 },
] as const;

const WORDS_PER_ROW = 3;
// Kata yang telat tampil lebih dari ini (mis. widget dibuka di tengah baris)
// langsung muncul statis, tidak ikut animasi masuk beramai-ramai.
const LATE_ENTER_MS = 900;

const PLATE_CLASSES = ['ransom-plate-yellow', 'ransom-plate-hazard', 'ransom-plate-wire', 'ransom-plate-red'] as const;

const BACKDROPS: Record<string, { background: string; scenery?: boolean; overlay?: boolean }> = {
  'stream-scenery': {
    background: 'linear-gradient(172deg, #1d4ed8 0%, #3b82f6 38%, #60a5fa 46%, #857f54 48%, #9a8c56 64%, #57534e 80%, #292524 100%)',
    scenery: true,
    overlay: true,
  },
  'green-screen': { background: '#00b140' },
  'blue-screen': { background: '#0047bb' },
  'dark-studio': { background: 'radial-gradient(circle at center, #262626 0%, #0a0a0a 100%)' },
};

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick(seed: number, salt: number, mod: number): number {
  const x = Math.imul(seed ^ (salt + 0x9e3779b9), 2654435761) >>> 0;
  return x % mod;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function chunkWords(words: string[], size: number): string[][] {
  const rows: string[][] = [];
  for (let i = 0; i < words.length; i += size) {
    rows.push(words.slice(i, i + size));
  }
  return rows;
}

// Baris makin sedikit -> huruf makin besar.
function rowFactor(count: number): number {
  if (count <= 1) return 1.5;
  if (count === 2) return 1.32;
  if (count === 3) return 1.16;
  return 1;
}

// Bentuk guntingan kertas organik per karakter.
function paperShape(ch: string): string {
  const c = ch.toUpperCase();
  if ('O0QCDGSU'.includes(c)) return '45% 42% 48% 40% / 38% 44% 40% 46%';
  if ('AMNWV4'.includes(c)) return '14px 12px 3px 4px';
  if ('YVT'.includes(c)) return '3px 4px 12px 14px';
  if ('I1JL!'.includes(c)) return '4px 6px 3px 5px';
  return '5px 7px 4px 6px';
}

type TileLook = {
  style: CssVars;
};

function tileLook(seed: number, step: number, ch: string, uppercase: boolean, delaySec: number): TileLook {
  const swatch = PAPER_SWATCHES[pick(seed, step * 11 + 3, PAPER_SWATCHES.length)];
  const font = MAG_FONTS[pick(seed, step * 11 + 4, MAG_FONTS.length)];
  const rotEnd = pick(seed, step * 11 + 5, 90) / 10 - 4.5;
  const rotStart = rotEnd + pick(seed, step * 11 + 6, 241) / 10 - 12;
  const tx = pick(seed, step * 11 + 7, 160) / 10 - 8;
  const ty = 10 + pick(seed, step * 11 + 8, 120) / 10;
  const tyEnd = pick(seed, step * 11 + 9, 26) / 10 - 1.3;
  const scale = 0.95 + pick(seed, step * 11 + 10, 15) / 100;
  return {
    style: {
      backgroundColor: swatch.bg,
      color: swatch.fg,
      fontFamily: font.family,
      fontWeight: font.weight,
      textTransform: uppercase ? 'uppercase' : 'none',
      '--rt-radius': paperShape(ch),
      '--rt-rot-end': `${rotEnd.toFixed(1)}deg`,
      '--rt-rot-start': `${rotStart.toFixed(1)}deg`,
      '--rt-tx': `${tx.toFixed(1)}px`,
      '--rt-ty': `${ty.toFixed(1)}px`,
      '--rt-ty-end': `${tyEnd.toFixed(1)}px`,
      '--rt-scale': scale.toFixed(2),
      '--rt-scuff-x': `${pick(seed, step * 11 + 1, 80) + 10}%`,
      '--rt-scuff-y': `${pick(seed, step * 11 + 2, 80) + 10}%`,
      '--rt-delay': `${delaySec.toFixed(3)}s`,
    },
  };
}

function floatVars(seed: number, step: number, delaySec: number): CssVars {
  return {
    '--rf-dur': `${(2.5 + pick(seed, step * 5 + 1, 100) / 100).toFixed(2)}s`,
    '--rf-delay': `${delaySec.toFixed(3)}s`,
    '--rf-x': `${(0.8 + pick(seed, step * 5 + 2, 120) / 100).toFixed(1)}px`,
    '--rf-y': `${(1.8 + pick(seed, step * 5 + 3, 160) / 100).toFixed(1)}px`,
    '--rf-rot': `${(0.6 + pick(seed, step * 5 + 4, 100) / 100).toFixed(1)}deg`,
  };
}

/* ---------- Dekorasi latar ---------- */

function Scenery() {
  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', top: '40%', right: '-8%', width: '64%', height: '36%', borderRadius: '9999px 9999px 0 0', background: '#8b814c', filter: 'blur(14px)', transform: 'rotate(-3deg)' }} />
      <div style={{ position: 'absolute', top: '46%', left: '-6%', width: '48%', height: '28%', borderRadius: '9999px 9999px 0 0', background: '#9c8c63', filter: 'blur(14px)', transform: 'rotate(3deg)' }} />
      <div style={{ position: 'absolute', bottom: '-8%', left: '-10%', right: '-10%', height: '36%', background: 'linear-gradient(to top right, #18181b, #57534e, #78716c)', filter: 'blur(16px)', transform: 'rotate(6deg)' }} />
      <div style={{ position: 'absolute', bottom: '6%', left: '10%', width: '90%', height: 10, background: 'rgba(254, 243, 199, 0.45)', filter: 'blur(4px)', transform: 'rotate(6deg)' }} />
    </div>
  );
}

function Vignette() {
  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        background: 'radial-gradient(circle at center, transparent 45%, rgba(10, 10, 10, 0.35) 100%)',
      }}
    />
  );
}

/* ---------- Stiker pastel ---------- */

const STICKER_SLOTS: CSSProperties[] = [
  { top: '4%', right: '2%' },
  { bottom: '-6%', left: '34%' },
  { top: '38%', left: '-6%' },
  { bottom: '14%', right: '-4%' },
  { top: '10%', left: '-3%' },
  { bottom: '2%', left: '6%' },
  { top: '-8%', left: '24%' },
  { bottom: '6%', right: '6%' },
];

function StickerArt({ kind }: { kind: string }) {
  switch (kind) {
    case 'sparkle':
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="#bae6fd" stroke="#ffffff" strokeWidth="1.5" aria-hidden>
          <path d="M12 1C12 8.5 15.5 12 23 12C15.5 12 12 15.5 12 23C12 15.5 8.5 12 1 12C8.5 12 12 8.5 12 1Z" />
        </svg>
      );
    case 'starburst':
      return (
        <svg width="42" height="42" viewBox="0 0 32 32" fill="#c7d2fe" stroke="#ffffff" strokeWidth="1.5" aria-hidden>
          <polygon points="16,1 19,10 29,5 23,14 31,18 22,20 27,29 18,24 14,31 12,22 2,26 9,17 1,13 10,11 6,2 15,9" />
        </svg>
      );
    case 'bolt':
      return (
        <svg width="28" height="34" viewBox="0 0 28 34" fill="#fde047" stroke="#ffffff" strokeWidth="2.2" strokeLinejoin="round" aria-hidden>
          <polygon points="17,2 4,19 14,19 11,32 24,15 14,15" />
        </svg>
      );
    case 'note':
      return (
        <svg width="28" height="30" viewBox="0 0 28 30" fill="#fbcfe8" stroke="#ffffff" strokeWidth="2" strokeLinejoin="round" aria-hidden>
          <path d="M11 21V6l13-3v15" />
          <circle cx="7.5" cy="21.5" r="4.5" />
          <circle cx="20.5" cy="18.5" r="4.5" />
        </svg>
      );
    case 'heart':
      return (
        <svg width="26" height="24" viewBox="0 0 26 24" fill="#fda4af" stroke="#ffffff" strokeWidth="2.2" strokeLinejoin="round" aria-hidden>
          <path d="M13 21.5C13 21.5 2.5 14.5 2.5 7.8C2.5 4.6 5 2.2 8 2.2C10.1 2.2 12 3.3 13 5C14 3.3 15.9 2.2 18 2.2C21 2.2 23.5 4.6 23.5 7.8C23.5 14.5 13 21.5 13 21.5Z" />
        </svg>
      );
    case 'arrow':
      return (
        <svg width="36" height="24" viewBox="0 0 36 24" fill="none" aria-hidden>
          <path d="M3 16 C11 5, 22 6, 31 14 M24 8 L32 15 L23 19" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M3 16 C11 5, 22 6, 31 14 M24 8 L32 15 L23 19" stroke="#fdba74" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'question':
      return (
        <div style={{ fontFamily: "'Cinzel', serif", fontWeight: 800, fontSize: '2.6rem', lineHeight: 1, color: '#fef08a', WebkitTextStroke: '5px #ffffff', paintOrder: 'stroke fill' }}>?</div>
      );
    case 'question-inverted':
      return (
        <div style={{ fontFamily: "'Cinzel', serif", fontWeight: 800, fontSize: '2.2rem', lineHeight: 1, color: '#a7f3d0', transform: 'rotate(180deg)', WebkitTextStroke: '4px #ffffff', paintOrder: 'stroke fill' }}>?</div>
      );
    case 'exclaim':
      return (
        <div style={{ fontFamily: "'Cinzel', serif", fontWeight: 800, fontSize: '2.4rem', lineHeight: 1, color: '#fda4af', WebkitTextStroke: '5px #ffffff', paintOrder: 'stroke fill' }}>!</div>
      );
    default:
      return null;
  }
}

function Stickers({ seed, text, staggerMs, count }: { seed: number; text: string; staggerMs: number; count: number }) {
  const items: { kind: string; slot: number; delay: number; rotEnd: number; rotStart: number; dur: number }[] = [
    { kind: 'sparkle', slot: 0, delay: 0.1, rotEnd: 8, rotStart: -28, dur: 2.4 },
    { kind: 'starburst', slot: 1, delay: 0.32, rotEnd: -6, rotStart: -40, dur: 3.2 },
    { kind: 'bolt', slot: 2, delay: 0.22, rotEnd: 12, rotStart: -32, dur: 2.3 },
    { kind: 'note', slot: 3, delay: 0.28, rotEnd: -10, rotStart: 34, dur: 2.8 },
    { kind: 'heart', slot: 4, delay: 0.18, rotEnd: 6, rotStart: -26, dur: 2.6 },
    { kind: 'arrow', slot: 5, delay: 0.4, rotEnd: -8, rotStart: 38, dur: 2.9 },
    { kind: 'question-inverted', slot: 6, delay: 0.36, rotEnd: 4, rotStart: 40, dur: 2.5 },
  ];
  const hasQuestion = text.includes('?');
  const hasExclaim = text.includes('!');
  if (hasQuestion) items.push({ kind: 'question', slot: 7, delay: clampNumber((count * staggerMs) / 1000, 0.3, 1.0), rotEnd: 10, rotStart: -38, dur: 2.4 });
  if (hasExclaim) items.push({ kind: 'exclaim', slot: hasQuestion ? 6 : 7, delay: 0.5, rotEnd: -12, rotStart: 32, dur: 2.2 });

  return (
    <>
      {items.map((item, i) => {
        const rotEnd = pick(seed, i * 13 + 1, 45) - 22;
        const rotStart = rotEnd + pick(seed, i * 13 + 2, 60) - 30;
        return (
          <div
            key={`${item.kind}-${i}`}
            className="ransom-sticker"
            style={{
              ...STICKER_SLOTS[item.slot % STICKER_SLOTS.length],
              '--rs-delay': `${item.delay}s`,
              '--rs-rot-start': `${rotStart.toFixed(0)}deg`,
              '--rs-rot-end': `${rotEnd.toFixed(0)}deg`,
              '--rs-dur': `${item.dur}s`,
            } as CssVars}
          >
            <StickerArt kind={item.kind} />
          </div>
        );
      })}
    </>
  );
}

/* ---------- Collage (teks) ---------- */

type CollageProps = {
  text: string;
  timings: LyricWordTiming[] | null;
  currentPos: number;
  fontSize: number;
  staggerMs: number;
  seed: number;
  uppercase: boolean;
  brutalism: boolean;
  grunge: boolean;
  stickers: boolean;
  align: 'left' | 'center' | 'right';
};

function Collage({ text, timings, currentPos, fontSize, staggerMs, seed, uppercase, brutalism, grunge, stickers, align }: CollageProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(1);
  const [zoom, setZoom] = useState(1);
  const [mountPos] = useState(currentPos);

  const words = timings ? timings.map((t) => t.text) : text.trim().split(/\s+/).filter(Boolean);
  const times = timings ? timings.map((t) => t.timeMs) : null;
  const rows = chunkWords(words, WORDS_PER_ROW);
  const applyUppercase = uppercase;

  // Skala hanya untuk MENYUSUTKAN collage agar muat lebar & tinggi widget.
  useLayoutEffect(() => {
    const fit = () => {
      const outer = outerRef.current;
      const inner = innerRef.current;
      if (!outer || !inner) return;
      const prevZoom = inner.style.zoom;
      inner.style.zoom = '1';
      const naturalW = inner.getBoundingClientRect().width;
      const naturalH = inner.getBoundingClientRect().height;
      inner.style.zoom = prevZoom;
      const availW = outer.getBoundingClientRect().width;
      const availH = (typeof window !== 'undefined' ? window.innerHeight : 0) * 0.86;
      if (!availW || !naturalW) return;
      let next = Math.min(1, (availW * 0.98) / naturalW);
      if (naturalH > 0 && availH > 0) next = Math.min(next, (availH * 0.95) / naturalH);
      next = Math.max(0.08, next);
      if (Math.abs(next - zoomRef.current) > 0.002) {
        zoomRef.current = next;
        setZoom(next);
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (outerRef.current) ro.observe(outerRef.current);
    window.addEventListener('resize', fit);
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(fit).catch(() => {});
    }
    const timer = window.setTimeout(fit, 300);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fit);
      window.clearTimeout(timer);
    };
  }, [text, fontSize]);

  if (!words.length) return null;

  const justify = align === 'right' ? 'flex-end' : align === 'left' ? 'flex-start' : 'center';
  const wordSteps = words.map((_, i) => words.slice(0, i).reduce((acc, w) => acc + Array.from(w).length, 0));
  const charCount = words.reduce((acc, w) => acc + Array.from(w).length, 0);

  const unitMode = (startMs: number | null): 'delay' | 'hidden' | 'enter' | 'static' => {
    if (startMs == null) return 'delay';
    if (currentPos < startMs) return 'hidden';
    return mountPos < startMs + LATE_ENTER_MS ? 'enter' : 'static';
  };

  // Plat brutalism baru muncul saat semua huruf di baris itu sudah waktunya,
  // supaya tidak ada strip kosong panjang saat lirik baru mulai muncul.
  const rowRevealed = (row: string[], rowIndex: number): boolean => {
    if (!times) return true;
    return row.every((_, wIdx) => {
      const wordMs = times[rowIndex * WORDS_PER_ROW + wIdx];
      return wordMs == null || currentPos >= wordMs;
    });
  };

  const renderWord = (word: string, wi: number) => {
    const chars = Array.from(word);
    const wordStep = wordSteps[wi];
    const wordMs = times?.[wi] ?? null;
    return (
      <span key={`w-${wi}-${word}`} style={{ display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap' }}>
        {chars.map((ch, ci) => {
          const step = wordStep + ci;
          const startMs = wordMs == null ? null : wordMs + ci * 45;
          const mode = unitMode(startMs);
          const delaySec = mode === 'delay' ? (step * staggerMs) / 1000 : 0;
          const { style: look } = tileLook(seed, step, ch, applyUppercase, delaySec);
          // Huruf yang belum waktunya tetap menempati layout (pre-styled) supaya
          // lebar baris tidak bergeser saat huruf muncul satu per satu.
          if (mode === 'hidden') {
            return (
              <span
                key={`c-${wi}-${ci}-${ch}`}
                className="ransom-float"
                style={{ ...floatVars(seed, step, 0), animation: 'none', visibility: 'hidden' }}
              >
                <span className="ransom-tile ransom-tile-static" style={look}>
                  {ch}
                </span>
              </span>
            );
          }
          return (
            <span key={`c-${wi}-${ci}-${ch}`} className="ransom-float" style={floatVars(seed, step, delaySec)}>
              <span className={mode === 'static' ? 'ransom-tile ransom-tile-static' : 'ransom-tile'} style={look}>
                {ch}
              </span>
            </span>
          );
        })}
      </span>
    );
  };

  return (
    <div ref={outerRef} style={{ position: 'relative', width: '100%', display: 'flex', alignItems: 'center', justifyContent: justify, overflow: 'visible' }}>
      <div
        ref={innerRef}
        className={grunge ? 'ransom-grunge' : undefined}
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: justify,
          width: 'max-content',
          maxWidth: 'none',
          fontSize: `${fontSize}px`,
          lineHeight: 1.02,
          letterSpacing: '0.01em',
          zoom,
          transformOrigin: align === 'left' ? 'left center' : align === 'right' ? 'right center' : 'center center',
        }}
      >
        {rows.map((row, ri) => (
          <div
            key={`row-${ri}`}
            className="ransom-row"
            style={{ display: 'flex', alignItems: 'center', justifyContent: justify, gap: '0.34em', width: 'max-content' }}
          >
            {brutalism && rowRevealed(row, ri) && (
              <div
                className={`ransom-plate ${PLATE_CLASSES[ri % PLATE_CLASSES.length]}`}
                style={{
                  '--rp-delay': `${(ri * 0.08).toFixed(2)}s`,
                  '--rp-rot': `${ri % 2 === 0 ? -1.4 : 1.4}deg`,
                } as CssVars}
              />
            )}
            {row.map((word, wIdx) => renderWord(word, ri * WORDS_PER_ROW + wIdx))}
          </div>
        ))}

        {stickers && <Stickers seed={seed} text={text} staggerMs={staggerMs} count={charCount} />}
      </div>
    </div>
  );
}

/* ---------- Tema ---------- */

export default function RansomCollageTheme({
  lyrics,
  activeIndex,
  plainLyrics,
  currentPos,
  lyricsAlign,
  lyricsFontSize,
  ransomStagger = 28,
  ransomBackdrop = 'none',
  ransomBrutalism = false,
  ransomGrunge = true,
  ransomStickers = true,
  ransomUppercase = false,
}: LyricsThemeProps) {
  const align: 'left' | 'center' | 'right' =
    lyricsAlign === 'center' ? 'center' : lyricsAlign === 'right' ? 'right' : 'left';
  const staggerMs = clampNumber(Number(ransomStagger) || 28, 10, 75);
  const baseSize = clampNumber(Number(lyricsFontSize) || 16, 10, 64);
  const backdrop = BACKDROPS[ransomBackdrop] || null;

  const safeActive = lyrics.length
    ? clampNumber(activeIndex < 0 ? 0 : activeIndex, 0, lyrics.length - 1)
    : -1;

  // Intro / instrumental: jangan tampilkan lirik lebih awal.
  const started = lyrics.length ? activeIndex >= 0 : Boolean(plainLyrics);
  if (!started) return null;

  const activeLine = safeActive >= 0 ? lyrics[safeActive] : undefined;
  const nextLineMs = safeActive >= 0 ? lyrics[safeActive + 1]?.timeMs : undefined;
  const timings = buildWordTimings(activeLine, nextLineMs);

  let verseText = '';
  if (timings && timings.length) {
    verseText = timings.map((t) => t.text).join(' ');
  } else if (safeActive >= 0) {
    verseText = (lyrics[safeActive]?.text || '').trim();
  } else if (plainLyrics) {
    verseText = plainLyrics.split('\n').map((line) => line.trim()).find(Boolean) || '';
  }
  if (!verseText) return null;

  const wordsForRows = timings ? timings.map((t) => t.text) : verseText.trim().split(/\s+/).filter(Boolean);
  const rowCount = Math.max(1, chunkWords(wordsForRows, WORDS_PER_ROW).length);
  const fontSize = Math.round(clampNumber(baseSize * 2.7 * rowFactor(rowCount), 22, 140));
  const seed = hashString(`${verseText}#${safeActive}#${Math.round(staggerMs)}`);

  return (
    <div className="relative w-full" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Abril+Fatface&family=Anton&family=Bungee&family=Cinzel:wght@800&family=Fredoka:wght@700&family=Permanent+Marker&family=Playfair+Display:ital,wght@0,800;1,800&display=swap');`}</style>

      <div
        className="relative w-full"
        style={{
          borderRadius: backdrop ? 26 : 0,
          background: backdrop?.background,
          overflow: backdrop ? 'hidden' : 'visible',
          boxSizing: 'border-box',
        }}
      >
        {backdrop?.scenery && <Scenery />}
        {backdrop?.overlay && <Vignette />}

        <div
          style={{
            position: 'relative',
            zIndex: 1,
            padding: backdrop ? '40px 34px' : '10px 14px',
            width: '100%',
            display: 'flex',
            justifyContent: 'center',
            boxSizing: 'border-box',
          }}
        >
          <Collage
            key={`${safeActive}-${verseText}`}
            text={verseText}
            timings={timings}
            currentPos={currentPos}
            fontSize={fontSize}
            staggerMs={staggerMs}
            seed={seed}
            uppercase={ransomUppercase}
            brutalism={ransomBrutalism}
            grunge={ransomGrunge}
            stickers={ransomStickers}
            align={align}
          />
        </div>

        {ransomGrunge && <div className="ransom-grain" aria-hidden />}
      </div>
    </div>
  );
}
