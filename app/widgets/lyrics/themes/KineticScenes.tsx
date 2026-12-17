'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { LyricsThemeProps } from './types';
import { buildWordTimings, type LyricWordTiming } from '../../_shared/utils/lyrics';
import './KineticScenes.css';

// 2D Motion Graphics - kelima scene kinetic typography dari referensi
// digabung jadi satu tema. Tiap baris lirik ditampilkan sebagai satu scene
// bergaya motion graphics (blok diputar, teks besar, tangga miring), lalu
// berganti scene saat baris lirik berikutnya aktif.

export const themeMeta = { value: 'kinetic-scenes', label: '2D Motion Graphics - Kinetic Scenes' } as const;

type CssVars = CSSProperties & Record<`--${string}`, string | number>;

type Palette = { primary: string; secondary: string };

// Warna teks/aksen per scene. Latar selalu transparan (aman untuk OBS),
// jadi palet di sini hanya mengatur warna huruf, bukan background.
const PALETTES: Record<string, Palette> = {
  coral: { primary: '#ffffff', secondary: '#ffd000' },
  mustard: { primary: '#ffffff', secondary: '#ffd000' },
  mint: { primary: '#ffffff', secondary: '#ff5a5a' },
  green: { primary: '#ffffff', secondary: '#ffd000' },
};

// Palet bawaan tiap scene persis seperti referensi (coral, mustard, mint, coral, mustard).
const SCENE_PALETTES = ['coral', 'mustard', 'mint', 'coral', 'mustard'];

const FONT_STACK: Record<string, string> = {
  'Bowlby One SC': "'Bowlby One SC', 'Archivo Black', system-ui, sans-serif",
  'Archivo Black': "'Archivo Black', 'Arial Black', system-ui, sans-serif",
  'Luckiest Guy': "'Luckiest Guy', 'Bowlby One SC', system-ui, cursive",
  'Rubik Bubbles': "'Rubik Bubbles', 'Bowlby One SC', system-ui, cursive",
};

type AnimName = 'pop' | 'push' | 'drop' | 'slide';
const ANIMS: AnimName[] = ['pop', 'push', 'drop', 'slide'];
const ORIGINS = ['center bottom', 'center center', 'left bottom', 'right bottom'] as const;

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

type WordGroup = { text: string; times: (number | null)[] };

function splitGroups(words: string[], times: (number | null)[] | null, counts: number[]): WordGroup[] {
  const out: WordGroup[] = [];
  let cursor = 0;
  const take = (count: number) => {
    const n = Math.max(0, Math.min(count, words.length - cursor));
    out.push({
      text: words.slice(cursor, cursor + n).join(' '),
      times: times ? times.slice(cursor, cursor + n) : [],
    });
    cursor += n;
  };
  for (const count of counts) take(count);
  take(words.length);
  return out;
}

type PhraseProps = {
  text: string;
  sizeEm: number;
  color: string;
  weight: number;
  speed: number;
  uppercase: boolean;
  delayBase: number;
  glow?: string;
  anim?: AnimName;
  align?: 'left' | 'center' | 'right';
  wordTimes?: (number | null)[];
  currentPosMs: number;
  mountPosMs: number;
};

function Phrase({
  text,
  sizeEm,
  color,
  weight,
  speed,
  uppercase,
  delayBase,
  glow,
  anim,
  align = 'center',
  wordTimes,
  currentPosMs,
  mountPosMs,
}: PhraseProps) {
  if (!text) return null;
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;

  const seed = hashString(text);
  const justify = align === 'right' ? 'flex-end' : align === 'left' ? 'flex-start' : 'center';

  return (
    <span
      style={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        justifyContent: justify,
        alignItems: 'baseline',
        gap: '0.1em 0.18em',
        fontSize: `${sizeEm}em`,
        color,
        fontWeight: weight,
        lineHeight: 0.98,
        letterSpacing: '0.01em',
        maxWidth: '100%',
        minWidth: 0,
      }}
    >
      {words.map((word, i) => {
        const wordSeed = (seed ^ Math.imul(i + 1, 2654435761)) >>> 0;
        const animName = anim || ANIMS[pick(wordSeed, i + 3, ANIMS.length)];
        const label = uppercase ? word.toUpperCase() : word;
        const timedMs = wordTimes?.[i] ?? null;

        // Tanpa word-sync: animasi berurutan seperti sebelumnya.
        if (timedMs == null) {
          const origin = ORIGINS[pick(wordSeed, i + 11, ORIGINS.length)];
          const startTilt = (pick(wordSeed, i + 21, 140) - 70) / 10;
          const peakTilt = -(startTilt * 0.45);
          const endTilt = (pick(wordSeed, i + 31, 34) - 17) / 10;
          const delay = delayBase + (i * 0.075) / speed;

          const vars: CssVars = {
            '--tilt-start': `${startTilt.toFixed(1)}deg`,
            '--tilt-peak': `${peakTilt.toFixed(1)}deg`,
            '--tilt-end': `${endTilt.toFixed(1)}deg`,
            animationDelay: `${delay.toFixed(3)}s`,
            transformOrigin: origin,
            textShadow: glow,
          };

          return (
            <span key={`${i}-${word}`} className={`motion-${animName}`} style={vars}>
              {label}
            </span>
          );
        }

        // Belum waktunya: sembunyikan tapi tetap makan ruang (layout tidak goyang).
        if (currentPosMs < timedMs) {
          return (
            <span key={`${i}-${word}`} style={{ visibility: 'hidden' }}>
              {label}
            </span>
          );
        }

        // Sudah lewat jauh saat scene tampil (late join): langsung statis.
        if (mountPosMs >= timedMs + 900) {
          return <span key={`${i}-${word}`}>{label}</span>;
        }

        // Jatuh tempo: mulai animasi sekarang.
        const origin = ORIGINS[pick(wordSeed, i + 11, ORIGINS.length)];
        const startTilt = (pick(wordSeed, i + 21, 140) - 70) / 10;
        const peakTilt = -(startTilt * 0.45);
        const endTilt = (pick(wordSeed, i + 31, 34) - 17) / 10;
        const vars: CssVars = {
          '--tilt-start': `${startTilt.toFixed(1)}deg`,
          '--tilt-peak': `${peakTilt.toFixed(1)}deg`,
          '--tilt-end': `${endTilt.toFixed(1)}deg`,
          animationDelay: '0s',
          transformOrigin: origin,
          textShadow: glow,
        };

        return (
          <span key={`${i}-${word}`} className={`motion-${animName}`} style={vars}>
            {label}
          </span>
        );
      })}
    </span>
  );
}

type FitBoxProps = {
  children: ReactNode;
  fitKey: string;
  heightEm?: number;
  widthEm?: number;
};

// Skala blok vertikal (yang diputar -90deg seperti referensi) supaya selalu
// muat di kotaknya, berapa pun panjang liriknya.
function VerticalBlock({ children, fitKey, heightEm = 3, widthEm = 1.9 }: FitBoxProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const fit = () => {
      const outer = outerRef.current;
      const inner = innerRef.current;
      if (!outer || !inner) return;
      const ow = outer.offsetWidth;
      const oh = outer.offsetHeight;
      const iw = inner.offsetWidth;
      const ih = inner.offsetHeight;
      if (!ow || !oh || !iw || !ih) return;
      setScale(Math.min(1, (ow * 0.98) / iw, (oh * 0.98) / ih));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (outerRef.current) ro.observe(outerRef.current);
    if (innerRef.current) ro.observe(innerRef.current);
    return () => ro.disconnect();
  }, [fitKey, heightEm, widthEm]);

  return (
    <div
      ref={outerRef}
      style={{
        width: `${widthEm}em`,
        height: `${heightEm}em`,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div ref={innerRef} style={{ transform: `scale(${scale})`, transformOrigin: 'center center' }}>
        <div
          style={{
            writingMode: 'vertical-rl',
            transform: 'rotate(180deg)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: '0.08em',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function useSceneFit(fitKey: string, heightEm: number) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(1);
  const [zoom, setZoom] = useState(1);

  useLayoutEffect(() => {
    const fit = () => {
      const inner = innerRef.current;
      if (!inner || typeof window === 'undefined') return;
      const cur = zoomRef.current > 0 ? zoomRef.current : 1;
      // Ukur gabungan bounding box semua kata. getBoundingClientRect sudah
      // termasuk rotate/scale di dalamnya, jadi teks tangga miring / blok
      // vertikal yang melebar tetap terdeteksi (scrollWidth tidak melihat
      // overflow hasil transform).
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      inner.querySelectorAll('span').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) return;
        if (r.left < minX) minX = r.left;
        if (r.right > maxX) maxX = r.right;
        if (r.top < minY) minY = r.top;
        if (r.bottom > maxY) maxY = r.bottom;
      });
      if (!Number.isFinite(minX) || !Number.isFinite(maxX)) return;
      // #lyrics-root adds 24px padding on every edge; leave extra room for
      // animation overshoot and subpixel rounding inside the OBS browser.
      const availW = Math.max(40, window.innerWidth - 58);
      const availH = Math.max(40, window.innerHeight - 58);
      const contentW = Math.max(1, maxX - minX);
      const contentH = Math.max(1, maxY - minY);
      const ratio = Math.min(availW / contentW, availH / contentH);
      // Bebas memperbesar sampai 1x (ukuran dasar vw/vh) dan hanya menyusut
      // kalau kontennya memang lebih lebar/tinggi dari layar OBS.
      const next = Math.max(0.05, Math.min(1, cur * ratio));
      if (Math.abs(next - zoomRef.current) > 0.004) {
        zoomRef.current = next;
        setZoom(next);
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (outerRef.current) ro.observe(outerRef.current);
    if (innerRef.current) ro.observe(innerRef.current);
    window.addEventListener('resize', fit);
    // Measure again after staggered word animations and async fonts settle;
    // their initial transforms can make the first bounding box too small.
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(fit).catch(() => {});
    }
    const fitTimers = [120, 480, 900, 1600, 2600].map((delay) => window.setTimeout(fit, delay));
    document.fonts?.addEventListener?.('loadingdone', fit);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fit);
      fitTimers.forEach((timer) => window.clearTimeout(timer));
      document.fonts?.removeEventListener?.('loadingdone', fit);
    };
  }, [fitKey, heightEm]);

  return { outerRef, innerRef, zoom };
}

type SceneProps = {
  scene: number;
  text: string;
  palette: Palette;
  speed: number;
  uppercase: boolean;
  weight: number;
  glow?: string;
  timings: LyricWordTiming[] | null;
  currentPosMs: number;
};

type PhraseOptions = {
  sizeEm: number;
  color: string;
  delayBase: number;
  anim?: AnimName;
  align?: 'left' | 'center' | 'right';
};

function Scene({
  scene,
  text,
  palette,
  speed,
  uppercase,
  weight,
  glow,
  timings,
  currentPosMs,
}: SceneProps) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const { outerRef, innerRef, zoom } = useSceneFit(`${scene}:${text}:${palette.primary}:${palette.secondary}`, 3.4);
  // Posisi saat scene ini tampil - kata yang sudah lewat tampil statis.
  const [mountPosMs] = useState(currentPosMs);
  if (!words.length) return null;

  const times = timings && timings.length === words.length ? timings.map((t) => t.timeMs) : null;

  const primary = palette.primary;
  const secondary = palette.secondary;
  const n = words.length;

  const renderPhrase = (group: WordGroup, opts: PhraseOptions, key?: string) => (
    <Phrase
      key={key}
      text={group.text}
      wordTimes={group.times}
      currentPosMs={currentPosMs}
      mountPosMs={mountPosMs}
      sizeEm={opts.sizeEm}
      color={opts.color}
      weight={weight}
      speed={speed}
      uppercase={uppercase}
      delayBase={opts.delayBase}
      glow={glow}
      anim={opts.anim}
      align={opts.align}
    />
  );

  let layout: ReactNode;

  // Scene 1 - frasa pertama (dua baris) diputar vertikal, jawaban besar di kanan.
  if (scene === 0) {
    const aCount = clampNumber(Math.round(n * 0.3), 1, 2);
    const bCount = clampNumber(Math.round(n * 0.2), 1, 2);
    const cCount = clampNumber(Math.round(n * 0.25), 1, 2);
    const [a, b, c, d] = splitGroups(words, times, [aCount, bCount, cCount]);
    layout = (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5em', flexWrap: 'wrap', maxWidth: '100%' }}>
        <VerticalBlock fitKey={`${text}:0`} heightEm={3} widthEm={1.9}>
          {renderPhrase(a, { sizeEm: 0.9, color: primary, delayBase: 0, anim: 'pop' })}
          {renderPhrase(b, { sizeEm: 0.8, color: secondary, delayBase: 0.34, anim: 'pop' })}
        </VerticalBlock>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.02em', minWidth: 0, maxWidth: '100%', flex: '1 1 auto' }}>
          {renderPhrase(c, { sizeEm: 1, color: secondary, delayBase: 0.78, anim: 'pop', align: 'left' })}
          {renderPhrase(d, { sizeEm: 0.9, color: primary, delayBase: 1, anim: 'drop', align: 'left' })}
        </div>
      </div>
    );
  } else if (scene === 1 || scene === 4) {
    // Scene 2 & 5 - dua baris kiri diputar vertikal, dua baris kanan besar.
    const mirror = scene === 4;
    const aCount = clampNumber(Math.round(n * 0.28), 1, 2);
    const bCount = clampNumber(Math.round(n * 0.22), 1, 2);
    const cCount = clampNumber(Math.round(n * 0.3), 1, 3);
    const [a, b, c, d] = splitGroups(words, times, [aCount, bCount, cCount]);
    const vertical = (
      <VerticalBlock fitKey={`${text}:${scene}`} heightEm={3} widthEm={1.9}>
        {renderPhrase(a, { sizeEm: 0.9, color: primary, delayBase: 0, anim: 'pop' })}
        {renderPhrase(b, { sizeEm: 0.82, color: secondary, delayBase: 0.3, anim: mirror ? 'push' : 'pop' })}
      </VerticalBlock>
    );
    const right = (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: mirror ? 'flex-end' : 'flex-start', gap: '0.02em', minWidth: 0, maxWidth: '100%', flex: '1 1 auto' }}>
        {renderPhrase(c, {
          sizeEm: 1,
          color: mirror ? secondary : primary,
          delayBase: 0.7,
          anim: 'slide',
          align: mirror ? 'right' : 'left',
        })}
        {renderPhrase(d, {
          sizeEm: 0.9,
          color: mirror ? primary : secondary,
          delayBase: 0.9,
          anim: 'pop',
          align: mirror ? 'right' : 'left',
        })}
      </div>
    );
    layout = (
      <div
        style={{
          display: 'flex',
          flexDirection: mirror ? 'row-reverse' : 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.5em',
          flexWrap: 'wrap',
          maxWidth: '100%',
        }}
      >
        {vertical}
        {right}
      </div>
    );
  } else if (scene === 2) {
    // Scene 3 - kalimat atas kecil, jawaban besar di bawah.
    const aCount = Math.max(1, Math.round(n * 0.55));
    const [a, b] = splitGroups(words, times, [aCount]);
    layout = (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.04em', maxWidth: '100%', minWidth: 0, width: '100%' }}>
        {renderPhrase(a, { sizeEm: 0.6, color: primary, delayBase: 0, anim: 'pop' })}
        {renderPhrase(b, { sizeEm: 1.15, color: secondary, delayBase: 0.32, anim: 'pop' })}
      </div>
    );
  } else {
    // Scene 4 - tangga vertikal miring -13deg dengan ukuran huruf bergantian.
    const step = n <= 6 ? 1 : 2;
    const chunkGroups: WordGroup[] = [];
    for (let i = 0; i < words.length; i += step) {
      chunkGroups.push({
        text: words.slice(i, i + step).join(' '),
        times: times ? times.slice(i, i + step) : [],
      });
    }
    const ladder = chunkGroups.slice(0, 6);
    const sizes = [0.8, 0.66, 0.46, 0.52, 0.76, 0.48];
    layout = (
      <div
        style={{
          transform: 'rotate(-13deg)',
          display: 'flex',
          flexDirection: 'column-reverse',
          alignItems: 'center',
          gap: '0.005em',
          lineHeight: 0.86,
        }}
      >
        {ladder.map((chunk, i) =>
          renderPhrase(
            chunk,
            {
              sizeEm: sizes[i % sizes.length],
              color: primary,
              delayBase: (i * 0.18) / speed,
              anim: i % 2 === 0 ? 'push' : 'drop',
            },
            `${i}-${chunk.text}`,
          ),
        )}
      </div>
    );
  }

  return (
    <div
      ref={outerRef}
      style={{
        width: '100%',
        minHeight: '1em',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
      }}
    >
      <div ref={innerRef} style={{ zoom, transformOrigin: 'center center', display: 'flex', width: '100%', maxWidth: '100%', justifyContent: 'center' }}>
        {layout}
      </div>
    </div>
  );
}

function Brush({ color }: { color: string }) {
  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        top: '2%',
        right: '2%',
        width: 'min(24%, 190px)',
        transform: 'rotate(18deg)',
        pointerEvents: 'none',
        opacity: 0.85,
      }}
    >
      <svg viewBox="0 0 280 240" fill="none" style={{ width: '100%', height: 'auto', overflow: 'visible' }}>
        <path
          className="motion-brush-path"
          d="M 175 28 C 250 48, 260 165, 170 198 C 88 225, 18 165, 45 88 C 65 38, 128 18, 165 46"
          stroke={color}
          strokeWidth="13"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          className="motion-brush-path"
          style={{ animationDelay: '0.06s' }}
          d="M 192 178 L 222 194"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
        />
        <circle className="motion-brush-path" style={{ animationDelay: '0.1s' }} cx="236" cy="202" r="4" fill={color} />
      </svg>
    </div>
  );
}

export default function KineticScenesTheme({
  lyrics,
  activeIndex,
  plainLyrics,
  currentPos,
  lyricsFontSize,
  kineticFont = 'Bowlby One SC',
  kineticSpeed = 100,
  kineticPalette = 'auto',
  kineticScene = 'auto',
  kineticBrush = true,
  kineticUppercase = true,
  kineticTextColor = '#ffffff',
  kineticAccentColor = '#ffd000',
}: LyricsThemeProps) {
  const themeRef = useRef<HTMLDivElement>(null);
  const [viewportBase, setViewportBase] = useState<number | null>(null);

  const fixedScene = kineticScene !== 'auto' ? clampNumber(parseInt(kineticScene, 10) || 0, 0, 4) : null;
  const safeActive = lyrics.length ? clampNumber(activeIndex < 0 ? 0 : activeIndex, 0, lyrics.length - 1) : -1;
  // Sebelum baris pertama jatuh tempo (intro / instrumental) tampilkan kosong
  // total - jangan memunculkan scene pertama lebih awal.
  const started = lyrics.length ? activeIndex >= 0 : Boolean(plainLyrics);

  // Ukuran dasar responsif vw/vh: ~10,5% tinggi window (1 layar OBS), bukan
  // ukuran fix px. AutoScale display me-zoom seluruh widget, jadi ukuran
  // desain dihitung dari rasio zoom itu supaya hasil akhir di OBS konsisten
  // (tidak kecil di layer besar, tidak raksasa di layer kecil).
  // Root baru di-render setelah lirik mulai, jadi `started` ikut jadi
  // dependency supaya ukuran dihitung ulang begitu ref tersedia.
  useLayoutEffect(() => {
    const el = themeRef.current;
    if (!el) return;
    const compute = () => {
      const designW = el.offsetWidth || 0;
      const scaledW = el.getBoundingClientRect().width || 0;
      const zoom = designW > 0 && scaledW > 0 ? scaledW / designW : 1;
      const vh = window.innerHeight || 1080;
      const factor = clampNumber((Number(lyricsFontSize) || 20) / 20, 0.5, 3);
      const design = (vh * 0.105 * factor) / Math.max(0.2, zoom);
      setViewportBase(clampNumber(design, 12, 220));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    window.addEventListener('resize', compute);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', compute);
    };
  }, [lyricsFontSize, started]);

  if (!started) return null;
  const scene = fixedScene ?? (safeActive >= 0 ? safeActive % 5 : 0);

  const activeLine = safeActive >= 0 ? lyrics[safeActive] : undefined;
  const nextLineMs = safeActive >= 0 ? lyrics[safeActive + 1]?.timeMs : undefined;
  // Timestamp per kata: word-sync asli, atau sebaran merata sepanjang baris.
  const timings = buildWordTimings(activeLine, nextLineMs);

  const paletteKey = kineticPalette === 'auto' ? SCENE_PALETTES[scene] : kineticPalette;
  const palette = PALETTES[paletteKey] || null;
  const colors: Palette = palette || {
    primary: kineticTextColor || '#ffffff',
    secondary: kineticAccentColor || '#ffd000',
  };

  const speed = clampNumber((Number(kineticSpeed) || 100) / 100, 0.6, 1.6);
  // Kecepatan masuk kata ikut slider "Kecepatan animasi": default dibuat
  // cukup singkat (0,26 dtk) supaya lirik tidak terasa telat di lagu cepat.
  const motionVars = {
    '--motion-dur-pop': `${(0.26 / speed).toFixed(2)}s`,
    '--motion-dur-slide': `${(0.28 / speed).toFixed(2)}s`,
    '--motion-dur-push': `${(0.24 / speed).toFixed(2)}s`,
    '--motion-dur-drop': `${(0.26 / speed).toFixed(2)}s`,
  } as CSSProperties;
  const fontFamily = FONT_STACK[kineticFont] || FONT_STACK['Bowlby One SC'];
  const weight = kineticFont === 'Archivo Black' ? 900 : 400;
  // Ukuran dasar dari vw/vh (lihat viewportBase di atas). Sebelum terukur,
  // pakai nilai setting supaya SSR/render awal tidak kosong. Scene hanya
  // menyusut kalau baris terlalu panjang, jadi ukuran tetap konsisten.
  const baseSize = viewportBase ?? clampNumber(Number(lyricsFontSize) || 20, 16, 64);
  // Tanpa drop shadow hitam - teks tetap bersih di atas background apa pun.
  const glow = undefined;

  let activeText = '';
  if (timings && timings.length) {
    activeText = timings.map((t) => t.text).join(' ');
  } else if (lyrics.length) {
    activeText = (lyrics[safeActive]?.text || '').trim();
  } else if (plainLyrics) {
    activeText = plainLyrics.split('\n').map((line) => line.trim()).find(Boolean) || '';
  }
  // Instrumental / tanpa lirik: tidak ada teks sama sekali (bukan placeholder).
  const sceneText = activeText;

  return (
    <div
      ref={themeRef}
      style={{
        width: '100%',
        fontFamily,
        position: 'relative',
        overflow: 'visible',
        background: 'transparent',
      }}
    >
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Archivo+Black&family=Bowlby+One+SC&family=Luckiest+Guy&family=Rubik+Bubbles&display=swap');`}</style>

      <div
        style={{
          position: 'relative',
          width: '100%',
        }}
      >
        {kineticBrush && sceneText ? <Brush key={`brush-${safeActive}-${scene}`} color={colors.secondary} /> : null}

        <div
          className="motion-stage-alive"
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            fontSize: `${baseSize}px`,
            color: colors.primary,
            ...motionVars,
          }}
        >
          <div key={`${safeActive}-${scene}-${sceneText}`} style={{ width: '100%' }}>
            <Scene
              scene={scene}
              text={sceneText}
              palette={colors}
              speed={speed}
              uppercase={kineticUppercase}
              weight={weight}
              glow={glow}
              timings={timings}
              currentPosMs={currentPos}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
