'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { LyricsThemeProps } from './types';
import { buildWordTimings, type LyricWordTiming } from '../../_shared/utils/lyrics';
import './RetroCartoon.css';

// RetroCartoon - mengikuti HTML referensi "Retro Cartoon Kinetic Lyric Studio":
// - SATU bait lirik tampil di panggung (tanpa menumpuk baris lirik lain).
// - Kata dipecah maksimal 3 kata per baris, tiap baris rata tengah.
// - Ukuran huruf menyesuaikan jumlah baris (makin sedikit baris makin besar).
// - Kata/huruf muncul bergantian (pop bottom, pop center, drop slam, twist,
//   elastic, side whip) lalu bergoyang naik-turun dan seluruh teks berayun.
// - Outline tebal, sparkle 4 sudut, latar transparan untuk OBS.

export const themeMeta = { value: 'retro-cartoon', label: 'Retro Cartoon - Kinetic Typography' } as const;

type CssVars = CSSProperties & Record<`--${string}`, string | number>;

type KineticStyle = { name: string; origin: string };

const KINETIC_STYLES: KineticStyle[] = [
  { name: 'retroWordPopBottom', origin: 'center bottom' },
  { name: 'retroWordPopCenter', origin: 'center center' },
  { name: 'retroWordDropSlam', origin: 'center bottom' },
  { name: 'retroWordSpinTwist', origin: 'center center' },
  { name: 'retroWordElasticStretch', origin: 'center bottom' },
  { name: 'retroWordSideWhip', origin: 'center center' },
];

const WORDS_PER_ROW = 3;

const SPARKLES = [
  { top: '8%', left: '7%', size: 22, delay: '0s' },
  { top: '16%', right: '8%', size: 28, delay: '0.5s' },
  { bottom: '14%', left: '47%', size: 20, delay: '1.1s' },
  { top: '45%', left: '5%', size: 18, delay: '0.8s' },
  { bottom: '10%', right: '11%', size: 24, delay: '1.4s' },
] as const;

const BACKDROPS: Record<string, { background: string; scenery?: boolean; overlay?: boolean }> = {
  'retro-desert': {
    background: 'linear-gradient(175deg, #b8aea2 0%, #c5b59d 22%, #6e7844 45%, #464d2b 68%, #9e6b4b 85%, #845338 100%)',
    scenery: true,
    overlay: true,
  },
  sunset: {
    background: 'linear-gradient(160deg, #ff7e5f 0%, #feb47b 38%, #866575 72%, #2c2538 100%)',
    scenery: true,
    overlay: true,
  },
  'dark-studio': {
    background: 'radial-gradient(circle at 50% 45%, #2a2623 0%, #12100e 100%)',
  },
  'green-screen': {
    background: '#00b140',
  },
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

// Rasio ukuran huruf seperti HTML: baris makin sedikit -> huruf makin besar.
function rowFactor(count: number): number {
  if (count <= 1) return 1.65;
  if (count === 2) return 1.45;
  if (count === 3) return 1.25;
  return 1;
}

type VerseProps = {
  text: string;
  timings: LyricWordTiming[] | null;
  currentPos: number;
  fill: string;
  outline: string;
  fontFamily: string;
  fontWeight: number;
  align: 'left' | 'center' | 'right';
  speedMs: number;
  bob: number;
  uppercase: boolean;
  charSplit: boolean;
  baseSize: number;
};

// Kata yang telat tampil lebih dari ini (mis. widget baru dibuka di tengah
// baris) langsung muncul statis, tidak ikut animasi masuk beramai-ramai.
const LATE_ENTER_MS = 900;

function Verse({
  text,
  timings,
  currentPos,
  fill,
  outline,
  fontFamily,
  fontWeight,
  align,
  speedMs,
  bob,
  uppercase,
  charSplit,
  baseSize,
}: VerseProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(1);
  const [zoom, setZoom] = useState(1);

  // Posisi lagu saat bait ini pertama tampil. Kata yang sudah lewat jauh
  // (mis. widget dibuka di tengah baris) langsung tampil statis; kata yang
  // belum waktunya tetap disembunyikan sampai timestamp-nya tiba.
  const [mountPos] = useState(currentPos);

  const words = timings ? timings.map((t) => t.text) : text.trim().split(/\s+/).filter(Boolean);
  const times = timings ? timings.map((t) => t.timeMs) : null;
  const rows = chunkWords(words, WORDS_PER_ROW);
  const rowCount = Math.max(1, rows.length);
  const fontSize = Math.round(clampNumber(baseSize * 2.6 * rowFactor(rowCount), 20, 130));

  // Skala hanya untuk MENYUSUTKAN bait bila lebih lebar dari kotak widget.
  // Ukur lebar natural dengan zoom tema 1 (lewat style langsung) supaya
  // perbandingan tidak terpengaruh zoom AutoScale induk maupun sisa zoom
  // sebelumnya. Tidak ada pembesaran: ukuran teks tetap wajar di window besar.
  useLayoutEffect(() => {
    const fit = () => {
      const outer = outerRef.current;
      const inner = innerRef.current;
      if (!outer || !inner) return;
      const prevZoom = inner.style.zoom;
      inner.style.zoom = '1';
      const natural = inner.getBoundingClientRect().width;
      const avail = outer.getBoundingClientRect().width;
      inner.style.zoom = prevZoom;
      if (!avail || !natural) return;
      const next = Math.max(0.05, Math.min(1, (avail * 0.98) / natural));
      if (Math.abs(next - zoomRef.current) > 0.002) {
        zoomRef.current = next;
        setZoom(next);
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (outerRef.current) ro.observe(outerRef.current);
    window.addEventListener('resize', fit);
    // Font Google dimuat async - ukur ulang setelah font siap / AutoScale
    // menetapkan zoom-nya, supaya skala tidak nyangkut di ukuran awal.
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

  if (!words.length) {
    return null;
  }

  const seed = hashString(`${text}:${words.length}`);
  const charModes = words.map((_, i) => charSplit && pick(seed, i + 101, 100) < 55);

  // Pastikan selalu ada campuran mode per kata & per huruf seperti HTML.
  if (charSplit && words.length > 1) {
    if (!charModes.includes(true)) charModes[words.length - 1] = true;
    if (!charModes.includes(false)) charModes[0] = false;
  }

  // Prefix sum langkah animasi per kata (per huruf kalau mode char).
  const wordSteps = words.map((_, i) =>
    words.slice(0, i).reduce((acc, w, j) => acc + (charModes[j] ? Array.from(w).length : 1), 0),
  );

  const justify = align === 'right' ? 'flex-end' : align === 'left' ? 'flex-start' : 'center';
  const lineVars: CssVars = {
    '--rb-fill': fill,
    '--rb-outline': outline,
    '--rb-duration': '0.62s',
  };

  // Mode tampil tiap token (kata atau huruf):
  // - delay  : tanpa word-sync -> animasi berurutan seperti sebelumnya.
  // - hidden : timestamp belum tiba -> sembunyikan tapi tetap makan ruang.
  // - enter  : baru jatuh tempo -> animasi masuk.
  // - static : sudah lewat saat bait tampil -> langsung terlihat.
  const unitMode = (startMs: number | null): 'delay' | 'hidden' | 'enter' | 'static' => {
    if (startMs == null) return 'delay';
    if (currentPos < startMs) return 'hidden';
    return mountPos < startMs + LATE_ENTER_MS ? 'enter' : 'static';
  };

  const bobVars = (step: number, loop = false): CssVars => ({
    '--rb-bob-dist': `${(bob * 12).toFixed(1)}px`,
    '--rb-bob-delay': `${((loop ? step % 5 : step) * 0.16).toFixed(2)}s`,
    '--rb-bob-speed': '1.8s',
  });

  const renderWord = (word: string, wi: number) => {
    const kinetic = KINETIC_STYLES[pick(seed, wi + 17, KINETIC_STYLES.length)];
    const perChar = charModes[wi];
    const wordStep = wordSteps[wi];
    const timedMs = times?.[wi] ?? null;
    const enterVars = (delayMs: number): CssVars => ({
      '--rb-delay': `${(delayMs / 1000).toFixed(3)}s`,
      '--rb-enter': kinetic.name,
      '--rb-origin': kinetic.origin,
    });

    if (perChar) {
      const chars = Array.from(word);
      return (
        <span key={`w-${wi}-${word}`} style={{ display: 'inline-flex', whiteSpace: 'nowrap' }}>
          {chars.map((ch, ci) => {
            const step = wordStep + ci;
            // Huruf menyusul kata dengan jeda kecil supaya tetap terasa "ngetik".
            const startMs = timedMs == null ? null : timedMs + ci * 40;
            const mode = unitMode(startMs);
            const visible = mode !== 'hidden';
            return (
              <span
                key={`c-${wi}-${ci}-${ch}`}
                className={visible ? 'retro-cartoon-word-bob' : undefined}
                style={visible ? bobVars(step, timedMs != null) : { visibility: 'hidden', display: 'inline-block' }}
              >
                <span
                  className={
                    mode === 'delay' || mode === 'enter'
                      ? 'retro-cartoon-word'
                      : mode === 'static'
                        ? 'retro-cartoon-word-static'
                        : undefined
                  }
                  style={mode === 'enter' ? enterVars(0) : mode === 'delay' ? enterVars(step * speedMs) : undefined}
                >
                  {ch}
                </span>
              </span>
            );
          })}
        </span>
      );
    }

    const mode = unitMode(timedMs);
    const visible = mode !== 'hidden';
    return (
      <span
        key={`w-${wi}-${word}`}
        className={visible ? 'retro-cartoon-word-bob' : undefined}
        style={visible ? bobVars(wordStep, timedMs != null) : { visibility: 'hidden', display: 'inline-block' }}
      >
        <span
          className={
            mode === 'delay' || mode === 'enter'
              ? 'retro-cartoon-word'
              : mode === 'static'
                ? 'retro-cartoon-word-static'
                : undefined
          }
          style={mode === 'enter' ? enterVars(0) : mode === 'delay' ? enterVars(wordStep * speedMs) : undefined}
        >
          {word}
        </span>
      </span>
    );
  };

  return (
    <div
      ref={outerRef}
      style={{
        position: 'relative',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: justify,
        overflow: 'visible',
      }}
    >
      <div
        ref={innerRef}
        style={{
          ...lineVars,
          display: 'flex',
          flexDirection: 'column',
          alignItems: justify,
          width: 'max-content',
          maxWidth: 'none',
          fontSize: `${fontSize}px`,
          fontFamily,
          fontWeight,
          lineHeight: 1.02,
          letterSpacing: '0.01em',
          textTransform: uppercase ? 'uppercase' : 'none',
          zoom,
          transformOrigin: align === 'left' ? 'left center' : align === 'right' ? 'right center' : 'center center',
        }}
      >
        {rows.map((row, ri) => (
          <div
            key={`row-${ri}`}
            style={{
              display: 'flex',
              flexWrap: 'nowrap',
              alignItems: 'center',
              justifyContent: justify,
              gap: '0.36em',
              width: 'max-content',
            }}
          >
            {row.map((word, wIdx) => renderWord(word, ri * WORDS_PER_ROW + wIdx))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Scenery() {
  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', top: '-10%', left: '-12%', width: '58%', height: '50%', borderRadius: '9999px', background: 'rgba(216, 196, 168, 0.45)', filter: 'blur(28px)' }} />
      <div style={{ position: 'absolute', top: '12%', right: '-12%', width: '68%', height: '58%', borderRadius: '9999px', background: 'rgba(74, 87, 42, 0.68)', filter: 'blur(26px)' }} />
      <div style={{ position: 'absolute', top: '24%', left: '18%', width: '54%', height: '46%', borderRadius: '9999px', background: 'rgba(92, 105, 53, 0.55)', filter: 'blur(26px)' }} />
      <div style={{ position: 'absolute', bottom: '-16%', left: '-10%', width: '120%', height: '38%', background: 'rgba(150, 97, 66, 0.82)', filter: 'blur(18px)', transform: 'rotate(-3deg)' }} />
    </div>
  );
}

function RetroOverlay() {
  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        background:
          'radial-gradient(circle at center, transparent 38%, rgba(25, 18, 12, 0.5) 100%), repeating-linear-gradient(90deg, rgba(255,255,255,0.035) 0px, rgba(255,255,255,0.035) 2px, transparent 2px, transparent 14px)',
      }}
    />
  );
}

export default function RetroCartoonTheme({
  lyrics,
  activeIndex,
  plainLyrics,
  currentPos,
  lyricsAlign,
  lyricsFontSize,
  textColor,
  lyricsTextColor,
  retroFont = 'Lilita One',
  retroSpeed = 180,
  retroBob = 100,
  retroSway = 100,
  retroSparkles = true,
  retroBackdrop = 'none',
  retroTextColor = '#FBFAF5',
  retroOutlineColor = '#2B231D',
  retroUppercase = true,
  retroCharSplit = true,
}: LyricsThemeProps) {
  const align: 'left' | 'center' | 'right' =
    lyricsAlign === 'center' ? 'center' : lyricsAlign === 'right' ? 'right' : 'left';
  const fill =
    lyricsTextColor && lyricsTextColor !== 'transparent'
      ? lyricsTextColor
      : retroTextColor || (textColor && textColor !== 'transparent' ? textColor : '#FBFAF5');
  const outline = retroOutlineColor || '#2B231D';
  const fontFamily = `'${retroFont || 'Lilita One'}', 'Fredoka', system-ui, sans-serif`;
  const fontWeight = retroFont === 'Fredoka' ? 700 : 400;

  const baseSize = clampNumber(Number(lyricsFontSize) || 20, 10, 64);
  const speedMs = clampNumber(Number(retroSpeed) || 180, 80, 450);
  const bob = clampNumber((Number(retroBob) || 0) / 100, 0, 2);
  const sway = clampNumber((Number(retroSway) || 0) / 100, 0, 2);
  const backdrop = BACKDROPS[retroBackdrop] || null;

  const safeActive = lyrics.length
    ? clampNumber(activeIndex < 0 ? 0 : activeIndex, 0, lyrics.length - 1)
    : -1;

  // Sebelum baris pertama jatuh tempo (intro / instrumental) tampilkan kosong
  // total - jangan memunculkan bait pertama lebih awal.
  const started = lyrics.length ? activeIndex >= 0 : Boolean(plainLyrics);
  if (!started) return null;

  const activeLine = safeActive >= 0 ? lyrics[safeActive] : undefined;
  const nextLineMs = safeActive >= 0 ? lyrics[safeActive + 1]?.timeMs : undefined;
  // Timestamp per kata: word-sync asli, atau sebaran merata sepanjang baris.
  const timings = buildWordTimings(activeLine, nextLineMs);

  // Satu bait saja seperti HTML: baris lirik yang sedang aktif.
  let verseText = '';
  if (timings && timings.length) {
    verseText = timings.map((t) => t.text).join(' ');
  } else if (safeActive >= 0) {
    verseText = (lyrics[safeActive]?.text || '').trim();
  } else if (plainLyrics) {
    verseText = plainLyrics
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean) || '';
  }
  // Instrumental / tanpa lirik: tidak ada teks sama sekali (bukan placeholder).

  const stageVars: CssVars = {
    '--rb-rotate': `${(sway * 3.5).toFixed(2)}deg`,
    '--rb-sway-speed': '3.2s',
  };

  const sparkles: ReactNode = retroSparkles && verseText ? (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        borderRadius: 'inherit',
      }}
    >
      {SPARKLES.map((spot, i) => (
        <span
          key={i}
          className="retro-cartoon-sparkle"
          style={{
            top: 'top' in spot ? spot.top : undefined,
            bottom: 'bottom' in spot ? spot.bottom : undefined,
            left: 'left' in spot ? spot.left : undefined,
            right: 'right' in spot ? spot.right : undefined,
            '--rb-twinkle-delay': spot.delay,
          } as CssVars}
        >
          <svg width={spot.size} height={spot.size} viewBox="0 0 24 24" fill="#fbfaf5" aria-hidden>
            <path d="M12 0C12 7.5 16.5 12 24 12C16.5 12 12 16.5 12 24C12 16.5 7.5 12 0 12C7.5 12 12 7.5 12 0Z" />
          </svg>
        </span>
      ))}
    </div>
  ) : null;

  return (
    <div className="relative w-full" style={{ fontFamily }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Lilita+One&family=Titan+One&display=swap');`}</style>

      <div
        className="relative w-full"
        style={{
          borderRadius: backdrop ? 28 : 0,
          background: backdrop?.background,
          overflow: backdrop ? 'hidden' : 'visible',
        }}
      >
        {backdrop?.scenery && <Scenery />}
        {backdrop?.overlay && <RetroOverlay />}

        <div
          style={{
            position: 'relative',
            zIndex: 1,
            padding: backdrop ? '42px 34px' : '12px 16px',
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            className="retro-cartoon-stage"
            style={{ ...stageVars, position: 'relative', width: '100%', display: 'flex', justifyContent: 'center' }}
          >
            <Verse
              key={`${safeActive}-${verseText}`}
              text={verseText}
              timings={timings}
              currentPos={currentPos}
              fill={fill}
              outline={outline}
              fontFamily={fontFamily}
              fontWeight={fontWeight}
              align={align}
              speedMs={speedMs}
              bob={bob}
              uppercase={retroUppercase}
              charSplit={retroCharSplit}
              baseSize={baseSize}
            />
          </div>
        </div>

        {sparkles}
      </div>
    </div>
  );
}
