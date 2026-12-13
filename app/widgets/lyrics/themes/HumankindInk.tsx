'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { LyricsThemeProps } from './types';
import { buildWordTimings, type LyricWordTiming } from '../../_shared/utils/lyrics';
import { GRASS_STRIP, INK_DEFS, MASCOT_SVGS } from './HumankindInkAssets';
import './HumankindInk.css';

// HumanKind Ink Illustration - mengikuti referensi "HumanKind Ink Illustration
// Kinetic Lyric Studio": huruf blok hitam besar bertekstur stipple/arsir tinta
// dengan outline putih tebal, garis rerumputan sketsa di bawahnya, delapan
// karakter maskot tinta yang duduk/bertengger di sekitar huruf, dan subteks
// miring ala buku cerita. Satu bait aktif tampil (dipecah 2 baris).

export const themeMeta = { value: 'humankind-ink', label: 'HumanKind Ink - Sketch' } as const;

type CssVars = CSSProperties & Record<`--${string}`, string | number>;

const ANIM_POOL = ['inkLetterPop', 'inkLetterSnap', 'inkLetterDrop'] as const;

const BACKDROPS: Record<string, { color?: string; image?: string; size?: string }> = {
  paper: {
    color: '#ffffff',
    image: 'radial-gradient(rgba(20,20,20,0.04) 0.5px, transparent 0.5px)',
    size: '7px 7px',
  },
  vellum: {
    color: '#faf8f3',
    image: 'radial-gradient(rgba(20,20,20,0.05) 0.5px, transparent 0.5px)',
    size: '6.5px 6.5px',
  },
  green: { color: '#00b140' },
};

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

type RowWord = { text: string; wi: number };

type MascotSpot = {
  svg: string;
  css: { top?: string; bottom?: string; left?: string; right?: string };
  delay: string;
  rot: string;
  enterY: string;
  bobY: string;
  bobRot: string;
  dur: string;
};

function buildMascots(totalChars: number, lineCount: number, staggerMs: number): MascotSpot[] {
  const endDelay = Math.min(0.85, Math.max(0.22, (totalChars * staggerMs) / 1000));
  const end = endDelay.toFixed(2);
  const mid = (endDelay * 0.5).toFixed(2);

  return [
    {
      svg: MASCOT_SVGS.monsterLeft,
      css: { bottom: '-8%', left: '-9%' },
      delay: '0.18s',
      rot: '0deg',
      enterY: '24px',
      bobY: '-3px',
      bobRot: '1.2deg',
      dur: '2.8s',
    },
    {
      svg: MASCOT_SVGS.bearKid,
      css: { bottom: '-6%', left: '16%' },
      delay: '0.26s',
      rot: '0deg',
      enterY: '20px',
      bobY: '-3.5px',
      bobRot: '-1.5deg',
      dur: '2.5s',
    },
    {
      svg: MASCOT_SVGS.mohawkKid,
      css: { bottom: '-6%', left: '31%' },
      delay: '0.32s',
      rot: '0deg',
      enterY: '20px',
      bobY: '-2.5px',
      bobRot: '1.6deg',
      dur: '2.4s',
    },
    {
      svg: MASCOT_SVGS.explorerInU,
      css: { top: lineCount > 1 ? '12%' : '22%', left: '26%' },
      delay: `${mid}s`,
      rot: '-2deg',
      enterY: '-14px',
      bobY: '-2.5px',
      bobRot: '2deg',
      dur: '2.6s',
    },
    {
      svg: MASCOT_SVGS.antlerKid,
      css: { top: lineCount > 1 ? '16%' : '-18%', left: '53%' },
      delay: `${mid}s`,
      rot: '1deg',
      enterY: '-16px',
      bobY: '-3px',
      bobRot: '-1.8deg',
      dur: '2.7s',
    },
    {
      svg: MASCOT_SVGS.peekCone,
      css: { top: lineCount > 1 ? '-6%' : '-22%', right: '12%' },
      delay: `${end}s`,
      rot: '6deg',
      enterY: '16px',
      bobY: '-3px',
      bobRot: '2.5deg',
      dur: '2.2s',
    },
    {
      svg: MASCOT_SVGS.bunsGirl,
      css: { bottom: '-4%', right: '9%' },
      delay: `${(parseFloat(end) + 0.06).toFixed(2)}s`,
      rot: '0deg',
      enterY: '20px',
      bobY: '-2.5px',
      bobRot: '-1.4deg',
      dur: '2.9s',
    },
    {
      svg: MASCOT_SVGS.piratePup,
      css: { bottom: '-6%', right: '-5%' },
      delay: `${(parseFloat(end) + 0.12).toFixed(2)}s`,
      rot: '2deg',
      enterY: '20px',
      bobY: '-3.5px',
      bobRot: '2deg',
      dur: '2.3s',
    },
  ];
}

/* ---------- Panggung lirik + maskot ---------- */

type StageProps = {
  text: string;
  timings: LyricWordTiming[] | null;
  currentPos: number;
  giantSize: number;
  staggerMs: number;
  animStyle: string;
  mascots: boolean;
  caption: string;
  align: string;
  verseKey: number;
};

function Stage({
  text,
  timings,
  currentPos,
  giantSize,
  staggerMs,
  animStyle,
  mascots,
  caption,
  align,
  verseKey,
}: StageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [mountPos] = useState(currentPos);

  const words = timings ? timings.map((t) => t.text) : text.trim().split(/\s+/).filter(Boolean);
  const times = timings ? timings.map((t) => t.timeMs) : null;
  const charStepMs = Math.max(staggerMs, 15);
  const justify = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';

  const rows: RowWord[][] = useMemo(() => {
    if (words.length <= 1) return [words.map((textWord, wi) => ({ text: textWord, wi }))];
    // Bagi dua baris seimbang seperti preset referensi ("HUMAN" / "KIND"):
    // pilih titik potong yang selisih jumlah karakternya paling kecil.
    const lengths = words.map((textWord) => Array.from(textWord).length);
    const total = lengths.reduce((acc, n) => acc + n, 0);
    let splitAt = 1;
    let bestDiff = Number.POSITIVE_INFINITY;
    let left = 0;
    for (let i = 0; i < words.length - 1; i += 1) {
      left += lengths[i];
      const right = total - left;
      const diff = Math.abs(left - right);
      if (diff < bestDiff) {
        bestDiff = diff;
        splitAt = i + 1;
      }
    }
    return [
      words.slice(0, splitAt).map((textWord, i) => ({ text: textWord, wi: i })),
      words.slice(splitAt).map((textWord, i) => ({ text: textWord, wi: splitAt + i })),
    ];
  }, [words.join('\u0001')]);

  const seed = useMemo(() => hashString(`${text}#${verseKey}`), [text, verseKey]);
  const totalChars = words.reduce((acc, w) => acc + Array.from(w).length, 0);
  const spots = useMemo(
    () => buildMascots(totalChars, rows.length, staggerMs),
    [totalChars, rows.length, staggerMs],
  );

  // Lompat bergantian + gelombang huruf seperti referensi.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    let lastHop = -1;

    const hopTimer = window.setInterval(() => {
      const list = stageRef.current?.querySelectorAll<SVGSVGElement>('.hk-mascot svg');
      if (!list || !list.length) return;
      let i = Math.floor(Math.random() * list.length);
      if (list.length > 1 && i === lastHop) i = (i + 1) % list.length;
      lastHop = i;
      const svg = list[i];
      svg.classList.remove('hop');
      void svg.getBoundingClientRect();
      svg.classList.add('hop');
      window.setTimeout(() => svg.classList.remove('hop'), 800);
    }, 2600);

    const waveTimer = window.setInterval(() => {
      const list = stageRef.current?.querySelectorAll<HTMLElement>('.hk-letter-idle');
      if (!list) return;
      list.forEach((el, i) => {
        el.animate(
          [
            { transform: 'translateY(0) scaleY(1)' },
            { transform: 'translateY(-9px) scaleY(1.05)' },
            { transform: 'translateY(0) scaleY(1)' },
          ],
          { duration: 650, delay: i * 70, easing: 'ease-in-out', composite: 'add' },
        );
      });
    }, 7000);

    return () => {
      window.clearInterval(hopTimer);
      window.clearInterval(waveTimer);
    };
  }, [verseKey]);

  const charIndexBase: number[] = [];
  let runningChars = 0;
  rows.forEach((row) => {
    charIndexBase.push(runningChars);
    runningChars += row.reduce((acc, w) => acc + Array.from(w.text).length, 0);
  });

  return (
    <div
      ref={stageRef}
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
        width: '100%',
        maxWidth: '100%',
        fontSize: `${giantSize}px`,
      }}
    >
      <div
        className="hk-lines"
        style={{
          width: 'fit-content',
          maxWidth: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
          position: 'relative',
        }}
      >
        {rows.map((row, rowIndex) => {
          const rowCharStart = charIndexBase[rowIndex];
          return (
            <div
              key={`row-${rowIndex}`}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: justify,
                columnGap: '0.15em',
                width: 'max-content',
                maxWidth: '100%',
                marginTop: rowIndex > 0 ? '-0.02em' : 0,
                position: 'relative',
                zIndex: 1,
              }}
            >
              {row.map((word, wordInRow) => {
                const chars = Array.from(word.text);
                const wordCharBase =
                  rowCharStart +
                  row.slice(0, wordInRow).reduce((acc, w) => acc + Array.from(w.text).length, 0);
                return (
                  <span
                    key={`w-${word.wi}-${word.text}`}
                    style={{ display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap' }}
                  >
                    {chars.map((ch, ci) => {
                      const globalIndex = wordCharBase + ci;
                      const rand = mulberry32(seed ^ ((globalIndex + 1) * 2654435761));
                      const tilt = (rand() * 2.4 - 1.2).toFixed(1);
                      const snapX = (rand() * 60 - 30).toFixed(0);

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

                      const animName =
                        animStyle === 'random'
                          ? ANIM_POOL[globalIndex % ANIM_POOL.length]
                          : animStyle;

                      const letterClass =
                        mode === 'hidden'
                          ? 'hk-letter hk-letter-hidden'
                          : mode === 'static'
                            ? 'hk-letter hk-letter-static'
                            : 'hk-letter';

                      return (
                        <span
                          key={`c-${word.wi}-${ci}-${ch}`}
                          className="hk-letter-outer"
                          style={{
                            visibility: mode === 'hidden' ? 'hidden' : undefined,
                          }}
                        >
                          <span
                            className="hk-letter-idle"
                            style={
                              {
                                '--idle-delay': `${(globalIndex * 0.15).toFixed(2)}s`,
                                '--idle-dur': `${(2.4 + (globalIndex % 4) * 0.3).toFixed(2)}s`,
                                '--idle-rot': `${globalIndex % 2 === 0 ? 0.9 : -0.9}deg`,
                              } as CssVars
                            }
                          >
                            <span
                              className={letterClass}
                              style={
                                {
                                  '--letter-anim': animName,
                                  '--delay': `${mode === 'enter' ? delaySec.toFixed(3) : 0}s`,
                                  '--letter-tilt': `${tilt}deg`,
                                  '--snap-x': `${snapX}px`,
                                } as CssVars
                              }
                            >
                              {ch}
                            </span>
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

        {mascots &&
          spots.map((spot, i) => (
            <div
              key={`mascot-${i}`}
              className="hk-mascot"
              style={
                {
                  ...spot.css,
                  '--m-delay': spot.delay,
                  '--m-rot': spot.rot,
                  '--m-enter-y': spot.enterY,
                  '--m-bob-y': spot.bobY,
                  '--m-bob-rot': spot.bobRot,
                  '--m-bob-dur': spot.dur,
                } as CssVars
              }
              dangerouslySetInnerHTML={{ __html: spot.svg }}
            />
          ))}
      </div>

      <div
        style={{
          width: '100%',
          marginTop: '0.0145em',
          paddingLeft: '0.03em',
          paddingRight: '0.03em',
          boxSizing: 'border-box',
        }}
        dangerouslySetInnerHTML={{ __html: GRASS_STRIP }}
      />

      {caption && (
        <div
          className="hk-caption"
          style={{
            marginTop: Math.max(4, Math.round(giantSize * 0.09)),
            fontFamily: "'EB Garamond', Georgia, serif",
            fontStyle: 'italic',
            fontSize: `${Math.max(6, Math.round(giantSize * 0.115))}px`,
            lineHeight: 1.3,
            letterSpacing: '0.02em',
            textAlign: align === 'left' ? 'left' : align === 'right' ? 'right' : 'center',
            color: '#52525b',
            width: '100%',
          }}
        >
          {caption}
        </div>
      )}
    </div>
  );
}

/* ---------- Tema ---------- */

export default function HumankindInkTheme({
  lyrics,
  activeIndex,
  plainLyrics,
  currentPos,
  artist,
  track,
  lyricsAlign,
  lyricsFontSize,
  inkStagger = 35,
  inkAnim = 'random',
  inkBackdrop = 'none',
  inkMascots = true,
  inkCaption = true,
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
  const staggerMs = clampNumber(Number(inkStagger) || 35, 15, 90);
  const animStyle = ANIM_POOL.includes(inkAnim as (typeof ANIM_POOL)[number]) ? inkAnim : 'random';
  const backdrop = BACKDROPS[inkBackdrop] || null;
  const caption = inkCaption ? (artist || track || '').trim() : '';
  const justify =
    lyricsAlign === 'left' ? 'flex-start' : lyricsAlign === 'right' ? 'flex-end' : 'center';

  const backdropPad = Boolean(backdrop);
  const padTop = Math.round(giantSize * (backdropPad ? 0.62 : 0.28));
  const padBottom = Math.round(giantSize * (backdropPad ? 0.66 : 0.34));
  const padX = Math.round(giantSize * 0.72);

  // Fit-to-bounds (sama seperti tema kinetic lain): ukur panel, lalu susutkan
  // proporsional bila layer OBS tidak cukup tinggi. Transform scale dipakai
  // supaya baris tetap wrap pada lebar desain dan maskot tidak ter-crop.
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

      const rect = outer.getBoundingClientRect();
      const cssW = outer.offsetWidth || rect.width;
      if (!cssW) return;
      const renderZoom = rect.width > 0 ? rect.width / cssW : 1;

      const naturalH = panel.offsetHeight;
      const naturalW = panel.scrollWidth;
      if (!naturalH || !naturalW) return;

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
    const bootTimers = [120, 400, 900, 1600, 2600, 3800].map((ms) =>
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
  }, [verseText, giantSize, inkAnim, backdrop, caption, inkMascots, justify, padTop, padBottom, padX]);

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
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Anton&family=EB+Garamond:ital@1&family=Inter:ital,wght@0,400;0,600;0,700;1,400&display=swap');`}</style>

      <div
        ref={fitPanelRef}
        style={{
          width: '100%',
          transform: scaled ? `scale(${fit.scale})` : undefined,
          transformOrigin: `top ${originX}`,
          borderRadius: backdrop ? 26 : 0,
          backgroundColor: backdrop?.color,
          backgroundImage: backdrop?.image,
          backgroundSize: backdrop?.size,
          overflow: backdrop ? 'hidden' : 'visible',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            padding: `${padTop}px ${padX}px ${padBottom}px`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: justify,
            justifyContent: 'center',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          <div dangerouslySetInnerHTML={{ __html: INK_DEFS }} />

          <Stage
            key={`${safeActive}-${verseText}`}
            text={verseText}
            timings={timings}
            currentPos={currentPos}
            giantSize={giantSize}
            staggerMs={staggerMs}
            animStyle={animStyle}
            mascots={inkMascots}
            caption={caption}
            align={lyricsAlign || 'center'}
            verseKey={Math.abs(safeActive) + 1}
          />
        </div>
      </div>
    </div>
  );
}
