'use client';
import { useEffect, useState, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { io, type Socket } from 'socket.io-client';
import { getPositionStyle } from '../../_shared/constants/positions';
import { AutoScale } from '../../_shared/components/AutoScale';
import { parseBrutalistParams } from '../../_shared/constants/brutalist';
import { getStringParam as getStringParamShared } from '../../_shared/utils/url';
import { getSocketUrl } from '../../_shared/utils/socket';
import { useLyrics } from '../../_shared/hooks/useLyrics';
import { useLyricsSettings } from '../../_shared/hooks/useLyricsSettings';
import { findActiveLyricIndex, parseLRC, splitArtistTrack } from '../../_shared/utils/lyrics';
import { cleanText } from '../../_shared/utils/text';
import StandardTheme from '../themes/Standard';
import MatteTheme from '../themes/Matte';
import MatteDarkTheme from '../themes/MatteDark';
import CompactTheme from '../themes/Compact';
import CompactInvertedTheme from '../themes/CompactInverted';
import SimpleTheme from '../themes/Simple';
import ClassicTheme from '../themes/Classic';
import CardTheme from '../themes/Card';
import AlbumArtTheme from '../themes/AlbumArt';
import VinylTheme from '../themes/Vinyl';
import ColorPaletteTheme from '../themes/ColorPalette';
import PlainTheme from '../themes/Plain';
import BrutalistTheme from '../themes/Brutalist';
import AppleWipeTheme from '../themes/AppleWipe';
import RetroCartoonTheme from '../themes/RetroCartoon';
import KineticScenesTheme from '../themes/KineticScenes';
import RansomCollageTheme from '../themes/RansomCollage';
import ComicInkSlashTheme from '../themes/ComicInkSlash';
import HumankindInkTheme from '../themes/HumankindInk';
import BadMannersTheme from '../themes/BadManners';
import type { AccentPalette, LyricLine } from '../themes/types';

const PlaybackStatus = {
  CLOSED: 0, OPENED: 1, CHANGING: 2, STOPPED: 3, PLAYING: 4, PAUSED: 5
} as const;

type MusicSong = {
  id: string;
  url: string;
  videoId?: string | null;
  kind?: string;
  title: string;
  requestedBy?: string;
  platform?: string;
  addedAt?: number;
};

type MusicSongUpdate = {
  room?: string;
  queue?: MusicSong[];
  currentIndex?: number;
  isPlaying?: boolean;
  position?: number;
  duration?: number;
  updatedAt?: number;
  /** true hanya saat player benar-benar memutar (bukan loading/buffering). */
  advancing?: boolean;
  /** Nomor urut perintah lompat posisi (seek/ganti lagu) dari server. */
  seekSeq?: number;
};

const vibrantDefaults: AccentPalette = {
  Vibrant: '#FE2C55', Muted: '#6b7280', DarkVibrant: '#1d1d1d', DarkMuted: '#111827', LightVibrant: '#FE2C55', LightMuted: '#e5e7eb'
};

function getIntParam(params: URLSearchParams, key: string, fallback: number): number {
  const v = params.get(key); if (v === null || v === '') return fallback; const n = parseInt(v, 10); return isNaN(n) ? fallback : n;
}
function getBoolParam(params: URLSearchParams, key: string, fallback: boolean): boolean {
  const v = params.get(key); if (v === null) return fallback; return v === 'true' || v === '1';
}
function msToTime(ms: number): string {
  if (!ms || ms < 0) return '0:00';
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60); const s = totalSec % 60;
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}:${String(m % 60).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  return `${m}:${String(s).padStart(2,'0')}`;
}

async function getVibrantPalette(src: string): Promise<AccentPalette> {
  if (!src || src.includes('placeholder.com') || src === './images/placeholder.png') return vibrantDefaults;
  try {
    const mod: any = await import('node-vibrant');
    const Vibrant = mod.Vibrant || mod.default;
    const builder = Vibrant.from(src);
    if (builder.maxDimension) builder.maxDimension(200);
    const palette = await builder.getPalette();
    const pick = (k: string, fallback: string) => palette[k]?.hex || fallback;
    return {
      Vibrant: pick('Vibrant', vibrantDefaults.Vibrant),
      Muted: pick('Muted', vibrantDefaults.Muted),
      DarkVibrant: pick('DarkVibrant', vibrantDefaults.DarkVibrant),
      DarkMuted: pick('DarkMuted', vibrantDefaults.DarkMuted),
      LightVibrant: pick('LightVibrant', vibrantDefaults.LightVibrant),
      LightMuted: pick('LightMuted', vibrantDefaults.LightMuted),
    };
  } catch { return vibrantDefaults; }
}

function LyricsDisplayInner() {
  const searchParams = useSearchParams();
  const params = new URLSearchParams(searchParams.toString());

  const theme = params.get('theme') || 'standard';
  const font = params.get('font') || 'Outfit';
  const fontSize = getIntParam(params, 'fontSize', 20);
  const maxWidth = getIntParam(params, 'maxWidth', 560);
  const verticalAlignment = params.get('verticalAlignment') || 'align-to-center';
  const textAlignment = params.get('textAlignment') || 'left';
  const useCustomColors = getBoolParam(params, 'useCustomColors', false);
  const color1 = params.get('color1') || '#ffffff';
  const color2 = params.get('color2') || '#1d1d1d';
  const autoHide = getBoolParam(params, 'autoHide', false);
  const showWhilePaused = getBoolParam(params, 'showWhilePaused', true);
  const includedApplications = params.get('includedApplications') || '';
  const excludedApplications = params.get('excludedApplications') || '';
  const showAlbumArt = getBoolParam(params, 'showAlbumArt', true);
  const showProgressBar = getBoolParam(params, 'showProgressBar', true);
  const swapArtistTrack = getBoolParam(params, 'swapArtistTrack', false);
  const showPrimary = getBoolParam(params, 'showPrimary', true);
  const showSecondary = getBoolParam(params, 'showSecondary', true);
  const displayDuration = getIntParam(params, 'displayDuration', 5);
  const showAnimation = params.get('showAnimation') || 'slide-in-from-bottom';
  const hideAnimation = params.get('hideAnimation') || 'slide-out-bottom';
  const smtcBridgeAddress = params.get('smtcBridgeAddress') || '127.0.0.1';
  const smtcBridgePort = params.get('smtcBridgePort') || '5000';
  const obsMode = params.get('obs') === '1';
  const simulate = params.get('simulate') === '1' || params.get('preview') === '1';
  const pos = getStringParamShared(params, 'pos', 'center');
  const posStyle = getPositionStyle(pos);
  // lyrics specific
  const showLyrics = getBoolParam(params, 'showLyrics', true);
  const lyricsAlign = params.get('lyricsAlign') || textAlignment;
  const lyricsFontSize = getIntParam(params, 'lyricsFontSize', 16);
  const maxLyricsLines = getIntParam(params, 'maxLyricsLines', 3);
  const lrclibEnabled = getBoolParam(params, 'lrclibEnabled', true);
  // Selaraskan timing lirik dengan durasi lagu. `lyricsOffset` dalam detik
  // (positif = lirik lebih telat) untuk koreksi manual.
  const lyricsAutoSync = getBoolParam(params, 'lyricsAutoSync', true);
  const urlLyricsOffsetSec = parseFloat(params.get('lyricsOffset') || '0') || 0;
  const lyricsAltAlign = getBoolParam(params, 'lyricsAltAlign', true);
  const lyricsKaraoke = getBoolParam(params, 'lyricsKaraoke', true);
  const lyricsBlur = getBoolParam(params, 'lyricsBlur', true);
  const lyricsGlow = getBoolParam(params, 'lyricsGlow', true);
  const useLyricsTextColor = getBoolParam(params, 'useLyricsTextColor', false);
  const lyricsTextColor = useLyricsTextColor ? (params.get('lyricsTextColor') || '#ffffff') : '';
  // smtc = Media Player / any SMTC source; music = Song Request room via socket;
  // auto = pakai Music Request selama ada lagu di antreean, fallback ke SMTC.
  const sourceParam = params.get('source');
  const source: 'smtc' | 'music' | 'auto' =
    sourceParam === 'music' ? 'music' : sourceParam === 'auto' ? 'auto' : 'smtc';
  // Music Request room follows this widget's private key. No global-room fallback.
  const musicRoomKey = getStringParamShared(params, 'key', getStringParamShared(params, 'privateKey', ''));
  // Offset live dari Music Control (Dock): begitu ada pengaturan tersimpan,
  // nilainya menggantikan `lyricsOffset` URL dan langsung berubah realtime
  // tanpa reload saat slider/ tombol offset di Dock digeser.
  const { offset: liveLyricsOffset } = useLyricsSettings({ roomKey: musicRoomKey });
  const lyricsOffsetMs = Math.round((liveLyricsOffset ?? urlLyricsOffsetSec) * 1000);
  const brutalist = parseBrutalistParams((k) => params.get(k));
  // Retro Cartoon kinetic lyric
  const retroFont = params.get('retroFont') || 'Lilita One';
  const retroSpeed = getIntParam(params, 'retroSpeed', 180);
  const retroBob = getIntParam(params, 'retroBob', 100);
  const retroSway = getIntParam(params, 'retroSway', 100);
  const retroSparkles = getBoolParam(params, 'retroSparkles', true);
  const retroBackdrop = params.get('retroBackdrop') || 'none';
  const retroTextColor = params.get('retroTextColor') || '#FBFAF5';
  const retroOutlineColor = params.get('retroOutlineColor') || '#2B231D';
  const retroUppercase = getBoolParam(params, 'retroUppercase', true);
  const retroCharSplit = getBoolParam(params, 'retroCharSplit', true);
  // 2D Motion Graphics kinetic scenes
  const kineticFont = params.get('kineticFont') || 'Bowlby One SC';
  const kineticSpeed = getIntParam(params, 'kineticSpeed', 100);
  const kineticPalette = params.get('kineticPalette') || 'auto';
  const kineticScene = params.get('kineticScene') || 'auto';
  const kineticBrush = getBoolParam(params, 'kineticBrush', true);
  const kineticUppercase = getBoolParam(params, 'kineticUppercase', true);
  const kineticTextColor = params.get('kineticTextColor') || '#ffffff';
  const kineticAccentColor = params.get('kineticAccentColor') || '#ffd000';
  // Ransom Note Collage
  const ransomStagger = getIntParam(params, 'ransomStagger', 28);
  const ransomBackdrop = params.get('ransomBackdrop') || 'none';
  const ransomBrutalism = getBoolParam(params, 'ransomBrutalism', false);
  const ransomGrunge = getBoolParam(params, 'ransomGrunge', true);
  const ransomStickers = getBoolParam(params, 'ransomStickers', true);
  const ransomUppercase = getBoolParam(params, 'ransomUppercase', false);
  // Comic Ink-Slash
  const comicStagger = getIntParam(params, 'comicStagger', 26);
  const comicAnim = params.get('comicAnim') || 'random';
  const comicFont = params.get('comicFont') || 'comic';
  const comicBackdrop = params.get('comicBackdrop') || 'none';
  const comicSlash = getBoolParam(params, 'comicSlash', true);
  const comicTagline = getBoolParam(params, 'comicTagline', true);
  // HumanKind Ink Illustration
  const inkStagger = getIntParam(params, 'inkStagger', 35);
  const inkAnim = params.get('inkAnim') || 'random';
  const inkBackdrop = params.get('inkBackdrop') || 'none';
  const inkMascots = getBoolParam(params, 'inkMascots', true);
  const inkCaption = getBoolParam(params, 'inkCaption', true);
  // Bad Manners - Street Graffiti
  const badBackdrop = params.get('badBackdrop') || 'none';
  const badSpeed = getIntParam(params, 'badSpeed', 100);
  const badDecor = getBoolParam(params, 'badDecor', true);
  const badNext = getBoolParam(params, 'badNext', true);
  const badUppercase = getBoolParam(params, 'badUppercase', true);
  const badTextColor = params.get('badTextColor') || 'auto';
  const badAccentColor = params.get('badAccentColor') || '#ccff00';

  const PLACEHOLDER = 'https://via.placeholder.com/300/1d1d1d/ffffff?text=%E2%99%AA';
  const [track, setTrack] = useState('');
  const [artist, setArtist] = useState('');
  const [art, setArt] = useState<string>(PLACEHOLDER);
  const [bgArt, setBgArt] = useState<string>(PLACEHOLDER);
  const [palette, setPalette] = useState<AccentPalette>(vibrantDefaults);
  const [visible, setVisible] = useState(true);
  const [animClass, setAnimClass] = useState<string>(showAnimation);
  const [playbackStatus, setPlaybackStatus] = useState<number>(PlaybackStatus.PLAYING);
  const [timeline, setTimeline] = useState<{
    Position: number;
    EndTime: number;
    LastUpdatedTime: string;
    Running?: boolean;
  } | null>(null);
  const [currentPos, setCurrentPos] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [isPausedOverlay, setIsPausedOverlay] = useState(false);
  // Raw metadata for LRCLIB. Kept separate from the displayed track/artist so
  // swapArtistTrack only changes labels, not the lyrics query.
  const [songTitle, setSongTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
  const [demoLyrics, setDemoLyrics] = useState<LyricLine[]>([]);
  const [musicConnected, setMusicConnected] = useState(false);
  const [musicKey, setMusicKey] = useState('');

  const currentSongKeyRef = useRef<string>('');
  const musicSongKeyRef = useRef<string>('');
  const musicPlayingRef = useRef(false);
  // Mode source=auto: true selama Music Request punya lagu aktif di antrean.
  const musicHasSongRef = useRef(false);
  // True setelah Music Request menjawab song-get (atau gagal connect) agar
  // SMTC tidak sempat tampil sekejap sebelum state Music Request diketahui.
  const musicReadyRef = useRef(false);
  // Dibaca loop SMTC agar perbandingan status selalu memakai state terbaru
  // (mis. setelah Music Request sempat pause/stop lalu SMTC mengambil alih).
  const playbackStatusRef = useRef(playbackStatus);
  playbackStatusRef.current = playbackStatus;
  // true = overlay sedang ditampilkan (termasuk saat animasi muncul).
  // Dipakai loop SMTC untuk memulihkan tampilan setelah target sempat hilang.
  const shownRef = useRef(true);
  // true = overlay_disembunyikan oleh timer autoHide (bukan karena lagu
  // berhenti / target hilang). Selama true, loop SMTC tidak boleh memaksa
  // tampil lagi (autoHide akan direset saat lagu/status berganti).
  const autoHiddenRef = useRef(false);
  // true selama SMTC punya sesi yang sedang diputar (atau pause yang boleh
  // ditampilkan). Dipakai mode auto saat Music Request selesai untuk tahu
  // apakah harus memulihkan tampilan SMTC atau mengosongkan overlay.
  const smtcActiveRef = useRef(false);
  // Metadata SMTC terakhir agar mode auto bisa langsung kembali ke lagu SMTC
  // begitu lagu Music Request selesai (tanpa menunggu poll 1 detik).
  const smtcSnapshotRef = useRef<{
    key: string;
    at: number;
    displayTrack: string;
    displayArtist: string;
    songTitle: string;
    songArtist: string;
    art: string;
    palette: AccentPalette;
    playbackStatus: number;
    isPaused: boolean;
    timeline: {
      Position: number;
      EndTime: number;
      LastUpdatedTime: string;
      Running?: boolean;
    } | null;
    currentPos: number;
  } | null>(null);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Timer fade-out 500ms dari setVisibility(false). Ikut dibatalkan saat
  // overlay langsung ditampilkan lagi agar tidak ada timer lama yang
  // menyembunyikan lirik beberapa saat kemudian (mis. Music Request mengambil
  // alih dari SMTC di mode auto).
  const hideAnimTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Posisi terakhir yang ditampilkan (ms) + nomor urut seek yang sudah diikuti
  // overlay ini, untuk membedakan lompatan yang disengaja (seek/ganti lagu)
  // dari koreksi kecil posisi antar-laporan reporter.
  const currentPosRef = useRef(0);
  const overlaySeekSeqRef = useRef<number | null>(null);
  // Demo/simulate punya loop progres sendiri - tick effect di bawah wajib skip saat demo aktif,
  // kalau tidak currentPos ditulis 2 interval bergantian (monotonik vs sawtooth) = glitch highlight.

  const setVisibility = (v: boolean, opts: { autoHide?: boolean } = {}) => {
    if (hideTimeoutRef.current) { clearTimeout(hideTimeoutRef.current); hideTimeoutRef.current = null; }
    if (v) {
      if (hideAnimTimeoutRef.current) { clearTimeout(hideAnimTimeoutRef.current); hideAnimTimeoutRef.current = null; }
      autoHiddenRef.current = false;
      shownRef.current = true;
      setAnimClass(showAnimation);
      setVisible(true);
      if (autoHide) {
        hideTimeoutRef.current = setTimeout(() => setVisibility(false, { autoHide: true }), displayDuration * 1000);
      }
    } else {
      if (opts.autoHide) autoHiddenRef.current = true;
      shownRef.current = false;
      setAnimClass(hideAnimation);
      if (hideAnimTimeoutRef.current) clearTimeout(hideAnimTimeoutRef.current);
      hideAnimTimeoutRef.current = setTimeout(() => {
        hideAnimTimeoutRef.current = null;
        setVisible(false);
      }, 500);
    }
  };
  // Keep socket callbacks on the latest visibility/settings logic without
  // reconnecting the socket every time a setting changes.
  const setVisibilityRef = useRef(setVisibility);
  useEffect(() => { setVisibilityRef.current = setVisibility; });

  // Posisi lirik mengikuti posisi audio apa adanya (tanpa lead buatan).
  // Sebelumnya ada +110ms agar animasi kata "mendarat" tepat waktu, tapi itu
  // membuat baris/sorotan kata mulai mendahului vokal - terutama di Music
  // Request. Timestamp lirik sekarang dipakai persis sama dengan posisi audio.
  const syncPos = playbackStatus === PlaybackStatus.PLAYING ? currentPos : currentPos;

  const { lyrics, plainLyrics, activeIndex } = useLyrics({
    track: songTitle,
    artist: songArtist,
    enabled: showLyrics && !simulate,
    lrclibEnabled,
    positionMs: syncPos,
    durationMs: timeline?.EndTime || 0,
    offsetMs: lyricsOffsetMs,
    autoSync: lyricsAutoSync,
    roomKey: musicRoomKey || 'global',
    musicKey,
  });
  const demoActiveIndex = findActiveLyricIndex(demoLyrics, currentPos);
  const shownLyrics = demoLyrics.length ? demoLyrics : lyrics;
  const shownPlainLyrics = demoLyrics.length ? '' : plainLyrics;
  const shownActiveIndex = demoLyrics.length ? demoActiveIndex : activeIndex;

  const demoActiveRef = useRef(false);
  const demoPosRef = useRef(0);
  const demoTimerRef = useRef<number | null>(null);
  const stopDemoLoop = () => {
    demoActiveRef.current = false;
    if (demoTimerRef.current) { clearInterval(demoTimerRef.current); demoTimerRef.current = null; }
  };
  // pastikan loop demo & timer visibility bersih saat unmount
  useEffect(() => () => {
    if (demoTimerRef.current) clearInterval(demoTimerRef.current);
    if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
    if (hideAnimTimeoutRef.current) clearTimeout(hideAnimTimeoutRef.current);
  }, []);

  // tick progress (khusus data real - demo/simulate punya loop sendiri, lihat stopDemoLoop)
  useEffect(() => {
    if (demoActiveRef.current || !timeline) return;
    // 80ms (bukan 1 detik): lagu cepat (BPM tinggi) punya baris pendek, jadi
    // posisi harus jauh lebih halus supaya pergantian baris/kata tidak telat.
    const interval = setInterval(() => {
      if (playbackStatus !== PlaybackStatus.PLAYING) return;
      const anchor = Date.parse(timeline.LastUpdatedTime.replace(' ', 'T'));
      const drift = Math.max(0, Date.now() - anchor);
      // Waktu hanya maju kalau audio benar-benar berjalan. Saat YouTube masih
      // loading/buffering (Running=false) posisi dibekukan di laporan terakhir
      // supaya lirik tidak mendahului lagu lalu lompat mundur ketika posisi
      // asli dilaporkan lagi.
      let pos = timeline.Running !== false ? timeline.Position + drift : timeline.Position;
      if (timeline.EndTime > 0) pos = Math.min(pos, timeline.EndTime);
      const next = Math.max(0, pos);
      currentPosRef.current = next;
      setCurrentPos(next);
    }, 80);
    return () => clearInterval(interval);
  }, [timeline, playbackStatus]);

  // SMTC fetch loop (dilewati saat simulate atau saat source = Music Request).
  // Untuk source=auto loop tetap berjalan tapi tidak menyentuh state selama
  // Music Request punya lagu aktif (Music Request diprioritaskan).
  useEffect(() => {
    if (simulate || (source !== 'smtc' && source !== 'auto')) return;
    let cancelled = false;
    const smtcSuppressed = () =>
      source === 'auto' && (!musicReadyRef.current || musicHasSongRef.current);
    const fetchOnce = async () => {
      try {
        if (smtcSuppressed()) return;
        const res = await fetch(`http://${smtcBridgeAddress}:${smtcBridgePort}/now-playing`, { cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;
        if (smtcSuppressed()) return;
        if (data.error) { setError(data.error); return; }
        setError(null);

        const incList = includedApplications ? includedApplications.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) : [];
        const excList = excludedApplications ? excludedApplications.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) : [];
        const validSessions: any[] = (data.sessions || []).filter((s: any) => {
          const appId = (s.source_app_id || '').toLowerCase();
          return !excList.some(ex => appId.includes(ex));
        });
        let target: any = null;
        if (incList.length > 0) {
          for (const targetApp of incList) {
            target = validSessions.find(s => {
              const matches = (s.source_app_id || '').toLowerCase().includes(targetApp);
              const isPlaying = s.playback_info && (s.playback_info.PlaybackStatus === PlaybackStatus.PLAYING || (showWhilePaused && s.playback_info.PlaybackStatus === PlaybackStatus.PAUSED));
              return matches && isPlaying;
            });
            if (target) break;
          }
          if (!target) {
            for (const app of incList) {
              target = validSessions.find(s => (s.source_app_id || '').toLowerCase().includes(app));
              if (target) break;
            }
          }
        } else {
          if (data.current_session_id) target = validSessions.find(s => s.source_app_id === data.current_session_id);
          if (!target || target.playback_info?.PlaybackStatus !== PlaybackStatus.PLAYING) {
            const playing = validSessions.find(s => s.playback_info && (s.playback_info.PlaybackStatus === PlaybackStatus.PLAYING || (showWhilePaused && s.playback_info.PlaybackStatus === PlaybackStatus.PAUSED)));
            if (playing) target = playing;
          }
          if (!target && validSessions.length > 0) target = validSessions[0];
        }

        if (target) {
          const pInfo = target.playback_info; const mProps = target.media_properties; const tProps = target.timeline_properties;
          const allowed =
            pInfo.PlaybackStatus === PlaybackStatus.PLAYING ||
            (showWhilePaused && pInfo.PlaybackStatus === PlaybackStatus.PAUSED);
          smtcActiveRef.current = allowed;
          if (pInfo.PlaybackStatus !== playbackStatusRef.current) {
            if (allowed) setVisibilityRef.current(true);
            else setVisibilityRef.current(false);
            setPlaybackStatus(pInfo.PlaybackStatus);
            setIsPausedOverlay(pInfo.PlaybackStatus === PlaybackStatus.PAUSED);
          }
          if (allowed) {
            const newKey = `${mProps.Title}-${mProps.Artist}-${mProps.Thumbnail}`;
            if (newKey !== currentSongKeyRef.current) {
              // data real masuk - hentikan loop demo agar tidak rebutan currentPos (glitch)
              stopDemoLoop();
              const newArt = mProps.Thumbnail || PLACEHOLDER;
              const pal = await getVibrantPalette(newArt);
              if (cancelled) return;
              // Bisa saja Music Request mengambil alih (mode auto) selama
              // menunggu palette; jangan timpa state lagu Music.
              if (smtcSuppressed()) return;
              const rawTitle = cleanText(mProps.Title || '');
              const rawArtist = cleanText(mProps.Artist || '');
              const displayTrack = swapArtistTrack ? rawArtist : rawTitle;
              const displayArtist = swapArtistTrack ? rawTitle : rawArtist;
              setPalette(pal);
              setTrack(displayTrack);
              setArtist(displayArtist);
              setSongTitle(rawTitle);
              setSongArtist(rawArtist);
              // SMTC mengambil alih: lepas musicKey lama agar broadcast lirik
              // lagu Music sebelumnya tidak ikut cocok dengan lagu SMTC ini.
              setMusicKey('');
              setArt(newArt);
              setBgArt(newArt);
              currentSongKeyRef.current = newKey;
              setVisibilityRef.current(true);
              smtcSnapshotRef.current = {
                key: newKey,
                at: Date.now(),
                displayTrack,
                displayArtist,
                songTitle: rawTitle,
                songArtist: rawArtist,
                art: newArt,
                palette: pal,
                playbackStatus: pInfo.PlaybackStatus,
                isPaused: pInfo.PlaybackStatus === PlaybackStatus.PAUSED,
                timeline: tProps || null,
                currentPos: 0,
              };
            }
            // Target sempat hilang sesaat (bridge belum mengembalikan sesi) lalu
            // kembali dengan lagu & status yang sama: tampilkan lagi. Jangan
            // panggil setVisibility(true) tiap poll karena akan mereset timer
            // autoHide terus-menerus; autoHiddenRef mencegah muncul paksa
            // setelah autoHide sengaja menyembunyikan overlay.
            if (!autoHiddenRef.current && !shownRef.current) {
              setVisibilityRef.current(true);
            }
          }
          if (tProps) {
            setTimeline(tProps);
            const anchor = Date.parse(tProps.LastUpdatedTime.replace(' ', 'T'));
            const drift = Date.now() - anchor;
            const isPlaying = pInfo.PlaybackStatus === PlaybackStatus.PLAYING;
            const pos = isPlaying && tProps.EndTime > 0 ? tProps.Position + drift : tProps.Position;
            setCurrentPos(pos);
            if (smtcSnapshotRef.current && allowed) {
              smtcSnapshotRef.current.timeline = tProps;
              smtcSnapshotRef.current.currentPos = pos;
              smtcSnapshotRef.current.at = Date.now();
              smtcSnapshotRef.current.playbackStatus = pInfo.PlaybackStatus;
              smtcSnapshotRef.current.isPaused = pInfo.PlaybackStatus === PlaybackStatus.PAUSED;
            }
          }
        } else {
          smtcActiveRef.current = false;
          // Jangan hapus metadata lagu: target bisa kembali pada poll berikutnya
          // dengan key yang sama (tanpa perubahan status) - branch di atas akan
          // menampilkannya lagi. Cukup sembunyikan saat SMTC memang tidak aktif.
          if (!smtcSuppressed()) setVisibilityRef.current(false);
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Failed to connect to SMTC Bridge');
      }
    };
    fetchOnce();
    const id = setInterval(fetchOnce, 1000);
    return () => {
      cancelled = true;
      clearInterval(id);
      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
      if (hideAnimTimeoutRef.current) clearTimeout(hideAnimTimeoutRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulate, source, smtcBridgeAddress, smtcBridgePort, includedApplications, excludedApplications, showWhilePaused, swapArtistTrack, autoHide, displayDuration]);

  // Music Request socket: follow the current song/position in the room.
  // source=auto: socket tetap tersambung sebagai sumber utama; saat antrean
  // kosong state dibersihkan dan loop SMTC mengambil alih.
  useEffect(() => {
    if (simulate || (source !== 'music' && source !== 'auto')) return;
    let cancelled = false;
    const socket: Socket = io(getSocketUrl(), { transports: ['websocket', 'polling'] });
    // Samakan dengan widget Music: tanpa private key pakai room 'global',
    // supaya overlay tetap tersambung dan waktunya ikut berjalan.
    const room = musicRoomKey || 'global';
    const auth = { key: musicRoomKey || room, privateKey: musicRoomKey || room, room };
    // Tanpa private key: server mem-broadcast event tiap room ke room 'global'.
    // Ikuti room pertama yang benar-benar punya lagu agar waktu lirik tetap
    // sinkron walau URL overlay tidak membawa key.
    let pickedRoom = musicRoomKey || '';
    let picked = Boolean(musicRoomKey);

    const apply = (data: MusicSongUpdate) => {
      if (cancelled) return;
      // State Music Request sudah diketahui (termasuk saat antrean kosong).
      musicReadyRef.current = true;
      const q = Array.isArray(data.queue) ? data.queue : [];
      const idx = Math.max(0, Math.min(typeof data.currentIndex === 'number' ? data.currentIndex : 0, Math.max(0, q.length - 1)));
      const song = q.length ? q[idx] : null;
      if (data?.room && !musicRoomKey) {
        const incoming = String(data.room);
        if (!picked) {
          // Tanpa private key: ikuti room pertama yang benar-benar punya lagu.
          if (!song) return;
          pickedRoom = incoming;
          picked = true;
        } else if (incoming !== pickedRoom) {
          return;
        }
      } else if (data?.room && data.room !== room) {
        return;
      }
      musicHasSongRef.current = Boolean(song);
      if (!song) {
        // Lepas room yang tadi diikuti agar bisa pindah ke room lain yang
        // mulai memutar lagu; di mode auto SMTC mengambil alih sampai ada lagu.
        if (!musicRoomKey) { pickedRoom = ''; picked = false; }
        musicSongKeyRef.current = '';
        musicPlayingRef.current = false;
        overlaySeekSeqRef.current = null;
        // Mode auto: kalau SMTC tadi aktif sebelum lagu Music Request mulai,
        // pulihkan lagu SMTC dari snapshot. Jangan kosongkan overlay / sembunyikan
        // lirik sampai poll SMTC berikutnya (penyebab lirik SMTC hilang sesaat
        // atau permanen setelah lagu Music Request selesai).
        if (source === 'auto' && smtcActiveRef.current && smtcSnapshotRef.current) {
          const snap = smtcSnapshotRef.current;
          const snapAllowed =
            snap.playbackStatus === PlaybackStatus.PLAYING ||
            (showWhilePaused && snap.playbackStatus === PlaybackStatus.PAUSED);
          if (snapAllowed) {
            const now = Date.now();
            const restoredTimeline = snap.timeline
              ? {
                  ...snap.timeline,
                  Position: snap.currentPos,
                  LastUpdatedTime: new Date(now).toISOString(),
                }
              : null;
            snap.timeline = restoredTimeline;
            snap.at = now;
            currentSongKeyRef.current = snap.key;
            currentPosRef.current = snap.currentPos;
            setPalette(snap.palette);
            setTrack(snap.displayTrack);
            setArtist(snap.displayArtist);
            setSongTitle(snap.songTitle);
            setSongArtist(snap.songArtist);
            setMusicKey('');
            setArt(snap.art);
            setBgArt(snap.art);
            setTimeline(restoredTimeline);
            setCurrentPos(snap.currentPos);
            setPlaybackStatus(snap.playbackStatus);
            setIsPausedOverlay(snap.isPaused);
            setVisibilityRef.current(true);
            return;
          }
        }
        if (source === 'auto') currentSongKeyRef.current = '';
        currentPosRef.current = 0;
        setTrack('');
        setArtist('');
        setSongTitle('');
        setSongArtist('');
        setMusicKey('');
        setTimeline(null);
        setCurrentPos(0);
        setPlaybackStatus(PlaybackStatus.STOPPED);
        setIsPausedOverlay(false);
        setVisibilityRef.current(false);
        return;
      }
      const parsed = splitArtistTrack(cleanText(song.title || ''));
      const displayTrack = cleanText(parsed.track || song.title || '');
      const displayArtist = cleanText(parsed.artist || '');
      const playing = !!data.isPlaying;
      // Waktu lirik hanya boleh maju kalau audio benar-benar berbunyi. Saat
      // YouTube masih loading/buffering, display melapor `advancing: false`
      // sehingga lirik menunggu di posisi asli (tidak mulai duluan).
      const running = playing && data.advancing !== false;
      const newArt = song.videoId ? `https://i.ytimg.com/vi/${song.videoId}/mqdefault.jpg` : PLACEHOLDER;
      const newKey = `${song.id || ''}:${song.title || ''}`;
      const songChanged = newKey !== musicSongKeyRef.current;
      if (songChanged) {
        musicSongKeyRef.current = newKey;
        setTrack(swapArtistTrack ? displayArtist : displayTrack);
        setArtist(swapArtistTrack ? displayTrack : displayArtist);
        setSongTitle(displayTrack);
        setSongArtist(displayArtist);
        setMusicKey(newKey);
        setArt(newArt);
        setBgArt(newArt);
        getVibrantPalette(newArt).then((pal) => { if (!cancelled) setPalette(pal); });
        // Lagu di Music Request bisa datang saat overlay sebelumnya menampilkan
        // SMTC (source=auto) atau lagu lain dengan status pause - pastikan
        // status playback & overlay pause ikut lagu Music yang baru.
        musicPlayingRef.current = playing;
        setPlaybackStatus(playing ? PlaybackStatus.PLAYING : PlaybackStatus.PAUSED);
        setIsPausedOverlay(!playing);
        setVisibilityRef.current(playing || showWhilePaused);
      }
      if (playing !== musicPlayingRef.current) {
        musicPlayingRef.current = playing;
        setPlaybackStatus(playing ? PlaybackStatus.PLAYING : PlaybackStatus.PAUSED);
        setIsPausedOverlay(!playing);
        setVisibilityRef.current(playing || showWhilePaused);
      }
      // Perintah lompat posisi (seek/next/prev/choose) dikenali dari seekSeq.
      const seq = typeof data.seekSeq === 'number' ? data.seekSeq : null;
      let seekChanged = false;
      if (seq !== null) {
        if (overlaySeekSeqRef.current === null) overlaySeekSeqRef.current = seq;
        else if (seq !== overlaySeekSeqRef.current) {
          overlaySeekSeqRef.current = seq;
          seekChanged = true;
        }
      }
      const positionMs = Math.round((Number(data.position) || 0) * 1000);
      const durationSec = Number(data.duration) || 0;
      // Kompensasi umur sampel posisi: backend menstempel `updatedAt` saat
      // broadcast, jadi posisi saat diterima = position + umur sampel.
      const now = Date.now();
      const stamp = Number(data.updatedAt) || 0;
      // Hanya pakai kalau selisihnya wajar (hindari jam device yang beda).
      const age = stamp > 0 ? now - stamp : -1;
      // Laporan reporter tiap 500ms bisa tiba terlambat >400ms di LAN; pakai
      // sampel sampai 1 detik agar posisi tidak tertinggal dari audio.
      const sampleAge = running && age >= 0 && age <= 1000 ? age : 0;
      const timelineEnd = Math.round(durationSec * 1000);
      const target = positionMs + sampleAge;
      const hardSync = songChanged || seekChanged;
      let anchorPos = target;
      if (!hardSync && running) {
        // Serap koreksi mundur kecil antar-laporan (jitter jam player vs jam
        // dinding) supaya baris lirik tidak berkedip bolak-balik. Selisih
        // besar (seek dari tab lain) tetap diselaraskan.
        const cur = currentPosRef.current;
        if (cur > target && cur - target <= 600) anchorPos = cur;
      }
      const nextTimeline = durationSec > 0 || playing
        ? {
            Position: Math.max(0, anchorPos),
            EndTime: timelineEnd,
            LastUpdatedTime: new Date(now).toISOString(),
            Running: running,
          }
        : null;
      const safeAnchor = Math.max(0, anchorPos);
      currentPosRef.current = safeAnchor;
      setTimeline(nextTimeline);
      setCurrentPos(safeAnchor);
      setError(null);
    };

    socket.on('connect', () => {
      if (cancelled) return;
      if (source === 'auto') musicReadyRef.current = false;
      setMusicConnected(true);
      socket.emit('join-room', room);
      socket.emit('song-get', auth);
    });
    socket.on('connect_error', () => {
      // Backend tidak bisa dihubungi: izinkan SMTC mengambil alih di mode auto.
      if (source === 'auto') musicReadyRef.current = true;
    });
    socket.on('disconnect', () => {
      if (!cancelled) setMusicConnected(false);
    });
    socket.on('song-update', apply);
    return () => {
      cancelled = true;
      socket.disconnect();
    };
  }, [simulate, source, musicRoomKey, showWhilePaused, swapArtistTrack]);

  // Force html/body transparent when obs=1 - fix OBS black bg (globals.css body { background: var(--background:#0a0a0a) })
  useEffect(() => {
    if (!obsMode) return;
    const style = document.createElement('style');
    style.setAttribute('data-obs-transparent','true');
    style.textContent = `html,body{background:transparent !important;--background:transparent !important} body{background:transparent !important} #lyrics-root{background:transparent !important}`;
    document.head.appendChild(style);
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    return () => { style.remove(); document.documentElement.style.background=''; document.body.style.background=''; };
  }, [obsMode]);

  // demo fallback when no SMTC (for preview) - use dummy lyrics
  // saat ?simulate=1 langsung tampil cepat tanpa menunggu SMTC bridge
  useEffect(() => {
    if (!simulate) return;
    if (track || artist || demoLyrics.length || error) return;
    // show demo after 2s if still empty (0.5s saat simulate agar thumbnail langsung hidup)
    const t = setTimeout(() => {
      if (currentSongKeyRef.current || demoActiveRef.current) return;
      setTrack('Demo Track - Lyrics Preview');
      setArtist('Preview Artist');
      setArt(PLACEHOLDER);
      setBgArt(PLACEHOLDER);
      const demoLrc = `[00:00.00] Baris pertama lirik demo\n[00:03.50] Baris kedua - highlight akan pindah\n[00:07.00] Baris ketiga synced\n[00:11.00] Baris keempat karaoke style\n[00:15.00] Akhir lirik demo`;
      const parsed = parseLRC(demoLrc);
      setDemoLyrics(parsed);
      // simulate timeline progression for demo - SATU-SATUNYA penulis currentPos saat demo
      setTimeline({ Position: 0, EndTime: 20000, LastUpdatedTime: new Date().toISOString().replace('T',' ').slice(0,19) } as any);
      demoActiveRef.current = true;
      demoPosRef.current = 0;
      if (demoTimerRef.current) clearInterval(demoTimerRef.current);
      demoTimerRef.current = window.setInterval(() => {
        demoPosRef.current = (demoPosRef.current + 200) % 20000;
        setCurrentPos(demoPosRef.current);
      }, 200);
    }, simulate ? 500 : 2000);
    return () => clearTimeout(t);
  }, [simulate, track, artist, demoLyrics.length, error]);

  const progressPercent = (() => {
    if (!timeline || !timeline.EndTime) return 0;
    return Math.min(100, Math.max(0, (currentPos / timeline.EndTime) * 100));
  })();

  const primaryText = track;
  const secondaryText = artist;

  const containerStyle: React.CSSProperties = {
    fontFamily: font ? `'${font}', Inter, sans-serif` : undefined,
    fontSize: `${fontSize}px`,
    maxWidth: maxWidth > 0 ? `${maxWidth}px` : '100%',
    textAlign: textAlignment as any,
    // @ts-ignore
    '--show-album-art': showAlbumArt ? '' : 'none',
  } as any;

  const alignmentCls = verticalAlignment === 'align-to-top' ? 'items-start' : verticalAlignment === 'align-to-bottom' ? 'items-end' : 'items-center';
  const textAlignCls = textAlignment === 'center' ? 'text-center' : textAlignment === 'right' ? 'text-right' : 'text-left';

  const bgColor = useCustomColors ? color2 : palette.DarkMuted;
  const accent = useCustomColors ? color1 : palette.LightVibrant;
  const textColor = lyricsTextColor || (useCustomColors ? color1 : '#ffffff');

  const hasContent = Boolean(track || artist || shownLyrics.length || shownPlainLyrics || error);
  const wrapperVisible = hasContent && visible;
  const themeWrapper = `theme-${theme}`;
  // Kinetic Scenes memakai AutoScale untuk lebar, lalu tema menghitung skala
  // scene sendiri agar selalu muat lebar & tinggi viewport - tidak ada teks
  // yang ter-crop saat window pendek / layer OBS kecil (seperti Retro Cartoon).
  const isKinetic = theme === 'kinetic-scenes' || theme === 'ransom-collage' || theme === 'comic-ink-slash' || theme === 'humankind-ink' || theme === 'bad-manners';

  return (
    <>
      {obsMode && <style>{`html,body{background:transparent !important;--background:transparent !important}`}</style>}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=${encodeURIComponent(font)}:wght@400;600;800&display=swap');
        html,body{${obsMode ? 'background:transparent !important;' : ''}}
        html,body{scrollbar-width:none;-ms-overflow-style:none}
        html::-webkit-scrollbar,body::-webkit-scrollbar{display:none;width:0;height:0}
        #lyrics-root { --accent: ${accent}; --bg: ${bgColor}; --text: ${textColor}; }
        @keyframes fade-in { from{opacity:0} to{opacity:1} }
        @keyframes fade-out { from{opacity:1} to{opacity:0} }
        @keyframes slide-in-from-top { from{transform:translateY(-20px);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes slide-in-from-bottom { from{transform:translateY(20px);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes slide-in-from-left { from{transform:translateX(-20px);opacity:0} to{transform:translateX(0);opacity:1} }
        @keyframes slide-in-from-right { from{transform:translateX(20px);opacity:0} to{transform:translateX(0);opacity:1} }
        @keyframes slide-out-top { to{transform:translateY(-20px);opacity:0} }
        @keyframes slide-out-bottom { to{transform:translateY(20px);opacity:0} }
        @keyframes slide-out-left { to{transform:translateX(-20px);opacity:0} }
        @keyframes slide-out-right { to{transform:translateX(20px);opacity:0} }
        .anim-fade-in { animation: fade-in 0.5s ease forwards }
        .anim-fade-out { animation: fade-out 0.5s ease forwards }
        .anim-slide-in-from-top { animation: slide-in-from-top 0.5s ease forwards }
        .anim-slide-in-from-bottom { animation: slide-in-from-bottom 0.5s ease forwards }
        .anim-slide-in-from-left { animation: slide-in-from-left 0.5s ease forwards }
        .anim-slide-in-from-right { animation: slide-in-from-right 0.5s ease forwards }
        .anim-slide-out-top { animation: slide-out-top 0.5s ease forwards }
        .anim-slide-out-bottom { animation: slide-out-bottom 0.5s ease forwards }
        .anim-slide-out-left { animation: slide-out-left 0.5s ease forwards }
        .anim-slide-out-right { animation: slide-out-right 0.5s ease forwards }
      `}</style>
      <div id="lyrics-root" className={`w-screen flex p-6 min-h-screen ${obsMode ? 'bg-transparent !bg-transparent' : 'bg-[#0a0a0a]'}`} style={{ fontFamily: font ? `'${font}'` : undefined, background: obsMode ? 'transparent' : undefined, ...posStyle } as any}>
        <AutoScale defaultBase={560} baseWidth={maxWidth > 0 ? maxWidth : 560} defaultFitBoth={false}>
          <div id="main-container" className={`flex w-full ${alignmentCls} ${themeWrapper}`} style={{ maxWidth: maxWidth > 0 ? `${maxWidth}px` : '100%' }}>
          <div id="main-wrapper" className={`relative w-full ${isKinetic ? 'overflow-visible' : 'overflow-hidden'} ${wrapperVisible ? '' : 'opacity-0 pointer-events-none'} ${wrapperVisible ? 'anim-' + animClass : ''}`} style={isKinetic ? { ...containerStyle, maxWidth: '100%' } : containerStyle}>
            {(() => {
              const themeProps = {
                track: primaryText, artist: secondaryText, art, bgArt, palette, accent, bgColor, textColor,
                progressPercent, currentPos: syncPos, timeline, showAlbumArt, showProgressBar, showPrimary, showSecondary,
                isPausedOverlay, playbackStatus, textAlignCls, msToTime, error, smtcBridgeAddress, smtcBridgePort, obsMode,
                lyrics: shownLyrics, activeIndex: shownActiveIndex, plainLyrics: shownPlainLyrics, lyricsAlign, lyricsFontSize, showLyrics, maxLyricsLines,
                lyricsAltAlign, lyricsKaraoke, lyricsBlur, lyricsGlow, lyricsTextColor,
                retroFont, retroSpeed, retroBob, retroSway, retroSparkles, retroBackdrop,
                retroTextColor, retroOutlineColor, retroUppercase, retroCharSplit,
                kineticFont, kineticSpeed, kineticPalette, kineticScene, kineticBrush,
                kineticUppercase, kineticTextColor, kineticAccentColor,
                ransomStagger, ransomBackdrop, ransomBrutalism, ransomGrunge, ransomStickers, ransomUppercase,
                comicStagger, comicAnim, comicFont, comicBackdrop, comicSlash, comicTagline,
                inkStagger, inkAnim, inkBackdrop, inkMascots, inkCaption,
                badBackdrop, badSpeed, badDecor, badNext, badUppercase, badTextColor, badAccentColor,
                ...brutalist,
              };
              switch (theme) {
                case 'matte': return <MatteTheme {...themeProps} />;
                case 'matte-dark': return <MatteDarkTheme {...themeProps} />;
                case 'compact': return <CompactTheme {...themeProps} />;
                case 'compact-inverted': return <CompactInvertedTheme {...themeProps} />;
                case 'simple': return <SimpleTheme {...themeProps} />;
                case 'classic': return <ClassicTheme {...themeProps} />;
                case 'card': return <CardTheme {...themeProps} />;
                case 'album-art': return <AlbumArtTheme {...themeProps} />;
                case 'vinyl': return <VinylTheme {...themeProps} />;
                case 'color-palette': return <ColorPaletteTheme {...themeProps} />;
                case 'plain': return <PlainTheme {...themeProps} />;
                case 'brutalist': return <BrutalistTheme {...themeProps} />;
                case 'apple-wipe': return <AppleWipeTheme {...themeProps} />;
                case 'retro-cartoon': return <RetroCartoonTheme {...themeProps} />;
                case 'kinetic-scenes': return <KineticScenesTheme {...themeProps} />;
                case 'ransom-collage': return <RansomCollageTheme {...themeProps} />;
                case 'comic-ink-slash': return <ComicInkSlashTheme {...themeProps} />;
                case 'humankind-ink': return <HumankindInkTheme {...themeProps} />;
                case 'bad-manners': return <BadMannersTheme {...themeProps} />;
                case 'standard':
                default: return <StandardTheme {...themeProps} />;
              }
            })()}
            {!obsMode && error && (
              <div className="mt-2 text-xs bg-red-900/50 border border-red-500/30 text-red-200 rounded-xl p-3">
                <div className="font-bold">SMTC Bridge Error</div>
                <div className="opacity-80">{error}</div>
                <div className="mt-1 text-[10px] opacity-60">Pastikan SMTC Bridge running di {smtcBridgeAddress}:{smtcBridgePort} • <a href={`http://${smtcBridgeAddress}:${smtcBridgePort}/now-playing`} target="_blank" className="underline">Test /now-playing</a> • <a href="https://github.com/nuttylmao/smtc-bridge/releases" target="_blank" className="underline">Download</a></div>
              </div>
            )}
            {!obsMode && (source === 'music' || source === 'auto') && !track && (
              <div className="mt-2 text-[10px] font-mono text-white/40 text-center">
                {source === 'auto'
                  ? (musicConnected ? 'Menunggu lagu di Music Request / Media Player...' : 'Menghubungkan ke Music Request...')
                  : (musicConnected ? 'Menunggu lagu di Music Request...' : 'Menghubungkan ke Music Request...')}
              </div>
            )}
          </div>
        </div>
        </AutoScale>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg) } } .spinning{ animation: spin 8s linear infinite }`}</style>
    </>
  );
}

export default function LyricsDisplayPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-transparent grid place-items-center text-white">Loading...</div>}>
      <LyricsDisplayInner />
    </Suspense>
  );
}
