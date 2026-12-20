'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getSocketUrl } from '../utils/socket';
import {
  alignLyrics,
  fetchLyrics,
  findActiveLyricIndex,
  normalizeLyricsQuery,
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
const SHARED_MISS_TTL_MS = 60 * 1000;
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
  // Saat durasi lagu baru pertama kali diketahui (awalnya 0 sebelum reporter
  // melapor), minta ulang sekali dengan durasi itu: backend bisa memilih versi
  // lirik yang durasinya cocok / mengoreksi cache yang diisi tanpa durasi.
  const hasDuration = durationMs > 0;

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const cacheKey = cacheKeyOf(artist, track);
    const reqNorm = normalizeLyricsQuery(artist, track);
    let bestRank = -1;
    let gotContent = false;
    let retryCount = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackStarted = false;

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
    const rankOf = (r: { synced: LyricLine[]; plain: string }) => (r.synced.length ? 2 : r.plain ? 1 : 0);

    const request = (forceRefresh = false) => {
      socket.emit('lyrics-request', {
        artist,
        track,
        duration: Math.max(0, Math.round((durationRef.current || 0) / 1000)),
        room,
        privateKey: room,
        musicKey,
        ...(forceRefresh ? { forceRefresh: true } : {}),
      });
    };

    const cancelTimers = () => {
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    // Hasil kosong bisa berasal dari gangguan sesaat (timeout/5xx) atau cache
    // miss. Coba lagi dengan forceRefresh supaya lirik yang sebenarnya ada
    // tidak terkunci "tidak terdeteksi" sampai reload.
    const scheduleRetry = () => {
      if (cancelled || retryTimer || gotContent) return;
      const delays = [2500, 6000, 15000];
      if (retryCount >= delays.length) return;
      const delay = delays[retryCount++];
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (cancelled || gotContent) return;
        request(true);
      }, delay);
    };

    const finish = (
      result: {
        synced: LyricLine[];
        plain: string;
        durationMs?: number;
        source?: LyricsProvider;
        instrumental?: boolean;
        unavailable?: boolean;
      },
      opts: { cache?: boolean } = {},
    ) => {
      if (cancelled) return;
      const rank = rankOf(result);
      // Balasan kosong yang datang belakangan (mis. fallback browser lambat)
      // tidak boleh menghapus lirik yang sudah ditemukan; hasil yang lebih
      // lengkap (plain -> synced) tetap boleh menimpa.
      if (rank < bestRank) return;
      bestRank = rank;
      const status: LyricsStatus = rank === 2 ? 'synced' : rank === 1 ? 'plain' : 'none';
      const hasContent = rank > 0;
      if (hasContent) {
        gotContent = true;
        if (retryTimer) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
      }
      // Gangguan sementara jangan disimpan lama di cache modul.
      const cache = opts.cache !== false && (hasContent || !result.unavailable);
      apply({
        key: queryKey,
        lyrics: result.synced,
        plainLyrics: result.plain,
        status,
        durationMs: result.durationMs || 0,
        source: result.source || 'none',
      }, cache);
      if (!hasContent) scheduleRetry();
    };

    const matchesPayload = (payload: any): boolean => {
      if (musicKey && String(payload.musicKey || '') === musicKey) return true;
      const payloadTrack = String(payload.track || '');
      const payloadArtist = String(payload.artist || '');
      const byNames =
        looseMatch(payloadTrack, track) &&
        (!artist || !payloadArtist || looseMatch(payloadArtist, artist));
      if (byNames) return true;
      // Nama dari backend sudah dinormalisasi; bandingkan versi normalisasi
      // agar judul dengan suffix/artis "feat." tetap cocok.
      const payNorm = normalizeLyricsQuery(payloadArtist, payloadTrack);
      return (
        looseMatch(payNorm.track, reqNorm.track) &&
        (!reqNorm.artist || !payNorm.artist || looseMatch(payNorm.artist, reqNorm.artist))
      );
    };

    socket.on('connect', () => {
      socket.emit('join-room', room);
      request();
    });
    socket.on('lyrics-update', (payload: any) => {
      if (cancelled || !payload) return;
      if (!matchesPayload(payload)) return;
      finish(payload);
    });

    // Backend tidak merespons (mati / lambat) -> fallback langsung ke
    // provider dari browser seperti perilaku lama. Balasan backend yang
    // datang belakangan tetap diterima dan bisa menggantikan hasil fallback.
    const runFallback = () => {
      if (cancelled || fallbackStarted) return;
      fallbackStarted = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      fetchLyrics(artist, track, Math.max(0, Math.round((durationRef.current || 0) / 1000)))
        .then((result) => {
          if (cancelled) return;
          const rank = rankOf(result);
          finish({ ...result }, { cache: rank > 0 });
        })
        .catch(() => {
          if (!cancelled) scheduleRetry();
        });
    };
    fallbackTimer = setTimeout(runFallback, 6500);
    socket.on('connect_error', runFallback);

    if (socket.connected) {
      socket.emit('join-room', room);
      request();
    }

    return () => {
      cancelled = true;
      cancelTimers();
      socket.disconnect();
    };
    // durationMs dibaca lewat ref (berubah tiap laporan) agar tidak memicu
    // request ulang; hanya transisi belum-tahu → sudah-tahu (hasDuration) yang
    // memicu satu request tambahan dengan durasi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, artist, track, queryKey, roomKey, musicKey, hasDuration]);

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
