'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Play, Pause, SkipForward, SkipBack, Trash2, Plus, Music, GripVertical, ChevronUp, ChevronDown, Heart, ExternalLink, Loader2, Ban, Search, X, History, Link2, Volume2, VolumeX } from 'lucide-react';
import { getSocketUrl } from '../../widgets/_shared/utils/socket';
import { useLikedSongs } from '@/app/hooks/useLikedSongs';
import { useSongBlacklist } from '@/app/hooks/useSongBlacklist';
import { useSongHistory } from '@/app/hooks/useSongHistory';
import { parseYouTubeVideoId, isAudioUrl, type LikedSong } from '@/app/lib/likedSongs';
import { cleanText } from '../../widgets/_shared/utils/text';
import DockLyricsCard from './DockLyricsCard';

export type SongItem = {
  id: string;
  url: string;
  videoId: string | null;
  kind: 'youtube' | 'audio';
  title: string;
  requestedBy: string;
  platform: string;
  addedAt: number;
  durationMs?: number;
};

export type SongState = {
  room: string;
  queue: SongItem[];
  currentIndex: number;
  isPlaying: boolean;
  position: number;
  duration: number;
  /** Volume output player (0-100) + mute; diatur dari dock/mobile dock. */
  volume?: number;
  muted?: boolean;
  /** true hanya saat player benar-benar memutar (bukan buffering/loading). */
  advancing?: boolean;
  updatedAt: number;
};

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Deteksi apakah isi input adalah URL (YouTube / file audio / link langsung)
// sehingga bisa langsung masuk queue tanpa lewat pencarian YouTube.
function isDirectMediaUrl(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s || /\s/.test(s)) return false;
  if (parseYouTubeVideoId(s) || isAudioUrl(s)) return true;
  if (/^https?:\/\//i.test(s)) return true;
  if (/^(www\.|m\.|music\.|youtu\.be\/|youtube\.com\/|youtube-nocookie\.com\/)/i.test(s)) return true;
  return /^[\w-]+(\.[\w-]+)+\//.test(s);
}

export default function MusicControl({
  getRoom,
}: {
  getRoom: () => string;
}) {
  const [song, setSong] = useState<SongState | null>(null);
  // Satu input gabungan: URL langsung ditambahkan ke queue, teks judul/artis
  // dipakai untuk mencari lagu di YouTube / YouTube Music.
  const [query, setQuery] = useState('');
  const queryRef = useRef('');
  const [searchResults, setSearchResults] = useState<Array<{ videoId: string; title: string; channel: string; thumbnail: string; url: string; artist?: string; album?: string; durationMs?: number }>>([]);
  const [searchSource, setSearchSource] = useState('');
  const [searchWarning, setSearchWarning] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  // Query yang hasilnya sudah diterima (untuk pesan "tidak ketemu").
  const [searchedQuery, setSearchedQuery] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Watchdog klien: bila backend tidak pernah membalas (mis. socket putus),
  // state searching tidak boleh terkunci selamanya.
  const searchWatchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const SEARCH_DEBOUNCE_MS = 600;
  const SEARCH_TIMEOUT_MS = 9000;
  const directUrl = isDirectMediaUrl(query);
  // Filter daftar Liked Songs (judul / channel / catatan).
  const [likedQuery, setLikedQuery] = useState('');
  // Filter riwayat lagu yang sudah diputar.
  const [historyQuery, setHistoryQuery] = useState('');
  // Liked Songs & History bisa di-collapse agar panel Music Control tidak panjang.
  const [likedOpen, setLikedOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Posisi drag slider (seek) - dikirim ke server saat dilepas agar tidak spam.
  const [seekDrag, setSeekDrag] = useState<number | null>(null);
  // Nilai slider volume saat di-drag (optimistic) agar tidak meloncat balik
  // menunggu echo song-update dari server.
  const [volDrag, setVolDrag] = useState<number | null>(null);
  // Sort queue via drag handle / tombol up-down - dikirim ke server (song-control move).
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  // Posisi lokal: server hanya update bila display player terbuka,
  // jadi dock menghitung sendiri agar highlight lirik tetap jalan.
  const [localPos, setLocalPos] = useState(0);
  const songId = song && song.queue.length > 0 ? song.queue[Math.min(song.currentIndex, song.queue.length - 1)].id : null;

  useEffect(() => {
    setLocalPos(song?.position || 0);
  }, [song?.position, songId]);

  useEffect(() => {
    if (!song?.isPlaying) return;
    const id = setInterval(() => {
      // Saat YouTube masih loading/buffering (advancing=false) jangan majukan
      // posisi lokal: seekbar & lirik Dock ikut menunggu lagu benar-benar bunyi.
      if (song.advancing === false) return;
      setLocalPos((p) => p + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [song?.isPlaying, song?.advancing, songId]);

  const advancingNow = Boolean(song?.isPlaying) && song?.advancing !== false;
  const effPos = advancingNow ? Math.max(song?.position || 0, localPos) : song?.position || 0;
  const socketRef = useRef<Socket | null>(null);

  // Koneksi socket sendiri (jangan nebeng socket dock) - dijamin ada
  // sehingga refresh dock tidak pernah kehilangan queue.
  // Filter by room: backend broadcast global, jadi abaikan update milik room lain.
  const room = getRoom();
  // Liked Songs per private key (RPC) atau per akun login (RLS).
  const {
    songs: likedSongs,
    loading: likedLoading,
    saving: likedSaving,
    error: likedError,
    addLiked,
    removeLiked,
    findLiked,
  } = useLikedSongs(room);
  const {
    saving: blacklistSaving,
    error: blacklistError,
    addBlacklisted,
    removeBlacklisted,
    findBlacklisted,
    isBlacklisted,
  } = useSongBlacklist(room);
  const {
    items: history,
    loading: historyLoading,
    saving: historySaving,
    error: historyError,
    refresh: refreshHistory,
    removeEntry: removeHistoryEntry,
    clearHistory,
  } = useSongHistory(room);
  const clearSearchWatchdog = () => {
    if (searchWatchdog.current) {
      clearTimeout(searchWatchdog.current);
      searchWatchdog.current = null;
    }
  };
  const armSearchWatchdog = () => {
    clearSearchWatchdog();
    searchWatchdog.current = setTimeout(() => {
      searchWatchdog.current = null;
      const currentQuery = queryRef.current.trim();
      if (!currentQuery || isDirectMediaUrl(currentQuery)) return;
      setSearching(false);
      setSearchResults([]);
      setSearchSource('');
      setSearchWarning('Pencarian terlalu lama - coba lagi atau pakai link langsung.');
      setSearchedQuery(currentQuery);
    }, SEARCH_TIMEOUT_MS);
  };

  useEffect(() => {
    const s = io(getSocketUrl(), { transports: ['websocket', 'polling'] });
    socketRef.current = s;
    const onUpdate = (st: SongState & { room?: string }) => {
      if (st && st.room && st.room !== room) return;
      setSong(st);
    };
    s.on('song-update', onUpdate);
    const onSearchResult = (res: { q?: string; results?: Array<{ videoId: string; title: string; channel: string; thumbnail: string; url: string; artist?: string; album?: string; durationMs?: number }>; source?: string; warning?: string }) => {
      const q = String(res?.q || '').trim();
      const currentQ = queryRef.current.trim();
      // Abaikan hasil pencarian lama bila isi input sudah berubah (mis. user
      // sudah mengganti teks dengan URL yang langsung ditambahkan).
      if (q && q !== currentQ) return;
      clearSearchWatchdog();
      setSearching(false);
      setSearchResults(Array.isArray(res?.results) ? res.results : []);
      setSearchSource(String(res?.source || ''));
      setSearchWarning(typeof res?.warning === 'string' ? res.warning : null);
      setSearchedQuery(currentQ);
    };
    s.on('song-search-result', onSearchResult);
    s.on('connect', () => {
      s.emit('join-room', room);
      s.emit('song-get', { privateKey: room });
    });
    // room bisa berubah setelah privateKey terverifikasi - sinkron ulang
    if (s.connected) {
      s.emit('join-room', room);
      s.emit('song-get', { privateKey: room });
    }
    return () => {
      s.off('song-update', onUpdate);
      s.off('song-search-result', onSearchResult);
      if (searchTimer.current) clearTimeout(searchTimer.current);
      if (searchWatchdog.current) clearTimeout(searchWatchdog.current);
      s.disconnect();
      socketRef.current = null;
    };
  }, [room]);

  const getSocket = () => socketRef.current;

  const current = song && song.queue.length > 0 ? song.queue[Math.min(song.currentIndex, song.queue.length - 1)] : null;
  const currentLiked = current ? findLiked(current.url) : undefined;
  const currentBlocked = current ? findBlacklisted(current.url, current.videoId) : undefined;
  // Filter Liked Songs tanpa mengubah urutan asli.
  const filteredLikedSongs = useMemo(() => {
    const q = likedQuery.trim().toLowerCase();
    if (!q) return likedSongs;
    return likedSongs.filter((item) =>
      `${item.title} ${item.channel} ${item.note}`.toLowerCase().includes(q),
    );
  }, [likedSongs, likedQuery]);
  // Filter riwayat lagu.
  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter((item) =>
      `${item.title} ${item.channel} ${item.requestedBy}`.toLowerCase().includes(q),
    );
  }, [history, historyQuery]);

  // Server mencatat riwayat saat lagu berganti - tarik ulang tanpa spinner.
  // Delay kecil supaya RPC pencatatan di backend selesai dulu.
  useEffect(() => {
    const timer = setTimeout(() => void refreshHistory({ silent: true }), 1200);
    return () => clearTimeout(timer);
  }, [songId, refreshHistory]);

  const control = (action: string, extra: Record<string, unknown> = {}) => {
    const s = getSocket();
    if (!s) return;
    s.emit('song-control', { privateKey: getRoom(), action, ...extra });
  };

  // Pindah posisi queue (sort). Server menyesuaikan currentIndex by id.
  const moveSong = (from: number, to: number) => {
    const len = song?.queue.length || 0;
    if (from === to || from < 0 || to < 0 || from >= len || to >= len) return;
    control('move', { from, to });
  };

  const handleAdd = () => {
    const url = queryRef.current.trim();
    if (!url || !isDirectMediaUrl(url)) return;
    const s = getSocket();
    if (!s) return;
    let who = 'dock';
    try {
      const raw = localStorage.getItem('obs-login');
      const email = raw ? JSON.parse(raw).email : '';
      if (email) who = String(email).split('@')[0];
    } catch {}
    // URL langsung masuk queue tanpa lewat pencarian YouTube.
    s.emit('song-add', { privateKey: getRoom(), url, requestedBy: who, platform: 'dock' });
    if (searchTimer.current) {
      clearTimeout(searchTimer.current);
      searchTimer.current = null;
    }
    clearSearchWatchdog();
    queryRef.current = '';
    setQuery('');
    setSearchResults([]);
    setSearchSource('');
    setSearchWarning(null);
    setSearching(false);
    setSearchedQuery('');
  };

  const dockWho = () => {
    try {
      const raw = localStorage.getItem('obs-login');
      const email = raw ? JSON.parse(raw).email : '';
      if (email) return String(email).split('@')[0];
    } catch {}
    return 'dock';
  };

  // Input gabungan: URL langsung ditambahkan (tanpa search), teks judul/artis
  // dicari dengan debounce 600ms ke backend (YouTube Music, fallback YouTube).
  const handleQueryChange = (v: string) => {
    queryRef.current = v;
    setQuery(v);
    if (searchTimer.current) {
      clearTimeout(searchTimer.current);
      searchTimer.current = null;
    }
    clearSearchWatchdog();
    const cleaned = v.trim();
    setSearchedQuery('');
    setSearchWarning(null);
    if (!cleaned || isDirectMediaUrl(cleaned)) {
      setSearchResults([]);
      setSearchSource('');
      setSearching(false);
      return;
    }
    setSearchResults([]);
    setSearchSource('');
    setSearching(true);
    searchTimer.current = setTimeout(() => {
      searchTimer.current = null;
      const currentQuery = queryRef.current.trim();
      // Pastikan input masih berupa teks yang sama (belum berubah jadi URL/kosong).
      if (!currentQuery || currentQuery !== cleaned || isDirectMediaUrl(currentQuery)) return;
      const s = getSocket();
      if (!s) {
        setSearching(false);
        setSearchWarning('Belum terhubung ke backend - coba lagi.');
        return;
      }
      s.emit('song-search', { q: currentQuery, maxResults: 6 });
      armSearchWatchdog();
    }, SEARCH_DEBOUNCE_MS);
  };

  const handleSearchSubmit = () => {
    const cleaned = queryRef.current.trim();
    if (!cleaned || isDirectMediaUrl(cleaned)) return;
    if (searchTimer.current) {
      clearTimeout(searchTimer.current);
      searchTimer.current = null;
    }
    clearSearchWatchdog();
    const s = getSocket();
    if (!s) {
      setSearching(false);
      setSearchWarning('Belum terhubung ke backend - coba lagi.');
      return;
    }
    setSearching(true);
    setSearchedQuery('');
    setSearchWarning(null);
    s.emit('song-search', { q: cleaned, maxResults: 6 });
    armSearchWatchdog();
  };

  const handlePickResult = (r: { videoId: string; title: string; channel: string; thumbnail: string; url: string; durationMs?: number }) => {
    const s = getSocket();
    if (!s) return;
    s.emit('song-add', { privateKey: getRoom(), url: r.url, title: r.title, durationMs: r.durationMs, requestedBy: dockWho(), platform: 'dock' });
    // Jangan reset query pencarian setelah user pilih hasil; biarkan opsi tetap terlihat
    // agar tidak perlu mengetik ulang untuk mencari lagu berikutnya.
    setSearching(false);
  };

  // Like / unlike satu lagu (dipakai now-playing + list Choose Song + History).
  const toggleSongLike = async (item: Pick<SongItem, 'url' | 'videoId' | 'kind' | 'title' | 'requestedBy' | 'platform'>) => {
    if (likedSaving) return;
    const liked = findLiked(item.url);
    if (liked) {
      await removeLiked(liked.id);
      return;
    }
    try {
      await addLiked({
        url: item.url,
        videoId: item.videoId || parseYouTubeVideoId(item.url),
        kind: item.kind,
        title: item.title,
        requestedBy: item.requestedBy,
        platform: item.platform,
      });
    } catch {
      // Pesan error sudah disimpan di likedError oleh hook.
    }
  };

  const toggleCurrentLike = async () => {
    if (!current) return;
    await toggleSongLike(current);
  };

  // Blacklist / unblacklist lagu yang sedang diputar.
  const toggleCurrentBlock = async () => {
    if (!current || blacklistSaving) return;
    if (currentBlocked) {
      await removeBlacklisted(currentBlocked.id);
      return;
    }
    try {
      await addBlacklisted({
        url: current.url,
        videoId: current.videoId || parseYouTubeVideoId(current.url),
        title: current.title,
        reason: 'Diblokir dari dock',
      });
    } catch {
      // Pesan error sudah disimpan di blacklistError oleh hook.
    }
  };

  // Masukkan lagu ke queue room aktif.
  const queueLikedSong = (liked: Pick<LikedSong, 'url' | 'videoId' | 'title'>) => {
    if (isBlacklisted(liked.url, liked.videoId)) return;
    const s = getSocket();
    if (!s) return;
    s.emit('song-add', {
      privateKey: getRoom(),
      url: liked.url,
      title: liked.title,
      requestedBy: dockWho(),
      platform: 'liked',
    });
  };

  const openLikedPage = (tab?: 'history') => {
    const key = getRoom();
    const base = key && key !== 'global' ? `/songs?key=${encodeURIComponent(key)}` : '/songs';
    const href = tab ? `${base}${base.includes('?') ? '&' : '?'}tab=${tab}` : base;
    window.open(href, '_blank', 'noopener,noreferrer');
  };

  const handleClearHistory = async () => {
    if (historySaving) return;
    if (!window.confirm('Hapus semua riwayat lagu? Tindakan ini tidak bisa dibatalkan.')) return;
    await clearHistory();
  };

  const dur = song?.duration || 0;
  // Nilai slider: saat di-drag tampilkan posisi drag, selain itu ikuti server.
  const sliderPos = seekDrag ?? Math.min(effPos, Math.max(dur, 0));
  // Volume output (0-100) + mute tersinkron via server `song-update`.
  const serverVolume = typeof song?.volume === 'number' ? Math.max(0, Math.min(100, Math.round(song.volume))) : 100;
  const volValue = volDrag ?? serverVolume;
  const volSilent = volValue <= 0 || (volDrag === null && Boolean(song?.muted));
  const sendVolume = (v: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(v)));
    setVolDrag(clamped);
    control('volume', { volume: clamped });
  };
  const toggleMute = () => control(volSilent ? 'unmute' : 'mute');
  const commitSeek = () => {
    if (seekDrag === null) return;
    control('seek', { seconds: seekDrag });
    setSeekDrag(null);
  };
  const cmd = (song as (SongState & { settings?: { command?: string } }) | null)?.settings?.command || '!song';
  const lastError = (song as (SongState & { lastError?: string | null }) | null)?.lastError || null;

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto custom-scrollbar pr-2 min-h-0">
      {/* Now playing + kontrol */}
      <div className="stat-card space-y-3">
        <div className="flex items-center gap-2 min-w-0">
          <Music className="w-4 h-4 text-green-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-white font-black text-[12px] truncate">{current ? cleanText(current.title) : 'Belum ada lagu'}</div>
            {current && (
              <div className="text-gray-500 text-[9px] truncate">
                req by {current.requestedBy} • {current.platform}
              </div>
            )}
          </div>
          {current && (
            <button
              onClick={toggleCurrentLike}
              disabled={likedSaving}
              className={`shrink-0 h-7 w-7 grid place-items-center rounded-full border transition-colors ${
                currentLiked
                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                  : 'bg-white/5 border-white/10 text-gray-500 hover:text-rose-400 hover:border-rose-500/30'
              } disabled:opacity-50`}
              title={currentLiked ? 'Hapus dari Liked Songs' : 'Simpan ke Liked Songs'}
            >
              {likedSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Heart className={`w-3.5 h-3.5 ${currentLiked ? 'fill-rose-500' : ''}`} />
              )}
            </button>
          )}
          {current && (
            <button
              onClick={toggleCurrentBlock}
              disabled={blacklistSaving}
              className={`shrink-0 h-7 w-7 grid place-items-center rounded-full border transition-colors ${
                currentBlocked
                  ? 'bg-orange-500/20 border-orange-500/40 text-orange-400'
                  : 'bg-white/5 border-white/10 text-gray-500 hover:text-orange-400 hover:border-orange-500/30'
              } disabled:opacity-50`}
              title={currentBlocked ? 'Hapus dari blacklist' : 'Blacklist lagu ini'}
            >
              {blacklistSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Ban className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          <span className={`text-[9px] font-black uppercase ${song?.isPlaying ? 'text-green-400' : 'text-gray-500'}`}>
            {song?.isPlaying ? 'Play' : 'Stop'}
          </span>
        </div>
        {/* prev / play-pause / next inline + progress */}
        <div className="flex items-center gap-1.5">
          <button
 onClick={() => control('prev')}
 className="w-8 h-8 shrink-0 grid place-items-center rounded-full btn-secondary border "
 title="Sebelumnya"
 >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
 onClick={() => control(song?.isPlaying ? 'pause' : 'play')}
 className="w-8 h-8 shrink-0 grid place-items-center rounded-full btn-primary "
 title={song?.isPlaying ? 'Pause' : 'Play'}
 >
            {song?.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <button
 onClick={() => control('next')}
 className="w-8 h-8 shrink-0 grid place-items-center rounded-full btn-secondary border "
 title="Berikutnya"
 >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <div className="flex-1 min-w-0 mt-3">
            {/* Slider seek - kontrol progress hanya dari dock (desktop/mobile).
                Widget display murni penampil, tidak bisa seek. */}
            <input
              type="range"
              value={sliderPos}
              min={0}
              max={Math.max(dur, 1)}
              step={1}
              disabled={dur <= 0}
              onChange={(e) => setSeekDrag(parseFloat(e.target.value))}
              onPointerUp={commitSeek}
              onKeyUp={commitSeek}
              onBlur={commitSeek}
              className="w-full h-1 appearance-none cursor-pointer accent-green-500 bg-white/10 rounded-full disabled:opacity-40 disabled:cursor-not-allowed"
              title={dur > 0 ? 'Geser untuk seek' : 'Belum ada lagu'}
            />
            <div className="flex justify-between text-[9px] font-mono text-gray-500 mt-1">
              <span>{fmtTime(seekDrag ?? effPos)}</span>
              <span>{fmtTime(dur)}</span>
            </div>
          </div>
        </div>
        {/* Volume output music player (khusus dock & mobile dock). */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleMute}
            className={`shrink-0 h-7 w-7 grid place-items-center rounded-full border transition-colors ${
              volSilent
                ? 'bg-rose-500/15 border-rose-500/35 text-rose-400'
                : 'bg-white/5 border-white/10 text-gray-300 hover:text-white hover:bg-white/10'
            }`}
            title={volSilent ? 'Unmute musik' : 'Mute musik'}
            aria-label={volSilent ? 'Unmute musik' : 'Mute musik'}
            aria-pressed={volSilent}
          >
            {volSilent ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={volValue}
            onChange={(e) => sendVolume(parseFloat(e.target.value))}
            onPointerUp={() => setVolDrag(null)}
            onKeyUp={() => setVolDrag(null)}
            onBlur={() => setVolDrag(null)}
            className="flex-1 h-1 appearance-none cursor-pointer accent-green-500 bg-white/10 rounded-full"
            title={`Volume musik ${volValue}%`}
            aria-label="Volume musik"
          />
          <span className="w-8 text-right text-[9px] font-mono text-gray-500 tabular-nums">{volValue}%</span>
        </div>
        {/* Satu input: URL langsung masuk queue, judul/artis dicari di YouTube */}
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              {directUrl ? (
                <Link2 className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-emerald-400 pointer-events-none" />
              ) : (
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-500 pointer-events-none" />
              )}
              <input
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  if (directUrl) handleAdd();
                  else handleSearchSubmit();
                }}
                placeholder="Paste URL YouTube / MP3, atau ketik judul / artis…"
                className={`w-full h-9 bg-white/5 border rounded-xl pl-8 pr-3 text-[11px] text-white placeholder:text-gray-600 focus:outline-none ${
                  directUrl
                    ? 'border-emerald-400/40 focus:border-emerald-400/70'
                    : 'border-white/10 focus:border-white/20'
                }`}
                aria-label="URL lagu atau judul/artis untuk dicari di YouTube"
              />
            </div>
            {directUrl ? (
              <button
                type="button"
                onClick={handleAdd}
                className="shrink-0 h-9 px-2.5 flex items-center gap-1 rounded-xl btn-primary text-[9px] font-black uppercase"
                title="URL terdeteksi — langsung tambahkan ke queue tanpa pencarian"
              >
                <Plus className="w-4 h-4" /> Tambah
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSearchSubmit}
                disabled={!query.trim() || searching}
                className="shrink-0 h-9 px-2.5 flex items-center gap-1 rounded-xl bg-white/5 border border-white/10 text-[9px] font-black uppercase text-gray-300 hover:text-white hover:bg-white/10 disabled:opacity-40"
                title="Cari lagu di YouTube / YouTube Music"
              >
                {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                Cari
              </button>
            )}
          </div>
          {directUrl ? (
            <div className="text-[9px] font-bold text-emerald-300/80 px-1">
              URL terdeteksi — Enter / Tambah langsung masuk queue tanpa dicari.
            </div>
          ) : (
            <div className="text-[8px] text-gray-600 px-1">
              Judul / artis otomatis dicari di YouTube Music • URL langsung ditambahkan • atau {cmd} di chat
            </div>
          )}
          {searching && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/5 px-2.5 py-1.5">
              <div className="flex gap-1">
                <span className="h-2 w-2 animate-bounce rounded-full bg-emerald-400 [animation-delay:-0.2s]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-emerald-400 [animation-delay:-0.1s]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-emerald-400" />
              </div>
              <span className="text-[9px] font-black uppercase tracking-[0.18em] text-emerald-300/90">Mencari lagu…</span>
            </div>
          )}
          {searchWarning && (
            <div className="text-[9px] font-bold text-yellow-300/90">{searchWarning}</div>
          )}
          {!searching && !directUrl && !!query.trim() && searchedQuery === query.trim() && searchResults.length === 0 && !searchWarning && (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] px-2.5 py-2 text-[9px] text-gray-400">
              Tidak ketemu - coba kata kunci lain atau paste link langsung.
            </div>
          )}
          {!searching && searchSource && searchResults.length > 0 && (
            <div className="flex items-center justify-between text-[8px] font-black uppercase tracking-wider text-gray-500 px-1">
              <span>Hasil pencarian</span>
              <span className="font-mono">
                {searchSource === 'youtube-music' ? 'YouTube Music' : searchSource === 'youtube-api' ? 'YouTube API' : searchSource === 'scrape' ? 'Cadangan' : 'YouTube'}
              </span>
            </div>
          )}
          {searchResults.length > 0 && (
            <div className="space-y-1 max-h-[180px] overflow-y-auto custom-scrollbar">
              {searchResults.map((r) => (
                <button
 key={r.videoId}
 onClick={() => handlePickResult(r)}
 className="w-full flex items-center gap-2 p-1.5 rounded-lg border btn-secondary text-left"
 title="Klik untuk tambah ke queue"
 >
                  {r.thumbnail ? (
                    <img src={r.thumbnail} alt="" className="w-10 h-[22px] rounded object-cover shrink-0" loading="lazy" />
                  ) : null}
                  <span className="flex-1 min-w-0">
                    <span className="block text-[10px] font-bold text-white truncate">{cleanText(r.title)}</span>
                    {(r.channel || r.album || r.durationMs) && (
                      <span className="block text-[8px] text-gray-500 truncate">
                        {[r.channel, r.album, r.durationMs ? `${Math.floor(r.durationMs / 60000)}:${String(Math.floor(r.durationMs / 1000) % 60).padStart(2, '0')}` : ''].filter(Boolean).join(' • ')}
                      </span>
                    )}
                  </span>
                  <Plus className="w-3.5 h-3.5 text-green-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
        {lastError && (
          <div className="text-[10px] font-bold text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5">
            {lastError}
          </div>
        )}
      </div>

      {/* grid 2: lirik + choose song */}
      <div className="grid grid-cols-2 gap-3">
        <DockLyricsCard
          title={current ? cleanText(current.title) : ''}
          durationSec={song?.duration || 0}
          positionSec={song?.position || 0}
          isPlaying={Boolean(song?.isPlaying)}
          advancing={song?.advancing !== false}
          roomKey={room}
          musicKey={current ? `${current.id}:${current.title}` : ''}
          trackKey={current ? current.id : ''}
        />
        <div className="stat-card space-y-2 min-h-[180px]">
          <h4 className="text-gray-500 text-[9px] font-black uppercase">Choose Song ({song?.queue.length || 0})</h4>
          <div className="space-y-1.5 max-h-[220px] overflow-y-auto custom-scrollbar">
            {!song || song.queue.length === 0 ? (
              <div className="text-[10px] text-gray-600 italic">Queue kosong. Ketik !song + URL di chat.</div>
            ) : (
              song.queue.map((q, i) => (
                <div
                  key={q.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(i);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragFrom !== null) moveSong(dragFrom, i);
                    setDragFrom(null);
                    setDragOver(null);
                  }}
                  className={`flex items-center gap-1.5 p-1.5 rounded-lg border cursor-pointer transition-colors ${
                    current && q.id === current.id
                      ? 'bg-green-500/10 border-green-500/30'
                      : 'bg-white/5 border-white/5 hover:bg-white/10'
                  } ${dragOver === i ? 'ring-1 ring-green-400 border-green-400' : ''} ${
                    dragFrom === i ? 'opacity-50' : ''
                  }`}
                  onClick={() => control('choose', { index: i })}
                  title="Klik untuk putar • drag handle / tombol ↑↓ untuk sort"
                >
                  <span
                    draggable
                    onDragStart={(e) => {
                      e.stopPropagation();
                      setDragFrom(i);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      setDragFrom(null);
                      setDragOver(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="shrink-0 p-1 -ml-1 cursor-grab active:cursor-grabbing text-gray-600 hover:text-white touch-none"
                    title="Drag untuk sort"
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </span>
                  <span className={`text-[9px] font-mono w-4 shrink-0 ${current && q.id === current.id ? 'text-green-400' : 'text-gray-600'}`}>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-[10px] font-bold text-white truncate">{cleanText(q.title)}</div>
                    <div className="text-[8px] text-gray-500 truncate">{q.requestedBy}</div>
                  </div>
                  <span className="shrink-0 flex flex-col" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => moveSong(i, i - 1)}
                      disabled={i === 0}
                      className="p-0.5 text-gray-600 hover:text-white disabled:opacity-20 disabled:cursor-not-allowed"
                      title="Naik"
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => moveSong(i, i + 1)}
                      disabled={song !== null && i >= song.queue.length - 1}
                      className="p-0.5 text-gray-600 hover:text-white disabled:opacity-20 disabled:cursor-not-allowed"
                      title="Turun"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </span>
                  {(() => {
                    const isLiked = !!findLiked(q.url);
                    return (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleSongLike(q);
                        }}
                        disabled={likedSaving}
                        className={`shrink-0 p-1 transition-colors disabled:opacity-40 ${
                          isLiked ? 'text-rose-400 hover:text-rose-300' : 'text-gray-600 hover:text-rose-400'
                        }`}
                        title={isLiked ? 'Hapus dari Liked Songs' : 'Masukkan ke Liked Songs'}
                      >
                        <Heart className={`w-3 h-3 ${isLiked ? 'fill-rose-500' : ''}`} />
                      </button>
                    );
                  })()}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      control('remove', { index: i });
                    }}
                    className="shrink-0 p-1 text-gray-600 hover:text-red-400"
                    title="Hapus"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Liked Songs - simpan ke Supabase, bisa langsung masuk queue. */}
      <div className="stat-card space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setLikedOpen((v) => !v)}
            className="flex items-center gap-1.5 text-gray-500 hover:text-white text-[9px] font-black uppercase transition-colors"
            title={likedOpen ? 'Tutup Liked Songs' : 'Buka Liked Songs'}
            aria-expanded={likedOpen}
          >
            <ChevronDown className={`w-3 h-3 transition-transform ${likedOpen ? '' : '-rotate-90'}`} />
            <Heart className="w-3 h-3 text-rose-400" /> Liked Songs ({likedSongs.length})
            {likedLoading && likedSongs.length === 0 && <Loader2 className="w-2.5 h-2.5 animate-spin text-gray-500" />}
          </button>
          <button
            onClick={() => openLikedPage()}
            className="flex items-center gap-1 text-[9px] font-black uppercase text-green-400 hover:text-green-300"
            title="Buka halaman Liked Songs"
          >
            Buka page <ExternalLink className="w-3 h-3" />
          </button>
        </div>
        {likedError && (
          <div className="text-[9px] font-bold text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5">
            {likedError}
          </div>
        )}
        {blacklistError && (
          <div className="text-[9px] font-bold text-orange-300 bg-orange-500/10 border border-orange-500/20 rounded-lg px-2.5 py-1.5">
            {blacklistError}
          </div>
        )}
        {likedOpen && (
          <>
        {likedSongs.length > 0 && (
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-500 pointer-events-none" />
            <input
              value={likedQuery}
              onChange={(e) => setLikedQuery(e.target.value)}
              placeholder="Cari liked songs…"
              className="w-full h-8 pl-8 pr-7 bg-white/5 border border-white/10 rounded-lg text-[10px] text-white placeholder:text-gray-600 focus:outline-none focus:border-white/20"
            />
            {likedQuery && (
              <button
                onClick={() => setLikedQuery('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-gray-500 hover:text-white"
                title="Bersihkan pencarian"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
        {likedLoading && likedSongs.length === 0 ? (
          <div className="text-[10px] text-gray-600 italic">Memuat liked songs…</div>
        ) : likedSongs.length === 0 ? (
          <div className="text-[10px] text-gray-600 italic">
            Belum ada lagu. Tekan hati pada lagu yang sedang diputar untuk menyimpannya.
          </div>
        ) : filteredLikedSongs.length === 0 ? (
          <div className="text-[10px] text-gray-600 italic">
            Tidak ada liked song yang cocok dengan “{likedQuery.trim()}”.
          </div>
        ) : (
          <div className="space-y-1 max-h-[190px] overflow-y-auto custom-scrollbar">
            {filteredLikedSongs.map((liked) => {
              const isNowPlaying = !!currentLiked && currentLiked.id === liked.id;
              const blocked = isBlacklisted(liked.url, liked.videoId);
              return (
                <div
                  key={liked.id}
                  className={`flex items-center gap-2 p-1.5 rounded-lg border ${
                    isNowPlaying
                      ? 'bg-rose-500/10 border-rose-500/25'
                      : blocked
                        ? 'bg-orange-500/5 border-orange-500/15'
                        : 'bg-white/5 border-white/5 hover:bg-white/10'
                  }`}
                >
                  {liked.thumbnail ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={liked.thumbnail} alt="" className="w-9 h-9 rounded object-cover shrink-0" loading="lazy" />
                  ) : (
                    <span className="w-9 h-9 rounded bg-white/5 grid place-items-center shrink-0">
                      <Music className="w-3.5 h-3.5 text-gray-500" />
                    </span>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-[10px] font-bold text-white truncate">{cleanText(liked.title)}</div>
                    <div className={`text-[8px] truncate ${blocked ? 'text-orange-300/80' : 'text-gray-500'}`}>
                      {blocked ? 'Diblokir — unblock dulu' : liked.channel || (liked.kind === 'audio' ? 'Audio' : 'YouTube')}
                    </div>
                  </div>
                  <button
                    onClick={() => queueLikedSong(liked)}
                    disabled={blocked}
                    className="shrink-0 p-1 text-gray-500 hover:text-green-400 disabled:opacity-30 disabled:hover:text-gray-500"
                    title={blocked ? 'Lagu ada di blacklist' : 'Tambah ke queue'}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => removeLiked(liked.id)}
                    disabled={likedSaving}
                    className="shrink-0 p-1 text-rose-400 hover:text-rose-300 disabled:opacity-40"
                    title="Hapus dari Liked Songs"
                  >
                    <Heart className="w-3 h-3 fill-rose-500" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
          </>
        )}
      </div>

      {/* History - lagu yang sudah diputar. Satu URL = satu baris (tidak dobel). */}
      <div className="stat-card space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            className="flex items-center gap-1.5 text-gray-500 hover:text-white text-[9px] font-black uppercase transition-colors"
            title={historyOpen ? 'Tutup History' : 'Buka History'}
            aria-expanded={historyOpen}
          >
            <ChevronDown className={`w-3 h-3 transition-transform ${historyOpen ? '' : '-rotate-90'}`} />
            <History className="w-3 h-3 text-cyan-400" /> History ({history.length})
            {historyLoading && history.length === 0 && <Loader2 className="w-2.5 h-2.5 animate-spin text-gray-500" />}
          </button>
          <div className="flex items-center gap-2">
            {history.length > 0 && (
              <button
                onClick={() => void handleClearHistory()}
                disabled={historySaving}
                className="text-[8px] font-black uppercase text-gray-500 hover:text-red-400 disabled:opacity-40"
                title="Hapus semua riwayat"
              >
                Hapus
              </button>
            )}
            <button
              onClick={() => openLikedPage('history')}
              className="flex items-center gap-1 text-[9px] font-black uppercase text-green-400 hover:text-green-300"
              title="Buka halaman riwayat lagu"
            >
              Buka page <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
        {historyError && (
          <div className="text-[9px] font-bold text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5">
            {historyError}
          </div>
        )}
        {historyOpen && (
          <>
        {history.length > 0 && (
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-500 pointer-events-none" />
            <input
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Cari history lagu…"
              className="w-full h-8 pl-8 pr-7 bg-white/5 border border-white/10 rounded-lg text-[10px] text-white placeholder:text-gray-600 focus:outline-none focus:border-white/20"
            />
            {historyQuery && (
              <button
                onClick={() => setHistoryQuery('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-gray-500 hover:text-white"
                title="Bersihkan pencarian"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
        {historyLoading && history.length === 0 ? (
          <div className="text-[10px] text-gray-600 italic">Memuat riwayat lagu…</div>
        ) : history.length === 0 ? (
          <div className="text-[10px] text-gray-600 italic">
            Belum ada lagu yang diputar. Riwayat terisi otomatis saat lagu mulai main.
          </div>
        ) : filteredHistory.length === 0 ? (
          <div className="text-[10px] text-gray-600 italic">
            Tidak ada riwayat yang cocok dengan “{historyQuery.trim()}”.
          </div>
        ) : (
          <div className="space-y-1 max-h-[190px] overflow-y-auto custom-scrollbar">
            {filteredHistory.map((item) => {
              const blocked = isBlacklisted(item.url, item.videoId);
              const isLiked = !!findLiked(item.url);
              return (
                <div
                  key={item.id}
                  className={`flex items-center gap-2 p-1.5 rounded-lg border ${
                    blocked ? 'bg-orange-500/5 border-orange-500/15' : 'bg-white/5 border-white/5 hover:bg-white/10'
                  }`}
                  title={new Date(item.playedAt).toLocaleString('id-ID')}
                >
                  {item.thumbnail ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={item.thumbnail} alt="" className="w-9 h-9 rounded object-cover shrink-0" loading="lazy" />
                  ) : (
                    <span className="w-9 h-9 rounded bg-white/5 grid place-items-center shrink-0">
                      <Music className="w-3.5 h-3.5 text-gray-500" />
                    </span>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-[10px] font-bold text-white truncate">{cleanText(item.title) || item.url}</div>
                    <div className={`text-[8px] truncate ${blocked ? 'text-orange-300/80' : 'text-gray-500'}`}>
                      {blocked
                        ? 'Diblokir — unblock dulu'
                        : `${item.playCount || 1}× diputar${item.channel ? ` • ${item.channel}` : ''}`}
                    </div>
                  </div>
                  <button
                    onClick={() => queueLikedSong(item)}
                    disabled={blocked}
                    className="shrink-0 p-1 text-gray-500 hover:text-green-400 disabled:opacity-30 disabled:hover:text-gray-500"
                    title={blocked ? 'Lagu ada di blacklist' : 'Tambah ke queue'}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => void toggleSongLike(item)}
                    disabled={likedSaving}
                    className={`shrink-0 p-1 disabled:opacity-40 ${
                      isLiked ? 'text-rose-400 hover:text-rose-300' : 'text-gray-500 hover:text-rose-400'
                    }`}
                    title={isLiked ? 'Hapus dari Liked Songs' : 'Like lagu ini'}
                  >
                    <Heart className={`w-3 h-3 ${isLiked ? 'fill-rose-500' : ''}`} />
                  </button>
                  <button
                    onClick={() => void removeHistoryEntry(item.id)}
                    disabled={historySaving}
                    className="shrink-0 p-1 text-gray-600 hover:text-red-400 disabled:opacity-40"
                    title="Hapus dari riwayat"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}
