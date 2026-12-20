'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import AppleWipeTheme from '../../widgets/lyrics/themes/AppleWipe';
import type { AccentPalette, LyricsThemeProps } from '../../widgets/lyrics/themes/types';
import { useLyrics } from '../../widgets/_shared/hooks/useLyrics';
import { useLyricsSettings } from '../../widgets/_shared/hooks/useLyricsSettings';
import { splitArtistTrack } from '../../widgets/_shared/utils/lyrics';
import { cleanText } from '../../widgets/_shared/utils/text';

const PALETTE: AccentPalette = {
  Vibrant: '#ffffff',
  Muted: '#9ca3af',
  DarkVibrant: '#111827',
  DarkMuted: '#0b0b0b',
  LightVibrant: '#ffffff',
  LightMuted: '#e5e7eb',
};

const MAX_OFFSET_SEC = 10;

function formatOffset(value: number): string {
  const safe = Math.round((Number(value) || 0) * 10) / 10;
  return `${safe > 0 ? '+' : ''}${safe.toFixed(1)}s`;
}

function sourceLabel(source: string): string {
  if (source === 'lrc.red') return 'lrc.red';
  if (source === 'lyrics.ovh') return 'lyrics.ovh';
  if (source === 'lyrist') return 'Lyrist';
  return 'LRCLIB';
}

function msToTime(ms: number): string {
  if (!ms || ms < 0) return '0:00';
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function DockLyricsCard({
  title,
  durationSec,
  positionSec,
  isPlaying,
  advancing,
  roomKey,
  musicKey,
  trackKey,
}: {
  /** Judul lagu mentah dari Music Request ("" bila tidak ada lagu). */
  title: string;
  durationSec: number;
  /** Posisi terakhir dari server (detik). */
  positionSec: number;
  isPlaying: boolean;
  /** true hanya saat audio benar-benar berjalan (bukan buffering/loading). */
  advancing: boolean;
  roomKey: string;
  musicKey: string;
  /** Penanda lagu aktif agar anchor posisi di-reset saat ganti lagu. */
  trackKey: string;
}) {
  const { offset, offsetSec, setOffset } = useLyricsSettings({ roomKey });

  const lyricsQuery = useMemo(() => {
    const clean = cleanText(title || '');
    if (!clean) return { artist: '', track: '' };
    return splitArtistTrack(clean);
  }, [title]);

  // Posisi halus untuk animasi Apple: anchor ke posisi server tiap laporan
  // (500ms) lalu extrapolasi di antara laporan. Tidak pernah mendahului audio
  // karena saat buffering (`advancing=false`) waktu dibekukan di posisi server.
  const anchorRef = useRef({ pos: 0, at: 0 });
  const [smoothSec, setSmoothSec] = useState(0);
  const running = Boolean(isPlaying) && advancing;

  useEffect(() => {
    anchorRef.current = {
      pos: Math.max(0, Number(positionSec) || 0),
      at: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    };
  }, [positionSec, trackKey, running]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let raf = 0;
    let lastPaint = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - lastPaint < 40) return; // ~25fps, cukup untuk wipe karaoke
      lastPaint = now;
      const anchor = anchorRef.current;
      if (!anchor.at) return;
      const elapsed = running ? Math.max(0, (now - anchor.at) / 1000) : 0;
      const raw = anchor.pos + elapsed;
      const dur = Math.max(0, Number(durationSec) || 0);
      const next = Math.max(0, dur > 0 ? Math.min(raw, dur) : raw);
      setSmoothSec((prev) => (Math.abs(prev - next) > 0.015 ? next : prev));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, durationSec, trackKey]);

  const positionMs = smoothSec * 1000;
  const { lyrics, plainLyrics, activeIndex, status, source } = useLyrics({
    track: lyricsQuery.track,
    artist: lyricsQuery.artist,
    enabled: Boolean(lyricsQuery.track || lyricsQuery.artist),
    positionMs,
    durationMs: Math.max(0, durationSec) * 1000,
    offsetMs: Math.round(offsetSec * 1000),
    roomKey,
    musicKey,
  });

  const hasSong = Boolean(title);
  const hasLyrics = lyrics.length > 0;

  const themeProps: LyricsThemeProps = {
    track: lyricsQuery.track,
    artist: lyricsQuery.artist,
    art: '',
    bgArt: '',
    palette: PALETTE,
    accent: '#ffffff',
    bgColor: '#0b0b0b',
    textColor: '#ffffff',
    progressPercent: 0,
    currentPos: positionMs,
    timeline: null,
    showAlbumArt: false,
    showProgressBar: false,
    showPrimary: false,
    showSecondary: false,
    isPausedOverlay: !isPlaying,
    playbackStatus: isPlaying ? 4 : 5,
    textAlignCls: 'text-center',
    msToTime,
    error: null,
    smtcBridgeAddress: '',
    smtcBridgePort: '',
    obsMode: false,
    lyrics,
    activeIndex,
    plainLyrics: '',
    lyricsAlign: 'center',
    lyricsFontSize: 19,
    showLyrics: true,
    maxLyricsLines: 3,
    lyricsAltAlign: true,
    lyricsKaraoke: true,
    lyricsBlur: true,
    lyricsGlow: true,
    lyricsTextColor: '',
  };

  const sliderValue = Math.max(-MAX_OFFSET_SEC, Math.min(MAX_OFFSET_SEC, offsetSec));
  const nudge = (delta: number) => setOffset(Math.round((offsetSec + delta) * 10) / 10);

  return (
    <div className="stat-card space-y-2 min-h-[180px] flex flex-col">
      <h4 className="text-gray-500 text-[9px] font-black uppercase flex items-center justify-between gap-2">
        <span>Lirik</span>
        {hasSong && (hasLyrics || plainLyrics) && (
          <span className={`text-[8px] font-mono ${hasLyrics ? 'text-green-400' : 'text-yellow-400'}`}>
            {hasLyrics ? 'SYNCED' : 'PLAIN'} · {sourceLabel(source)}
          </span>
        )}
      </h4>

      <div className="flex-1 min-h-0 flex items-center">
        {hasLyrics ? (
          <div className="w-full min-w-0">
            <AppleWipeTheme {...themeProps} />
            {offset !== null && offset !== 0 && (
              <div className="mt-1 text-[8px] font-mono text-emerald-400/80 text-center">
                offset {formatOffset(offset)}
              </div>
            )}
          </div>
        ) : plainLyrics ? (
          <div className="w-full max-h-[130px] overflow-y-auto custom-scrollbar text-[11px] text-white/70 whitespace-pre-wrap leading-relaxed">
            {plainLyrics.slice(0, 1600)}
          </div>
        ) : (
          <div className="text-[10px] text-gray-600 italic">
            {!hasSong
              ? 'Putar lagu untuk lihat lirik.'
              : status === 'loading'
                ? 'Memuat lirik…'
                : 'Lirik tidak ditemukan.'}
          </div>
        )}
      </div>

      {/* Lyric Offset live: diubah di sini, widget Lyrics di OBS langsung ikut. */}
      <div className="pt-1.5 border-t border-white/5 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[8px] font-black uppercase tracking-wider text-gray-500">
            Lyric Offset <span className="font-normal normal-case tracking-normal text-gray-600">· positif = telat</span>
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => nudge(-0.1)}
              className="h-5 w-5 grid place-items-center rounded-md bg-white/5 border border-white/10 text-gray-300 hover:text-white hover:bg-white/10 text-[11px] font-black leading-none"
              title="Lirik 0,1 dtk lebih cepat"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => {
                if (Math.abs(offsetSec) > 0.001) setOffset(0);
              }}
              className={`min-w-[46px] h-5 px-1 grid place-items-center rounded-md text-[9px] font-mono font-bold tabular-nums transition-colors ${
                offsetSec !== 0
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/25'
                  : 'bg-white/5 text-gray-400 border border-white/10'
              }`}
              title={offsetSec !== 0 ? 'Klik untuk reset offset ke 0' : 'Offset lirik saat ini'}
            >
              {formatOffset(offsetSec)}
            </button>
            <button
              type="button"
              onClick={() => nudge(0.1)}
              className="h-5 w-5 grid place-items-center rounded-md bg-white/5 border border-white/10 text-gray-300 hover:text-white hover:bg-white/10 text-[11px] font-black leading-none"
              title="Lirik 0,1 dtk lebih telat"
            >
              +
            </button>
          </div>
        </div>
        <input
          type="range"
          min={-MAX_OFFSET_SEC}
          max={MAX_OFFSET_SEC}
          step={0.1}
          value={sliderValue}
          onChange={(e) => setOffset(parseFloat(e.target.value))}
          className="w-full h-1 appearance-none cursor-pointer accent-emerald-400 bg-white/10 rounded-full"
          title="Geser lyric offset (realtime ke widget lirik)"
        />
        <div className="flex justify-between text-[7px] font-mono text-gray-600">
          <span>−10s cepat</span>
          <span>realtime ke widget</span>
          <span>+10s telat</span>
        </div>
      </div>
    </div>
  );
}
