'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getSocketUrl } from '../utils/socket';
import {
  alignLyrics,
  fetchLyrics,
  findActiveLyricIndex,
  type LyricLine,
  type LyricsProvider,
  type LyricsStatus,
} from '../utils/lyrics';

type UseLyricsOptions = {
  track?: string;
  artist?: string;
  enabled?: boolean;
  lrclibEnabled?: boolean;
  positionMs?: number;
  /** Durasi lagu yang sedang diputar (ms) untuk penyelarasan timing. */
  durationMs?: number;
  /** Offset manual (ms); positif = lirik lebih telat. */
  offsetMs?: number;
  /** Otomatis samakan timing provider dengan durasi lagu. Default true. */
  autoSync?: boolean;
  /** Room/private key socket. */
  roomKey?: string;
  /** Key lagu aktif untuk memfilter broadcast (opsional). */
  musicKey?: string;
};

type LyricsState = {
  key: string;
  lyrics: LyricLine[];
  plainLyrics: string;
  status: LyricsStatus;
  durationMs: number;
  source: LyricsProvider;
};

const EMPTY_STATE: LyricsState = {
  key: '',
  lyrics: [],
  plainLyrics: '',
  status: 'idle',
  durationMs: 0,
  source: 'none',
};

// Cache modul: satu halaman overlay tidak perlu fetch ulang saat tema
// di-remount / ganti parameter. Backend tetap sumber utama lintas-device.
const SHARED_TTL_MS = 6 * 60 * 60 * 1000;
const SHARED_MISS_TTL_MS = 10 * 60 * 1000;
const sharedCache = new Map<string, { at: number; state: LyricsState }>();

function cacheKeyOf(artist: string, track: string): string {
  const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${norm(artist)}|${norm(track)}`;
}

function looseMatch(a: string, b: string): boolean {
  const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

export function useLyrics({
  track = '',
  artist = '',
  enabled = true,
  lrclibEnabled = true,
  positionMs = 0,
  durationMs = 0,
  offsetMs = 0,
  autoSync = true,
  roomKey = '',
  musicKey = '',
}: UseLyricsOptions) {
  const active = enabled && lrclibEnabled && Boolean(track || artist);
  const queryKey = `${track}\u0000${artist}`;
  const [data, setData] = useState<LyricsState>(EMPTY_STATE);
  const durationRef = useRef(durationMs);
  durationRef.current = durationMs;

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const cacheKey = cacheKeyOf(artist, track);
    const apply = (next: LyricsState, cache = true) => {
      if (cancelled) return;
      setData(next);
      if (cache) sharedCache.set(cacheKey, { at: Date.now(), state: next });
    };

    // Cache modul: tampil instan sebelum socket menjawab.
    const cached = sharedCache.get(cacheKey);
    if (cached) {
      const ttl = cached.state.status === 'none' || cached.state.status === 'error'
        ? SHARED_MISS_TTL_MS
        : SHARED_TTL_MS;
      if (Date.now() - cached.at <= ttl) {
        setData({ ...cached.state, key: queryKey });
      } else {
        sharedCache.delete(cacheKey);
      }
    }

    const room = roomKey || 'global';
    const socket = io(getSocketUrl(), { transports: ['websocket', 'polling'] });
    let settled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const request = () => {
      socket.emit('lyrics-request', {
        artist,
        track,
        duration: Math.max(0, Math.round((durationRef.current || 0) / 1000)),
        room,
        privateKey: room,
        musicKey,
      });
    };

    const finish = (result: {
      synced: LyricLine[];
      plain: string;
      durationMs?: number;
      source?: LyricsProvider;
      instrumental?: boolean;
    }) => {
      settled = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      const status: LyricsStatus = result.synced.length
        ? 'synced'
        : result.plain
          ? 'plain'
          : result.instrumental
            ? 'none'
            : 'none';
      apply({
        key: queryKey,
        lyrics: result.synced,
        plainLyrics: result.plain,
        status,
        durationMs: result.durationMs || 0,
        source: result.source || 'none',
      });
    };

    socket.on('connect', () => {
      socket.emit('join-room', room);
      request();
    });
    socket.on('lyrics-update', (payload: any) => {
      if (cancelled || !payload) return;
      const payloadTrack = String(payload.track || '');
      const payloadArtist = String(payload.artist || '');
      const byMusicKey = Boolean(musicKey) && String(payload.musicKey || '') === musicKey;
      const byNames = looseMatch(payloadTrack, track) && (!artist || !payloadArtist || looseMatch(payloadArtist, artist));
      if (!byMusicKey && !byNames) return;
      finish(payload);
    });

    // Backend tidak merespons (mati / belum siap) -> fallback langsung ke
    // provider dari browser seperti perilaku lama.
    const runFallback = () => {
      if (cancelled || settled) return;
      settled = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      fetchLyrics(artist, track)
        .then((result) => {
          if (!cancelled) finish(result);
        })
        .catch(() => {
          if (!cancelled) {
            apply({ key: queryKey, lyrics: [], plainLyrics: '', status: 'error', durationMs: 0, source: 'none' });
          }
        });
    };
    fallbackTimer = setTimeout(runFallback, 4000);
    socket.on('connect_error', runFallback);

    if (socket.connected) {
      socket.emit('join-room', room);
      request();
    }

    return () => {
      cancelled = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      socket.disconnect();
    };
    // durationMs sengaja dibaca lewat ref (berubah tiap detik) agar tidak
    // memicu request ulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, artist, track, queryKey, roomKey, musicKey]);

  const ready = data.key === queryKey;
  const rawLyrics = active && ready ? data.lyrics : [];
  const plainLyrics = active && ready ? data.plainLyrics : '';

  // Selaraskan timing provider dengan durasi lagu yang benar-benar diputar.
  const lyrics = useMemo(
    () => alignLyrics(rawLyrics, data.durationMs, durationMs, offsetMs, autoSync),
    [rawLyrics, data.durationMs, durationMs, offsetMs, autoSync],
  );

  const status: LyricsStatus = !active ? 'idle' : ready ? data.status : 'loading';
  const loading = active && !ready;
  const activeIndex = findActiveLyricIndex(lyrics, positionMs);

  return { lyrics, plainLyrics, activeIndex, loading, status, source: data.source };
}
