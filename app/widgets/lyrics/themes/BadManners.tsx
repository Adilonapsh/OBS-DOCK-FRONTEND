'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { LyricLine, LyricsThemeProps } from './types';
import './BadManners.css';

// Bad Manners - Street Graffiti kinetic lyric. Mengikuti referensi "Bad
// Manners Kinetic Lyric Player" (versi update): panggung miring -3deg, teks
// Anton uppercase dengan efek melting, tetesan tinta di bawah tiap kata,
// kata muncul satu per satu sesuai timing lirik (slide+tilt / swipe miring),
// kata aktif jadi blok hitam + teks lime stabilo, ornamen graffiti SVG grunge
// yang dipilih acak tiap bait baru (tidak berganti di tengah bait), sapuan
// kuas, dan pratinjau baris berikutnya.

export const themeMeta = { value: 'bad-manners', label: 'Bad Manners - Street Graffiti' } as const;

type CssVars = CSSProperties & Record<`--${string}`, string | number>;

const FONT_IMPORT = `@import url('https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@600;800&family=Permanent+Marker&display=swap');`;

const BACKDROPS: Record<
  string,
  { color: string; image?: string; size?: string; dark?: boolean }
> = {
  pink: {
    color: '#ff007f',
    image:
      'radial-gradient(rgba(0, 0, 0, 0.14) 1px, transparent 0), radial-gradient(rgba(0, 0, 0, 0.08) 1.5px, transparent 0)',
    size: '18px 18px, 31px 31px',
  },
  green: { color: '#00b140' },
  dark: {
    color: '#141414',
    image: 'radial-gradient(rgba(255, 255, 255, 0.07) 1px, transparent 0)',
    size: '16px 16px',
    dark: true,
  },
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

type OrnKind = 'bolt' | 'crown' | 'cross' | 'spark' | 'star' | 'arrow' | 'drip' | 'exclaim' | 'brush';

const TOP_ORNS: OrnKind[] = ['bolt', 'crown', 'cross', 'spark', 'star'];
const BOTTOM_ORNS: OrnKind[] = ['arrow', 'drip', 'exclaim'];
const ALL_DECOR: OrnKind[] = ['crown', 'cross', 'brush', 'drip', 'arrow', 'bolt', 'spark', 'star', 'exclaim'];

function shuffleWith<T>(arr: T[], rand: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Set dekorasi per bait: 3-4 elemen yang dipilih acak saat bait baru muncul
// dan tidak berganti di tengah bait; set bait sebelumnya dihindari.
// Deterministik supaya render ulang tidak mengacak posisi.
function buildDecorSets(seed: number, steps: number, avoid: Set<OrnKind>): Set<OrnKind>[] {
  const rand = mulberry32(seed);
  const sets: Set<OrnKind>[] = [];
  let prev = new Set(avoid);
  const total = Math.max(1, steps);
  for (let s = 0; s < total; s += 1) {
    const count = s === 0 ? 3 + Math.floor(rand() * 2) : 2 + Math.floor(rand() * 2);
    const fresh = ALL_DECOR.filter((k) => !prev.has(k));
    const base = fresh.length >= count ? fresh : [...ALL_DECOR];
    const chosen = shuffleWith(base, rand).slice(0, Math.min(count, base.length));
    const set = new Set(chosen);
    sets.push(set);
    prev = set;
  }
  return sets;
}

function Ornament({
  kind,
  accent,
  ink,
  seed,
  step,
  active,
}: {
  kind: OrnKind;
  accent: string;
  ink: string;
  seed: number;
  step: number;
  active: boolean;
}) {
  const rand = mulberry32((seed ^ Math.imul(step + 1, 2246822519)) >>> 0);
  const rot = Math.round(rand() * 14 - 7);
  const dx = (rand() * 0.08 - 0.04).toFixed(3);
  const dy = (rand() * 0.06 - 0.03).toFixed(3);
  const style: CSSProperties = {
    marginLeft: `${dx}em`,
    marginTop: `${dy}em`,
    rotate: `${rot}deg`,
  };
  const cls = `bm-orn bm-orn-${kind}${active ? '' : ' bm-orn-off'}`;

  let body: ReactNode = null;
  if (kind === 'bolt') {
    body = (
      <svg className={cls} data-bm-box viewBox="0 0 60 100" fill="none" aria-hidden style={style}>
        <path d="M38 6 L12 48 L30 48 L18 94 L50 42 L32 42 Z" fill={accent} stroke={ink} strokeWidth="3" strokeLinejoin="round" />
      </svg>
    );
  } else if (kind === 'crown') {
    body = (
      <svg className={cls} data-bm-box viewBox="0 0 100 100" fill="none" aria-hidden style={style}>
        <path d="M15 72 L10 32 L38 48 L52 18 L68 46 L90 25 L84 72 Z" stroke={accent} strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M14 76 Q50 70 86 75" stroke={accent} strokeWidth="10" strokeLinecap="round" />
        <path d="M22 65 L78 63" stroke={accent} strokeWidth="3" strokeDasharray="8 6" />
        <circle cx="8" cy="22" r="3" fill={accent} />
        <circle cx="94" cy="18" r="2.5" fill={accent} />
      </svg>
    );
  } else if (kind === 'cross') {
    body = (
      <svg className={cls} data-bm-box viewBox="0 0 60 60" fill="none" aria-hidden style={style}>
        <path d="M10 14 L50 46 M47 10 L13 50" stroke={accent} strokeWidth="10" strokeLinecap="round" />
        <path d="M16 10 L44 50" stroke={accent} strokeWidth="3" strokeDasharray="6 5" />
        <circle cx="52" cy="52" r="2.5" fill={accent} />
      </svg>
    );
  } else if (kind === 'spark') {
    body = (
      <svg className={cls} data-bm-box viewBox="0 0 60 70" fill="none" aria-hidden style={style}>
        <path d="M10 45 L32 10" stroke={accent} strokeWidth="8" strokeLinecap="round" />
        <path d="M22 52 L50 32" stroke={accent} strokeWidth="7" strokeLinecap="round" />
        <circle cx="38" cy="8" r="2.5" fill={accent} />
        <circle cx="54" cy="28" r="2" fill={accent} />
      </svg>
    );
  } else if (kind === 'star') {
    body = (
      <svg className={cls} data-bm-box viewBox="0 0 80 80" fill="none" aria-hidden style={style}>
        <path d="M40 8 L48 30 L72 30 L52 44 L60 68 L40 53 L20 68 L28 44 L8 30 L32 30 Z" stroke={accent} strokeWidth="5" strokeLinejoin="round" fill={ink} />
      </svg>
    );
  } else if (kind === 'arrow') {
    body = (
      <svg className={cls} data-bm-box viewBox="0 0 90 60" fill="none" aria-hidden style={style}>
        <path d="M8 38 Q35 20 72 30" stroke={accent} strokeWidth="7" strokeLinecap="round" />
        <path d="M56 16 L76 31 L55 44" stroke={accent} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  } else if (kind === 'drip') {
    body = (
      <svg className={cls} data-bm-box viewBox="0 0 60 100" fill="none" aria-hidden style={style}>
        <path d="M6 10 Q25 6 48 12 L44 26 Q38 22 36 45 Q34 55 30 45 Q28 24 22 24 L20 68 Q17 78 14 68 L12 28 Q8 26 6 22 Z" fill={accent} />
        <circle cx="17" cy="86" r="4.5" fill={accent} />
        <circle cx="33" cy="60" r="2.5" fill={accent} />
      </svg>
    );
  } else if (kind === 'exclaim') {
    body = (
      <svg className={cls} data-bm-box viewBox="0 0 70 90" fill="none" aria-hidden style={style}>
        <path d="M22 12 L18 54" stroke={accent} strokeWidth="9" strokeLinecap="round" />
        <circle cx="17" cy="70" r="5.5" fill={accent} />
        <path d="M46 18 L40 58" stroke={ink} strokeWidth="8" strokeLinecap="round" />
        <circle cx="39" cy="73" r="5" fill={ink} />
      </svg>
    );
  }
  return body;
}

function BrushUnderline({ accent, active }: { accent: string; active: boolean }) {
  return (
    <svg
      className={`bm-brush bm-brush-draw${active ? '' : ' bm-orn-off'}`}
      data-bm-box
      viewBox="0 0 420 55"
      fill="none"
      aria-hidden
    >
      <path
        d="M18 35 C120 18, 260 10, 342 16 C280 24, 190 30, 175 34 C230 33, 310 30, 368 35"
        stroke={accent}
        strokeWidth="11"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M35 42 C140 28, 240 24, 325 26" stroke={accent} strokeWidth="2.5" strokeDasharray="14 7 4 9" strokeLinecap="round" />
      <path d="M160 40 L355 41" stroke={accent} strokeWidth="2" strokeDasharray="10 8" strokeLinecap="round" />
      <circle className="bm-splatter" cx="385" cy="40" r="5" fill={accent} />
      <circle className="bm-splatter" cx="402" cy="36" r="3.5" fill={accent} />
      <circle className="bm-splatter" cx="395" cy="24" r="2.5" fill={accent} />
      <circle className="bm-splatter" cx="412" cy="18" r="5.5" fill={accent} />
      <circle className="bm-splatter" cx="12" cy="43" r="3" fill={accent} />
      <circle className="bm-splatter" cx="26" cy="47" r="2" fill={accent} />
    </svg>
  );
}

function SvgDefs() {
  return (
    <svg width="0" height="0" aria-hidden focusable="false" style={{ position: 'absolute', pointerEvents: 'none' }}>
      <defs>
        <filter id="bm-grunge-filter" x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency="0.065" numOctaves="4" seed="12" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="5.5" xChannelSelector="R" yChannelSelector="G" result="distorted" />
          <feTurbulence type="turbulence" baseFrequency="0.18" numOctaves="3" seed="5" result="specks" />
          <feColorMatrix
            in="specks"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.8 1.55"
            result="gritMask"
          />
          <feComposite in="distorted" in2="gritMask" operator="in" />
        </filter>
      </defs>
    </svg>
  );
}

type WordTok = { text: string; timeMs: number | null };

// Timing kata mengikuti lirik:
// - word-sync asli (line.words) dipakai persis apa adanya;
// - LRC biasa: kata disebar merata sepanjang durasi baris (88% durasi,
//   seperti referensi), bukan interval tetap buatan;
// - baris terakhir tanpa timestamp berikutnya: durasi diperkirakan dari
//   baris-baris sebelumnya supaya tempo kata tetap mengikuti lagu.
function computeWordTokens(
  line: LyricLine,
  nextLineMs: number | undefined,
  lyrics: LyricLine[],
  index: number,
): WordTok[] {
  const raw = (line.text || '').trim().split(/\s+/).filter(Boolean);
  if (!raw.length) return [];

  if (line.words && line.words.length) {
    if (line.words.length === raw.length) {
      return raw.map((text, i) => ({ text, timeMs: line.words![i].timeMs }));
    }
    return line.words.map((w) => ({ text: w.text, timeMs: w.timeMs }));
  }

  const start = line.timeMs;
  let end = 0;
  if (line.endMs && line.endMs > start) end = line.endMs;
  else if (nextLineMs && nextLineMs > start) end = nextLineMs;

  if (!end) {
    const gaps: number[] = [];
    for (let i = index - 1; i >= 1 && gaps.length < 4; i -= 1) {
      const g = lyrics[i].timeMs - lyrics[i - 1].timeMs;
      if (g >= 800 && g <= 12000) gaps.push(g);
    }
    const est = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 3500;
    end = start + clampNumber(est, 1600, 6000);
  }

  const span = Math.min(end - start, 6000);
  const step = (span * 0.88) / raw.length;
  return raw.map((text, i) => ({ text, timeMs: Math.round(start + i * step) }));
}

function findLineIndexAt(lines: LyricLine[], pos: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let answer = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeMs <= pos) {
      answer = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return answer;
}

type StageProps = {
  words: WordTok[];
  activeIdx: number;
  currentPos: number;
  speed: number;
  revealLeadMs: number;
  accent: string;
  ink: string;
  decor: boolean;
  uppercase: boolean;
  seed: number;
  avoid: OrnKind[];
  nextText: string;
  showNext: boolean;
  justify: 'flex-start' | 'center' | 'flex-end';
};

function Stage({
  words,
  activeIdx,
  currentPos,
  speed,
  revealLeadMs,
  accent,
  ink,
  decor,
  uppercase,
  seed,
  avoid,
  nextText,
  showNext,
  justify,
}: StageProps) {
  const mountPosRef = useRef(currentPos);
  const mountPos = mountPosRef.current;

  const n = words.length;
  const timed = n > 0 && words.some((w) => w.timeMs != null);

  const topCount = n <= 1 ? n : Math.min(n - 1, Math.max(1, Math.round(n * 0.4)));
  const topWords = words.slice(0, topCount);
  const bottomWords = words.slice(topCount);

  // Ornamen dipilih acak sekali per bait (saat lirik baru muncul) dan tidak
  // berganti-ganti di tengah bait.
  const decorSets = decor ? buildDecorSets(seed, 1, new Set(avoid)) : [];
  const activeSet = decorSets.length ? decorSets[0] : null;
  const isOn = (k: OrnKind) => Boolean(activeSet?.has(k));

  const ornSeed = (k: OrnKind, i: number) =>
    (seed ^ Math.imul(k.charCodeAt(0) + k.length, 2654435761) ^ Math.imul(i + 1, 40503)) >>> 0;

  const renderOrn = (k: OrnKind, i: number) => (
    <Ornament
      key={k}
      kind={k}
      accent={accent}
      ink={ink}
      seed={ornSeed(k, i)}
      step={0}
      active={isOn(k)}
    />
  );

  // Waktu mulai animasi masuk tiap kata: dimajukan `revealLeadMs` sebelum
  // timestamp kata supaya kata sudah mendarat & terbaca tepat saat
  // dinyanyikan. Tidak pernah mulai sebelum timestamp kata sebelumnya supaya
  // urutan reveal tetap sesuai urutan lirik.
  const revealStarts: (number | null)[] = words.map((w, i) => {
    if (w.timeMs == null) return null;
    let start = w.timeMs - revealLeadMs;
    const prevT = i > 0 ? words[i - 1].timeMs : null;
    if (prevT != null && start < prevT) start = prevT;
    return start;
  });

  // Baris belum mulai dinyanyikan (posisi lagu masih sebelum animasi kata
  // pertama): tampilkan seluruh kata redup sebagai pratinjau, bukan kosong.
  const firstRevealStart = revealStarts.reduce<number | null>(
    (acc, v) => (v == null ? acc : acc == null ? v : Math.min(acc, v)),
    null,
  );
  const lineUpcoming = timed && firstRevealStart != null && currentPos < firstRevealStart;

  const renderWord = (word: WordTok, idx: number) => {
    const t = word.timeMs;
    const label = uppercase ? word.text.toUpperCase() : word.text;
    let cls = 'bm-word';
    const style: CssVars = {};
    if (lineUpcoming) {
      cls += ' bm-word-static bm-word-upcoming';
    } else if (timed && t != null) {
      const start = revealStarts[idx] ?? t;
      if (currentPos < start) {
        cls += ' bm-word-hidden';
      } else if (mountPos >= start + LATE_ENTER_MS) {
        cls += ' bm-word-static';
      } else {
        cls += idx % 2 === 0 ? ' bm-word-revealed' : ' bm-word-revealed-alt';
        // Negative delay: progres animasi mengikuti posisi lagu, jadi kata
        // tetap mendarat pas di timestamp walau render/tick sempat molor.
        const elapsedMs = Math.max(0, currentPos - start);
        style['--bm-delay'] = `${(-elapsedMs / 1000).toFixed(3)}s`;
      }
    } else {
      cls += idx % 2 === 0 ? ' bm-word-revealed' : ' bm-word-revealed-alt';
      style['--bm-delay'] = `${((idx * 0.11) / speed).toFixed(2)}s`;
    }
    if (idx === activeIdx) cls += ' bm-word-active';
    const drip1Left = 20 + ((idx * 17) % 35);
    const drip2Left = 62 + ((idx * 13) % 25);
    return (
      <span key={`${idx}-${word.text}`} className={cls} style={style} data-bm-box>
        {label}
        <span
          className="bm-word-drip"
          aria-hidden
          style={{ left: `${drip1Left}%`, animationDelay: `${((idx * 0.35) % 1.8).toFixed(2)}s` }}
        />
        <span
          className="bm-word-drip bm-word-drip-thin"
          aria-hidden
          style={{ left: `${drip2Left}%`, animationDelay: `${(((idx * 0.55) + 0.9) % 2.1).toFixed(2)}s` }}
        />
      </span>
    );
  };

  return (
    <>
      <div className="bm-line bm-line-top" style={{ justifyContent: justify }}>
        {TOP_ORNS.map((k, i) => renderOrn(k, i))}
        {!bottomWords.length && BOTTOM_ORNS.map((k, i) => renderOrn(k, i + 5))}
        <span className="bm-line-words" style={{ justifyContent: justify }}>
          {topWords.map((w, i) => renderWord(w, i))}
        </span>
      </div>
      {bottomWords.length > 0 && (
        <div className="bm-line bm-line-bottom" style={{ justifyContent: justify }}>
          {BOTTOM_ORNS.map((k, i) => renderOrn(k, i + 5))}
          <span className="bm-line-words" style={{ justifyContent: justify }}>
            {bottomWords.map((w, j) => renderWord(w, topCount + j))}
          </span>
        </div>
      )}
      {decor && <BrushUnderline accent={accent} active={isOn('brush')} />}
      {showNext && nextText && (
        <div className="bm-next" data-bm-box>
          Selanjutnya: {nextText}
        </div>
      )}
    </>
  );
}

export default function BadMannersTheme({
  lyrics,
  activeIndex,
  plainLyrics,
  currentPos,
  lyricsFontSize,
  lyricsAlign,
  badBackdrop = 'none',
  badSpeed = 100,
  badDecor = true,
  badNext = true,
  badUppercase = true,
  badTextColor = 'auto',
  badAccentColor = '#ccff00',
}: LyricsThemeProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);
  const fitScaleRef = useRef(1);
  const [naturalH, setNaturalH] = useState<number | null>(null);
  const [baseSize, setBaseSize] = useState(() =>
    clampNumber((Number(lyricsFontSize) || 20) * 2.4, 28, 120),
  );

  const speed = clampNumber((Number(badSpeed) || 100) / 100, 0.6, 1.6);

  // Animasi masuk kata (slide/tilt) berdurasi 0.56s/speed. Kata mulai
  // dianimasikan `revealLeadMs` sebelum timestamp-nya supaya sudah mendarat &
  // terbaca tepat saat dinyanyikan (sebelumnya mulai tepat di timestamp, jadi
  // terasa telat selama durasi animasi).
  const revealLeadMs = clampNumber(Math.round((0.56 / speed) * 1000), 220, 720);
  // Bait berikutnya boleh tampil lebih awal agar kata pertamanya juga punya
  // waktu masuk penuh. syncPos dari halaman display sudah +110ms saat PLAYING
  // (LYRICS_LEAD_MS), jadi sisanya dikurangi 110ms.
  const lineLookaheadMs = Math.max(0, revealLeadMs - 110);

  let lineIndex = lyrics.length ? activeIndex : -1;
  if (lyrics.length) {
    const ahead = findLineIndexAt(lyrics, currentPos + lineLookaheadMs);
    if (ahead > lineIndex) lineIndex = ahead;
  }
  const safeActive = lyrics.length
    ? clampNumber(lineIndex < 0 ? 0 : lineIndex, 0, lyrics.length - 1)
    : -1;
  // Selama lirik sudah ada, jangan kosongkan overlay walau lagu masih di
  // intro / sebelum timestamp baris pertama: baris pertama ditampilkan
  // sebagai pratinjau redup sampai waktunya tiba (sama seperti tema lain).
  const started = lyrics.length > 0 || Boolean(plainLyrics);

  const activeLine = safeActive >= 0 ? lyrics[safeActive] : undefined;
  const nextLineMs = safeActive >= 0 ? lyrics[safeActive + 1]?.timeMs : undefined;

  let words: WordTok[] = [];
  if (activeLine) {
    words = computeWordTokens(activeLine, nextLineMs, lyrics, safeActive);
  } else if (plainLyrics) {
    const plainLine = plainLyrics.split('\n').map((line) => line.trim()).find(Boolean) || '';
    words = plainLine.split(/\s+/).filter(Boolean).map((text) => ({ text, timeMs: null }));
  }
  const activeText = words.map((w) => w.text).join(' ');

  const hasTiming = words.some((w) => w.timeMs != null);
  let activeWordIdx = -1;
  if (hasTiming) {
    for (let i = 0; i < words.length; i += 1) {
      const t = words[i].timeMs;
      if (t != null && currentPos >= t) activeWordIdx = i;
    }
  } else if (words.length) {
    activeWordIdx = words.length - 1;
  }

  const nextText = safeActive >= 0 ? (lyrics[safeActive + 1]?.text || '').trim() : '';
  const backdrop = BACKDROPS[badBackdrop] || null;
  const factor = clampNumber((Number(lyricsFontSize) || 20) / 20, 0.5, 3);
  const uppercase = badUppercase !== false;
  // Warna teks auto: putih di latar transparan/dark (terlihat di scene OBS
  // gelap), hitam di poster pink / green screen seperti referensi. Pilihan
  // warna eksplisit dari pengaturan selalu dipakai apa adanya.
  const autoText = !badTextColor || badTextColor === 'auto';
  const fg = autoText ? (backdrop && !backdrop.dark ? '#111111' : '#ffffff') : badTextColor;
  const accent = badAccentColor || '#ccff00';
  const ink = '#111111';
  const decor = badDecor !== false;
  const showNext = badNext !== false;

  const justify: 'flex-start' | 'center' | 'flex-end' =
    lyricsAlign === 'left' ? 'flex-start' : lyricsAlign === 'right' ? 'flex-end' : 'center';
  const originX = lyricsAlign === 'left' ? 'left' : lyricsAlign === 'right' ? 'right' : 'center';

  // Seed stabil per bait + pilih set ornamen bait sebelumnya untuk dihindari.
  const seed = (hashString(`${safeActive}:${activeText}`) ^ Math.imul(safeActive + 11, 2654435761)) >>> 0;
  let avoid: OrnKind[] = [];
  if (safeActive > 0) {
    const prevText = (lyrics[safeActive - 1]?.text || '').trim();
    const prevSeed =
      (hashString(`${safeActive - 1}:${prevText}`) ^ Math.imul(safeActive + 10, 2654435761)) >>> 0;
    avoid = Array.from(buildDecorSets(prevSeed, 1, new Set())[0]);
  }

  // Ukuran dasar responsif vh, dikonversi ke CSS px desain (AutoScale commit
  // me-zoom tema ini selebar layer). 16% tinggi viewport membuat teks sedang
  // dan pas satu window; fit di bawah menyusutkan kalau baris terlalu panjang.
  useLayoutEffect(() => {
    if (!started) return;
    const computeBase = () => {
      const outer = outerRef.current;
      if (!outer || typeof window === 'undefined') return;
      const designW = outer.offsetWidth || 0;
      const visualW = outer.getBoundingClientRect().width || 0;
      const renderZoom = designW > 0 && visualW > 0 ? visualW / designW : 1;
      const vh = window.innerHeight || 1080;
      const vw = window.innerWidth || 1920;
      // vh menjaga proporsi di layer 16:9; vw menjaga teks tetap sedang di
      // layer pendek-lebar (mis. 560x200) yang tingginya kecil.
      const target = Math.max(vh * 0.16, vw * 0.09) * factor;
      const next = clampNumber(target / Math.max(0.2, renderZoom), 12, 260);
      setBaseSize((prev) => (Math.abs(prev - next) > 0.2 ? next : prev));
    };
    computeBase();
    const ro = new ResizeObserver(computeBase);
    if (outerRef.current) ro.observe(outerRef.current);
    window.addEventListener('resize', computeBase);
    window.addEventListener('orientationchange', computeBase);
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(computeBase).catch(() => {});
    }
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', computeBase);
      window.removeEventListener('orientationchange', computeBase);
    };
  }, [started, factor, lyricsFontSize]);

  // Fit-to-bounds: ukur gabungan kata + ornamen + kuas + teks berikutnya
  // (getBoundingClientRect sudah termasuk rotasi -3deg) lalu susutkan panggung
  // supaya tidak pernah ter-crop di ukuran layer OBS apa pun.
  useLayoutEffect(() => {
    if (!started) return;
    const fitToLayer = () => {
      const outer = outerRef.current;
      const panel = panelRef.current;
      if (!outer || !panel || typeof window === 'undefined') return;
      const designW = outer.offsetWidth || 0;
      const rect = outer.getBoundingClientRect();
      const visualW = rect.width > 0 ? rect.width : window.innerWidth;
      const renderZoom = designW > 0 && visualW > 0 ? visualW / designW : 1;
      const curScale = fitScaleRef.current > 0 ? fitScaleRef.current : 1;

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      panel.querySelectorAll<HTMLElement>('[data-bm-box]').forEach((el) => {
        if (el.classList.contains('bm-orn-off')) return;
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) return;
        if (r.left < minX) minX = r.left;
        if (r.right > maxX) maxX = r.right;
        if (r.top < minY) minY = r.top;
        if (r.bottom > maxY) maxY = r.bottom;
      });
      if (!Number.isFinite(minX) || !Number.isFinite(maxX)) return;

      const denom = Math.max(0.01, renderZoom * curScale);
      const unionW = Math.max(1, (maxX - minX) / denom);
      const unionH = Math.max(1, (maxY - minY) / denom);
      const panelH = panel.offsetHeight || unionH;
      const totalH = Math.max(unionH, panelH);
      const panelW = panel.offsetWidth || designW;
      // Panel (kartu backdrop) hanya perlu ikut dihitung lebarnya kalau
      // memang terlihat; tanpa backdrop yang perlu muat hanya isi panggung.
      const needW = Math.max(unionW, backdrop ? panelW : 1);

      // Batas aman di viewport: #lyrics-root memberi padding 24px atas/bawah
      // & kiri/kanan, sisakan ekstra untuk transform animasi masuk kata,
      // ornamen yang bergoyang, bayangan, dan (saat dibagi AutoScale) subpixel.
      const maxWVisual = Math.max(40, visualW - 10);
      const maxHVisual = Math.max(40, window.innerHeight - 48 - 10);
      let next = Math.min(
        1,
        (maxWVisual * 0.985) / Math.max(1, needW * renderZoom),
        (maxHVisual * 0.985) / Math.max(1, totalH * renderZoom),
      );
      next = clampNumber(next, 0.08, 1);
      const nextH = Math.round(totalH * 100) / 100;
      if (Math.abs(next - fitScaleRef.current) > 0.003) {
        fitScaleRef.current = next;
        setFitScale(next);
      }
      setNaturalH((prev) => (prev != null && Math.abs(prev - nextH) <= 0.5 ? prev : nextH));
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
    const ro = new ResizeObserver(scheduleFit);
    if (panelRef.current) ro.observe(panelRef.current);
    if (outerRef.current) ro.observe(outerRef.current);
    window.addEventListener('resize', scheduleFit);
    window.addEventListener('orientationchange', scheduleFit);
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(scheduleFit).catch(() => {});
      document.fonts.addEventListener?.('loadingdone', scheduleFit);
    }
    const timer = window.setTimeout(fitToLayer, 320);
    const bootTimers = [120, 400, 900, 1600, 2600].map((ms) => window.setTimeout(fitToLayer, ms));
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, activeText, safeActive, baseSize, badBackdrop, decor, uppercase, fg, accent, nextText, showNext, justify, speed, revealLeadMs]);

  if (!started || !activeText || !words.length) return null;

  const scaled = fitScale < 0.999;
  const motionVars: CssVars = {
    '--bm-accent': accent,
    '--bm-chip': ink,
    '--bm-dur-tilt': `${(0.56 / speed).toFixed(2)}s`,
    '--bm-dur-swipe': `${(0.52 / speed).toFixed(2)}s`,
  };

  return (
    <div
      ref={outerRef}
      className="relative w-full"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: justify,
        height: scaled && naturalH != null ? `${Math.round(naturalH * fitScale * 100) / 100}px` : undefined,
        fontFamily: "'Anton', 'Arial Black', system-ui, sans-serif",
      }}
    >
      <style>{FONT_IMPORT}</style>
      <div
        ref={panelRef}
        className={backdrop?.dark ? 'bm-dark' : undefined}
        style={{
          width: '100%',
          transform: scaled ? `scale(${fitScale})` : undefined,
          transformOrigin: `top ${originX}`,
          borderRadius: backdrop ? 26 : 0,
          backgroundColor: backdrop?.color,
          backgroundImage: backdrop?.image,
          backgroundSize: backdrop?.size,
          backgroundPosition: backdrop?.image ? '0 0, 9px 13px' : undefined,
          overflow: 'visible',
          boxSizing: 'border-box',
          position: 'relative',
          padding: backdrop
            ? `${Math.round(baseSize * 0.86)}px ${Math.round(baseSize * 1.28)}px ${Math.round(baseSize * 0.9)}px`
            : `${Math.round(baseSize * 0.34)}px ${Math.round(baseSize * 0.2)}px`,
        }}
      >
        <SvgDefs />
        <div
          className="bm-stage"
          style={{
            ...motionVars,
            fontSize: `${baseSize}px`,
            color: fg,
            fontFamily: "'Anton', 'Arial Black', system-ui, sans-serif",
            lineHeight: 0.9,
            letterSpacing: '-0.012em',
            transform: 'rotate(-3deg)',
            transformOrigin: 'center center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            width: '100%',
            position: 'relative',
            boxSizing: 'border-box',
          }}
        >
          <Stage
            key={`${safeActive}-${activeText}`}
            words={words}
            activeIdx={activeWordIdx}
            currentPos={currentPos}
            speed={speed}
            revealLeadMs={revealLeadMs}
            accent={accent}
            ink={ink}
            decor={decor}
            uppercase={uppercase}
            seed={seed}
            avoid={avoid}
            nextText={nextText}
            showNext={showNext}
            justify={justify}
          />
        </div>
      </div>
    </div>
  );
}
