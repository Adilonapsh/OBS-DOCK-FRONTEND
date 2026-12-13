'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { LyricsThemeProps } from './types';
import { buildWordTimings, type LyricWordTiming } from '../../_shared/utils/lyrics';
import './ComicInkSlash.css';

// Comic Ink-Slash - mengikuti HTML referensi "Comic Ink-Slash Kinetic Lyric
// Studio": emblem teks miring agresif (skew -11deg / rotate -5deg), huruf
// komik putih ber-outline hitam tebal dengan hard drop shadow, semburan
// goresan tinta diagonal + percikan di belakang teks, 12 variasi animasi
// masuk, dan subteks miring di bawah. Satu bait aktif tampil (baris atas
// kecil, baris bawah raksasa) supaya kontrasnya sama seperti referensi.

export const themeMeta = { value: 'comic-ink-slash', label: 'Comic Ink-Slash - Sketch' } as const;

type CssVars = CSSProperties & Record<`--${string}`, string | number>;

const ANIM_POOL = [
  'comicGlyphSlam',
  'comicGlyphWhip',
  'comicGlyphSquash',
  'comicGlyphDrop',
  'comicGlyphSpin',
  'comicGlyphGlitch',
  'comicGlyphZoomPunch',
  'comicGlyphFlip',
  'comicGlyphPendulum',
  'comicGlyphStretchX',
  'comicGlyphTornado',
  'comicGlyphSplitWave',
] as const;

const FONT_STACKS: Record<string, string> = {
  comic: "'Bangers', cursive",
  marker: "'Permanent Marker', cursive",
};

const BACKDROPS: Record<string, { color?: string; image?: string; dots?: boolean; dark?: boolean }> = {
  paper: {
    image: 'radial-gradient(circle at center, #ffffff 0%, #f4f4f5 100%)',
  },
  halftone: {
    color: '#fafafa',
    dots: true,
  },
  'dark-ink': {
    image: 'radial-gradient(circle at center, #18181b 0%, #09090b 100%)',
    dark: true,
  },
  'green-screen': {
    color: '#00b140',
  },
};

type SlashStroke = { points: string; delay: number };

// Empat varian goresan tinta, koordinat persis dari referensi.
const SLASH_VARIANTS: SlashStroke[][] = [
  [
    { points: '15,295 245,140 265,152 38,302', delay: 0 },
    { points: '75,275 495,28 518,38 110,285', delay: 0.04 },
    { points: '135,282 565,14 585,22 175,294', delay: 0.08 },
    { points: '210,278 545,62 562,74 248,288', delay: 0.11 },
    { points: '295,272 515,122 530,134 328,282', delay: 0.14 },
    { points: '105,115 445,82 475,215 88,242', delay: 0.03 },
    { points: '45,155 155,88 164,98 56,164', delay: 0.16 },
  ],
  [
    { points: '30,45 540,260 520,282 14,68', delay: 0 },
    { points: '85,28 575,235 558,252 68,42', delay: 0.05 },
    { points: '40,275 535,38 558,54 66,292', delay: 0.09 },
    { points: '115,290 580,82 592,98 140,302', delay: 0.13 },
    { points: '130,98 465,105 450,222 118,215', delay: 0.03 },
  ],
  [
    { points: '10,95 570,62 585,78 24,114', delay: 0 },
    { points: '35,135 595,118 588,142 20,158', delay: 0.04 },
    { points: '18,185 560,168 572,190 32,208', delay: 0.08 },
    { points: '65,228 525,215 510,236 48,246', delay: 0.12 },
    { points: '115,95 485,90 495,225 105,228', delay: 0.03 },
  ],
  [
    { points: '300,160 40,35 72,22', delay: 0 },
    { points: '300,160 565,25 585,48', delay: 0.03 },
    { points: '300,160 580,275 552,295', delay: 0.06 },
    { points: '300,160 25,285 12,258', delay: 0.09 },
    { points: '300,160 310,8 332,12', delay: 0.12 },
    { points: '300,160 275,312 298,315', delay: 0.15 },
    { points: '110,102 482,92 498,218 98,226', delay: 0.02 },
  ],
];

// Varian tidak boleh sama berturut-turut (seperti referensi).
let lastSlashVariant = -1;

const WORDS_PER_TOP_ROW_RATIO = 0.4;
const LATE_ENTER_MS = 900;

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pickSlashVariant(seed: number): number {
  let variant = seed % SLASH_VARIANTS.length;
  if (variant === lastSlashVariant) {
    variant = (variant + 1 + (seed % (SLASH_VARIANTS.length - 1))) % SLASH_VARIANTS.length;
  }
  lastSlashVariant = variant;
  return variant;
}

/* ---------- Semburan tinta ---------- */

type InkSplatter = { cx: number; cy: number; r: number; delay: number };

function buildSplatters(seed: number): InkSplatter[] {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const count = 10 + Math.floor(rand() * 8);
  return Array.from({ length: count }, () => ({
    cx: Math.floor(40 + rand() * 520),
    cy: Math.floor(20 + rand() * 280),
    r: Number((1.8 + rand() * 3.5).toFixed(1)),
    delay: Number((rand() * 1.2).toFixed(2)),
  }));
}

function InkSlash({ seed, variant, inkColor }: { seed: number; variant: number; inkColor: string }) {
  const rand = mulberry32(seed);
  const jitterRot = (rand() * 10 - 5).toFixed(1);
  const flipX = rand() < 0.35 ? -1 : 1;
  const scaleJitter = (0.94 + rand() * 0.14).toFixed(2);
  const strokes = SLASH_VARIANTS[variant % SLASH_VARIANTS.length];
  const splatters = useMemo(() => buildSplatters(seed), [seed]);

  return (
    <div className="comic-ink-slash" aria-hidden>
      <svg
        viewBox="0 0 600 320"
        style={{
          width: '100%',
          height: '100%',
          overflow: 'visible',
          transform: `rotate(${jitterRot}deg) scaleX(${flipX}) scale(${scaleJitter})`,
        }}
      >
        {strokes.map((stroke, i) => (
          <polygon
            key={`stroke-${i}`}
            className="comic-ink-stroke"
            points={stroke.points}
            fill={inkColor}
            style={{ '--stroke-delay': `${stroke.delay}s` } as CssVars}
          />
        ))}
        {splatters.map((dot, i) => (
          <circle
            key={`dot-${i}`}
            className="comic-ink-splatter"
            cx={dot.cx}
            cy={dot.cy}
            r={dot.r}
            fill={inkColor}
            style={{ animationDelay: `${dot.delay}s` }}
          />
        ))}
      </svg>
    </div>
  );
}

/* ---------- Emblem ---------- */

type RowWord = { text: string; wi: number };

type EmblemProps = {
  text: string;
  timings: LyricWordTiming[] | null;
  currentPos: number;
  giantSize: number;
  topSize: number;
  staggerMs: number;
  animStyle: string;
  dark: boolean;
  showSlash: boolean;
  verseKey: number;
};

function Emblem({
  text,
  timings,
  currentPos,
  giantSize,
  topSize,
  staggerMs,
  animStyle,
  dark,
  showSlash,
  verseKey,
}: EmblemProps) {
  const [mountPos] = useState(currentPos);

  const words = timings ? timings.map((t) => t.text) : text.trim().split(/\s+/).filter(Boolean);
  const times = timings ? timings.map((t) => t.timeMs) : null;
  const charStepMs = Math.max(staggerMs, 42);

  const rows: RowWord[][] = useMemo(() => {
    if (words.length <= 1) return [words.map((textWord, wi) => ({ text: textWord, wi }))];
    const splitAt = Math.max(
      1,
      Math.min(words.length - 1, Math.round(words.length * WORDS_PER_TOP_ROW_RATIO)),
    );
    return [
      words.slice(0, splitAt).map((textWord, i) => ({ text: textWord, wi: i })),
      words.slice(splitAt).map((textWord, i) => ({ text: textWord, wi: splitAt + i })),
    ];
  }, [words.join('\u0001')]);

  const rowCharStart: number[] = [];
  let running = 0;
  rows.forEach((row) => {
    rowCharStart.push(running);
    running += row.reduce((acc, w) => acc + Array.from(w.text).length, 0);
  });

  const seed = useMemo(() => hashString(`${text}#${verseKey}`), [text, verseKey]);
  const [variant] = useState(() => pickSlashVariant(seed));
  const inkColor = dark ? '#ffffff' : '#09090b';
  const pickAnim = (rowIndex: number) =>
    animStyle === 'random'
      ? ANIM_POOL[Math.abs(verseKey + rowIndex) % ANIM_POOL.length]
      : animStyle;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
      }}
    >
      <div
        className="comic-ink-rig comic-ink-impact"
        style={{
          position: 'relative',
          display: 'inline-block',
          width: 'max-content',
          padding: '10px 12px',
          maxWidth: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
        }}
      >
        {showSlash && <InkSlash seed={seed} variant={variant} inkColor={inkColor} />}

        <div
          data-comic-content
          style={{
            position: 'relative',
            zIndex: 10,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textTransform: 'uppercase',
            lineHeight: 0.84,
            width: 'max-content',
            maxWidth: '100%',
            minWidth: 0,
          }}
        >
          {rows.map((row, rowIndex) => {
            const isTopRow = rows.length > 1 && rowIndex === 0;
            const rowFontSize = isTopRow ? topSize : giantSize;
            const anim = pickAnim(rowIndex);
            const charIndexBase = rowCharStart[rowIndex];
            const isLastRow = rowIndex === rows.length - 1;

            return (
              <div
                key={`row-${rowIndex}`}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'baseline',
                  justifyContent: 'center',
                  columnGap: isTopRow ? '0.21em' : '0.145em',
                  fontSize: `${rowFontSize}px`,
                  lineHeight: 0.84,
                  marginBottom: isLastRow ? 0 : '-0.06em',
                  position: 'relative',
                  zIndex: isTopRow ? 20 : 10,
                  maxWidth: '100%',
                  minWidth: 0,
                  boxSizing: 'border-box',
                }}
              >
                {row.map((word, wordInRow) => {
                  const isSecondaryWord = isTopRow && wordInRow > 0;
                  const chars = Array.from(word.text);
                  const wordCharBase =
                    charIndexBase +
                    row.slice(0, wordInRow).reduce((acc, w) => acc + Array.from(w.text).length, 0);

                  return (
                    <span
                      key={`w-${word.wi}-${word.text}`}
                      style={{ display: 'inline-flex', alignItems: 'baseline', flexWrap: 'wrap', maxWidth: '100%', minWidth: 0 }}
                    >
                      {chars.map((ch, ci) => {
                        const globalIndex = wordCharBase + ci;
                        const rand = mulberry32(seed ^ ((globalIndex + 1) * 2654435761));
                        let baseScale = isSecondaryWord ? 0.72 : 1;
                        if (ci === 0 && !isSecondaryWord) {
                          baseScale *= 1.14;
                        } else {
                          baseScale *= 0.95 + rand() * 0.08;
                        }
                        const charRot = (rand() * 5 - 2.5).toFixed(1);
                        const charY = (rand() * 4 - 2).toFixed(1);

                        const wordMs = times?.[word.wi] ?? null;
                        let mode: 'enter' | 'static' | 'hidden' = 'enter';
                        let delaySec = (globalIndex * charStepMs) / 1000;
                        if (wordMs != null) {
                          const startMs = wordMs + ci * charStepMs;
                          if (currentPos < startMs) {
                            mode = 'hidden';
                          } else if (mountPos < startMs + LATE_ENTER_MS) {
                            mode = 'enter';
                            delaySec = (ci * charStepMs) / 1000;
                          } else {
                            mode = 'static';
                          }
                        }

                        const glyphClass =
                          mode === 'hidden'
                            ? 'comic-ink-glyph comic-ink-glyph-hidden'
                            : mode === 'static'
                              ? 'comic-ink-glyph comic-ink-glyph-static'
                              : 'comic-ink-glyph';

                        const glyphStyle: CssVars = {
                          '--glyph-anim': anim,
                          '--split-dir': globalIndex % 2 === 0 ? '-95px' : '95px',
                          '--char-scale': baseScale.toFixed(2),
                          '--char-rot': `${charRot}deg`,
                          '--char-y': `${charY}px`,
                          '--delay': `${mode === 'enter' ? delaySec.toFixed(3) : 0}s`,
                        };

                        return (
                          <span
                            key={`c-${word.wi}-${ci}-${ch}`}
                            className="comic-ink-live"
                            style={{
                              marginLeft: ci === 0 ? 0 : '-0.03em',
                              visibility: mode === 'hidden' ? 'hidden' : undefined,
                              animation: mode === 'hidden' ? 'none' : undefined,
                              '--float-delay': `${(globalIndex * 0.12).toFixed(2)}s`,
                              '--float-dur': `${(1.9 + (globalIndex % 4) * 0.25).toFixed(2)}s`,
                              '--float-y': `${-(3 + (globalIndex % 3))}px`,
                              '--float-rot': `${globalIndex % 2 === 0 ? 1.6 : -1.6}deg`,
                            } as CssVars}
                          >
                            <span className={glyphClass} style={glyphStyle}>
                              {ch}
                            </span>
                          </span>
                        );
                      })}
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------- Tema ---------- */

export default function ComicInkSlashTheme({
  lyrics,
  activeIndex,
  plainLyrics,
  currentPos,
  artist,
  track,
  lyricsAlign,
  lyricsFontSize,
  comicStagger = 26,
  comicAnim = 'random',
  comicFont = 'comic',
  comicBackdrop = 'none',
  comicSlash = true,
  comicTagline = true,
}: LyricsThemeProps) {
  const safeActive = lyrics.length
    ? clampNumber(activeIndex < 0 ? 0 : activeIndex, 0, lyrics.length - 1)
    : -1;

  const started = lyrics.length ? activeIndex >= 0 : Boolean(plainLyrics);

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

  const baseSize = clampNumber(Number(lyricsFontSize) || 20, 10, 64);
  const giantSize = Math.round(clampNumber(baseSize * 3.2, 40, 240));
  const topSize = Math.round(giantSize * 0.56);
  const taglineSize = Math.max(6, Math.round(giantSize * 0.1));

  const staggerMs = clampNumber(Number(comicStagger) || 26, 10, 70);
  const animStyle = ANIM_POOL.includes(comicAnim as (typeof ANIM_POOL)[number]) ? comicAnim : 'random';
  const fontKey = comicFont === 'marker' ? 'marker' : 'comic';
  const backdrop = BACKDROPS[comicBackdrop] || null;
  const tagline = comicTagline ? (artist || track || '').trim() : '';
  const justify =
    lyricsAlign === 'left' ? 'flex-start' : lyricsAlign === 'right' ? 'flex-end' : 'center';

  // Fit-to-bounds untuk layer OBS. Tema dirender di dalam AutoScale (kotak
  // selebar 560 CSS px yang di-zoom selebar layer), jadi tinggi yang tersedia
  // harus dihitung dalam CSS px: (tinggi viewport - padding) / zoom AutoScale.
  // Konten dibungkus transform scale (bukan zoom) supaya baris tetap di-wrap
  // pada lebar desain, lalu diperkecil proporsional agar tidak pernah ter-crop.
  const fitOuterRef = useRef<HTMLDivElement>(null);
  const fitPanelRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ scale: number; height: number | null }>({
    scale: 1,
    height: null,
  });

  useLayoutEffect(() => {
    const fitToLayer = () => {
      const outer = fitOuterRef.current;
      const panel = fitPanelRef.current;
      if (!outer || !panel || typeof window === 'undefined') return;

      // zoom AutoScale = lebar layar (px) / lebar CSS elemen
      const rect = outer.getBoundingClientRect();
      const cssW = outer.offsetWidth || rect.width;
      if (!cssW) return;
      const renderZoom = rect.width > 0 ? rect.width / cssW : 1;

      const naturalH = panel.offsetHeight;
      const content = panel.querySelector<HTMLElement>('[data-comic-content]');
      const naturalW = content ? content.scrollWidth : panel.scrollWidth;
      if (!naturalH || !naturalW) return;

      // p-6 root = 24px atas/bawah, plus ruang aman untuk outline + shake.
      const availH = Math.max(40, (window.innerHeight - 56) / Math.max(renderZoom, 0.01));
      const availW = Math.max(40, cssW);

      let next = Math.min(1, (availH * 0.95) / naturalH);
      if (naturalW > availW) next = Math.min(next, (availW * 0.98) / naturalW);
      next = clampNumber(next, 0.05, 1);

      const nextH = Math.round(naturalH * next * 100) / 100;
      setFit((prev) => {
        const sameScale = Math.abs(prev.scale - next) <= 0.002;
        const sameHeight = prev.height != null && Math.abs(prev.height - nextH) <= 0.5;
        return sameScale && sameHeight ? prev : { scale: next, height: nextH };
      });
    };

    fitToLayer();
    // Emulation/resize kadang membuat rect baru ter-update setelah frame
    // berikutnya; ulangi beberapa kali supaya skala tidak dihitung dari ukuran
    // viewport lama (penyebab teks ter-crop saat layer OBS di-resize).
    let retryA: number | undefined;
    let retryB: number | undefined;
    const scheduleFit = () => {
      fitToLayer();
      if (retryA) window.clearTimeout(retryA);
      if (retryB) window.clearTimeout(retryB);
      retryA = window.setTimeout(fitToLayer, 80);
      retryB = window.setTimeout(fitToLayer, 480);
    };

    const ro = new ResizeObserver(fitToLayer);
    if (fitPanelRef.current) ro.observe(fitPanelRef.current);
    if (fitOuterRef.current) ro.observe(fitOuterRef.current);
    window.addEventListener('resize', scheduleFit);
    window.addEventListener('orientationchange', scheduleFit);
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(scheduleFit).catch(() => {});
      document.fonts.addEventListener?.('loadingdone', scheduleFit);
    }
    const timer = window.setTimeout(fitToLayer, 320);
    // AutoScale memasang zoom-nya setelah mount; perubahan zoom itu tidak
    // memicu window resize / ResizeObserver (ukuran CSS tetap), jadi hitung
    // ulang beberapa kali di awal supaya skala memakai zoom final.
    const bootTimers = [120, 400, 900, 1600, 2600].map((ms) =>
      window.setTimeout(fitToLayer, ms),
    );
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', scheduleFit);
      window.removeEventListener('orientationchange', scheduleFit);
      document.fonts.removeEventListener?.('loadingdone', scheduleFit);
      window.clearTimeout(timer);
      bootTimers.forEach((t) => window.clearTimeout(t));
      if (retryA) window.clearTimeout(retryA);
      if (retryB) window.clearTimeout(retryB);
    };
  }, [verseText, giantSize, fontKey, backdrop, tagline, comicSlash, justify]);

  if (!started || !verseText) return null;

  const scaled = fit.scale < 0.999;
  const originX = lyricsAlign === 'left' ? 'left' : lyricsAlign === 'right' ? 'right' : 'center';

  return (
    <div
      ref={fitOuterRef}
      className="relative w-full"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: justify,
        height: scaled && fit.height != null ? `${fit.height}px` : undefined,
        fontFamily: "'Inter', system-ui, sans-serif",
      }}
    >
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Bangers&family=Inter:ital,wght@0,400;0,600;0,700;1,500&family=Permanent+Marker&display=swap');`}</style>

      <div
        ref={fitPanelRef}
        className={backdrop?.dark ? 'comic-ink-dark' : undefined}
        style={{
          width: '100%',
          transform: scaled ? `scale(${fit.scale})` : undefined,
          transformOrigin: `top ${originX}`,
          borderRadius: backdrop ? 26 : 0,
          backgroundColor: backdrop?.color,
          backgroundImage: backdrop?.dots
            ? 'radial-gradient(#d4d4d8 0.6px, transparent 0.6px)'
            : backdrop?.image,
          backgroundSize: backdrop?.dots ? '5px 5px' : undefined,
          overflow: backdrop ? 'hidden' : 'visible',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            padding: backdrop ? '30px 24px 34px' : '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: justify,
            justifyContent: 'center',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              width: '100%',
              display: 'flex',
              justifyContent: justify,
              fontFamily: FONT_STACKS[fontKey],
              letterSpacing: fontKey === 'comic' ? '0.03em' : undefined,
            }}
          >
            <Emblem
              key={`${safeActive}-${verseText}`}
              text={verseText}
              timings={timings}
              currentPos={currentPos}
              giantSize={giantSize}
              topSize={topSize}
              staggerMs={staggerMs}
              animStyle={animStyle}
              dark={Boolean(backdrop?.dark)}
              showSlash={comicSlash}
              verseKey={Math.abs(safeActive) + 1}
            />
          </div>

          {tagline && (
            <div
              className="comic-ink-tagline"
              style={{
                marginTop: backdrop ? 16 : 8,
                fontFamily: "'Inter', system-ui, sans-serif",
                fontSize: `${taglineSize}px`,
                fontStyle: 'italic',
                fontWeight: 500,
                letterSpacing: '0.02em',
                textAlign: 'center',
                color: backdrop?.dark ? '#a1a1aa' : '#71717a',
                width: '100%',
              }}
            >
              &bull; {tagline} &bull;
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
