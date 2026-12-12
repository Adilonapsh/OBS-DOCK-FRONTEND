'use client';

import { useEffect, useState, useRef, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import { getSocketUrl } from '../../_shared/utils/socket';
import { getStringParam, getIntParam, getBoolParam } from '../../_shared/utils/url';
import { loadGoogleFont } from '../../_shared/utils/font';
import { getPositionStyle } from '../../_shared/constants/positions';
import { AutoScale } from '../../_shared/components/AutoScale';
import { ANIM_MAP, KEYFRAMES_CSS } from '../../_shared/constants/animations';
import { PinnedChatCard, PINNED_CHAT_CSS, pinnedBaseWidth, type PinnedCardItem } from '../../pinned/components/PinnedChatCard';
import { DONATION_SOUND_DEFAULT } from '../config';

type DonationPayload = {
  id?: string;
  platform?: string;
  amount?: number;
  amountFormatted?: string;
  donorName?: string;
  message?: string;
  timestamp?: number;
  // Lampiran media dari platform donasi (TipTap media share, dll).
  mediaUrl?: string;
  mediaType?: 'image' | 'video' | 'audio' | 'youtube' | 'link' | string;
  mediaThumbnailUrl?: string;
  mediaTitle?: string;
  // true = transaksi yang sama dikirim ulang (tetap ditampilkan).
  repeat?: boolean;
};

function DonationInner() {
  const searchParams = useSearchParams();
  const params = new URLSearchParams(searchParams.toString());
  const privateKey = getStringParam(params, 'key', getStringParam(params, 'privateKey', ''));
  const obsMode = getBoolParam(params, 'obs', false) || getBoolParam(params, 'transparent', false);

  const theme = getStringParam(params, 'theme', 'standard');
  const font = getStringParam(params, 'font', 'Outfit');
  const fontSize = getIntParam(params, 'fontSize', 15);
  const accent = getStringParam(params, 'accent', '#8b5cf6');
  const showAvatar = getBoolParam(params, 'showAvatar', true);
  const showPlatform = getBoolParam(params, 'showPlatform', true);
  const showTimestamp = getBoolParam(params, 'showTimestamp', false);
  const anim = getStringParam(params, 'anim', 'elegant');
  const bg = getStringParam(params, 'bg', 'transparent');
  const bgOpacity = Math.max(10, Math.min(100, getIntParam(params, 'bgOpacity', 100)));
  const pos = getStringParam(params, 'pos', 'center');
  const posStyle = getPositionStyle(pos);
  const simulate = getBoolParam(params, 'simulate', false) || getBoolParam(params, 'preview', false);
  const animName = ANIM_MAP[anim] || 'elegantIn';
  const borderFx = getStringParam(params, 'borderFx', 'none');
  const fxColor = getStringParam(params, 'borderFxColor', '') || accent;
  const kbTheme = getStringParam(params, 'kbTheme', 'dark');
  const kbGlow = getBoolParam(params, 'kbGlow', true);
  const kbCaps = getStringParam(params, 'kbCaps', 'dark');
  const mkText = getStringParam(params, 'mkText', '#ffffff');
  const mkDim = getStringParam(params, 'mkDim', '#ffffff40');
  const brutalistBg = getStringParam(params, 'brutalistBg', '#FFFFFF');
  const brutalistTextColor = getStringParam(params, 'brutalistTextColor', '#000000');
  const brutalistBadgeBg = getStringParam(params, 'brutalistBadgeBg', '#FFFFFF');
  const brutalistBorderColor = getStringParam(params, 'brutalistBorderColor', '#000000');
  const brutalistShadow = Math.max(0, Math.min(14, getIntParam(params, 'brutalistShadow', 6)));
  const brutalistHalftone = getBoolParam(params, 'brutalistHalftone', true);
  const brutalistTail = getBoolParam(params, 'brutalistTail', true);
  const brutalistItalic = getBoolParam(params, 'brutalistItalic', true);
  const brutalistUppercase = getBoolParam(params, 'brutalistUppercase', true);
  const charDelayMs = Math.max(0, Math.min(500, getIntParam(params, 'charDelayMs', 25)));
  const charDurationS = Math.max(0.05, Math.min(3, parseFloat(params.get('charDurationS') || '') || 0.35));
  const typingMs = Math.max(10, Math.min(500, getIntParam(params, 'typingMs', 60)));
  // Opsi khusus donation.
  const holdSec = Math.max(0, Math.min(120, getIntParam(params, 'holdSec', 8)));
  const minAmount = Math.max(0, getIntParam(params, 'minAmount', 0));
  const badgeText = getStringParam(params, 'badgeText', 'Donasi');
  const fallbackMessage = getStringParam(params, 'fallbackMessage', 'Terima kasih atas dukungannya!');
  const showAmount = getBoolParam(params, 'showAmount', true);
  // Efek suara donasi (link / upload / cloud) - sama seperti widget Event.
  const soundEnabled = getBoolParam(params, 'soundEnabled', true);
  const soundUrl = getStringParam(params, 'soundUrl', DONATION_SOUND_DEFAULT);
  const soundVolume = Math.max(0, Math.min(100, getIntParam(params, 'soundVolume', 80)));

  const cardBg = bg === 'transparent' ? undefined : `${bg}${Math.round((bgOpacity / 100) * 255).toString(16).padStart(2, '0')}`;
  const spinActive = borderFx === 'spin';
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const [card, setCard] = useState<PinnedCardItem | null>(null);
  const [badge, setBadge] = useState(badgeText);
  const [cardSeq, setCardSeq] = useState(0);
  const [connected, setConnected] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [typedCount, setTypedCount] = useState(0);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // mirror agar callback socket (didaftarkan sekali) tidak baca state basi
  const liveRef = useRef({ card: null as PinnedCardItem | null, exiting: false, lastId: '' });
  // Audio donasi: preload sekali, lalu di-rewind & play tiap donasi baru.
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const simSoundPlayedRef = useRef(false);
  const soundRef = useRef({ enabled: soundEnabled, url: soundUrl, volume: soundVolume });
  soundRef.current = { enabled: soundEnabled, url: soundUrl, volume: soundVolume };

  const playDonationSound = useCallback(() => {
    const cfg = soundRef.current;
    if (!cfg.enabled || !cfg.url) return;
    try {
      let a = audioRef.current;
      if (!a) {
        a = new Audio(cfg.url);
        audioRef.current = a;
      }
      a.currentTime = 0;
      a.volume = Math.max(0, Math.min(1, cfg.volume / 100));
      a.play().catch(() => {});
    } catch { /* audio tidak tersedia / diblokir browser */ }
  }, []);

  useEffect(() => {
    if (typeof Audio === 'undefined') return;
    if (!soundEnabled || !soundUrl) {
      audioRef.current?.pause();
      audioRef.current = null;
      return;
    }
    const a = new Audio(soundUrl);
    a.volume = soundVolume / 100;
    a.preload = 'auto';
    audioRef.current = a;
    return () => {
      a.pause();
      if (audioRef.current === a) audioRef.current = null;
    };
  }, [soundEnabled, soundUrl, soundVolume]);

  // Efek mengetik untuk tema typing/monkey - reset tiap donasi baru
  useEffect(() => {
    if ((theme !== 'typing' && theme !== 'monkey') || !card) return;
    setTypedCount(0);
    const len = card.comment.length;
    if (len === 0) return;
    const step = Math.max(10, typingMs);
    const id = setInterval(() => {
      setTypedCount((c) => {
        if (c >= len) {
          clearInterval(id);
          return c;
        }
        return c + 1;
      });
    }, step);
    return () => clearInterval(id);
  }, [card, theme, typingMs]);

  useEffect(() => loadGoogleFont(font, '400;700;900', 'donation-font'), [font]);

  useEffect(() => () => {
    if (exitTimer.current) clearTimeout(exitTimer.current);
    if (holdTimer.current) clearTimeout(holdTimer.current);
  }, []);

  useEffect(() => {
    if (simulate) {
      liveRef.current = {
        card: null,
        exiting: false,
        lastId: '',
      };
      setBadge(badgeText);
      setCard({
        nickname: 'BudiSantuy',
        comment: 'Semangat terus bang, jangan lupa makan!',
        profilePictureUrl: `https://ui-avatars.com/api/?name=Budi&background=${accent.replace('#', '')}&color=fff&bold=true`,
        platform: 'saweria',
        amount: showAmount ? 'Rp 50.000' : undefined,
        // Contoh lampiran supaya preview setiap tema menunjukkan media.
        media: {
          url: 'https://picsum.photos/seed/keluno-donation/640/360',
          type: 'image',
          title: 'Lampiran contoh donatur',
        },
      });
      setCardSeq((n) => n + 1);
      if (!simSoundPlayedRef.current) {
        simSoundPlayedRef.current = true;
        playDonationSound();
      }
      return; // mode simulate - 1 file untuk OBS + preview, tidak perlu socket
    }

    const showDonation = (d: DonationPayload) => {
      const id = String(d?.id || d?.timestamp || '');
      // Kirim ulang webhook dengan id yang sama tetap ditampilkan (repeat).
      // Pencatatan DB tetap 1x per transaksi; di sini hanya view/alert.
      const amount = Number(d?.amount) || 0;
      if (minAmount > 0 && amount < minAmount) return;
      const amountFormatted = String(d?.amountFormatted || `Rp ${amount.toLocaleString('id-ID')}`);
      const donor = String(d?.donorName || 'Donatur');
      const message = String(d?.message || '').trim();
      if (exitTimer.current) { clearTimeout(exitTimer.current); exitTimer.current = null; }
      if (holdTimer.current) { clearTimeout(holdTimer.current); holdTimer.current = null; }
      const item: PinnedCardItem = {
        nickname: donor,
        comment: message || fallbackMessage || 'Terima kasih!',
        profilePictureUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(donor)}&background=${accent.replace('#', '')}&color=fff&bold=true`,
        platform: String(d?.platform || ''),
        amount: showAmount ? amountFormatted : undefined,
        media: d?.mediaUrl
          ? {
              url: String(d.mediaUrl),
              type: String(d.mediaType || 'link'),
              thumbnailUrl: d.mediaThumbnailUrl ? String(d.mediaThumbnailUrl) : undefined,
              title: d.mediaTitle ? String(d.mediaTitle) : undefined,
            }
          : undefined,
      };
      liveRef.current = { card: item, exiting: false, lastId: id };
      setBadge(badgeText);
      setExiting(false);
      setCard(item);
      setCardSeq((n) => n + 1);
      playDonationSound();
      if (holdSec > 0) {
        holdTimer.current = setTimeout(() => {
          const st = liveRef.current;
          if (!st.card || st.exiting) return;
          liveRef.current = { ...st, exiting: true };
          setExiting(true);
          exitTimer.current = setTimeout(() => {
            liveRef.current = { card: null, exiting: false, lastId: st.lastId };
            setCard(null);
            setExiting(false);
          }, 380);
        }, holdSec * 1000);
      }
    };

    const socket: Socket = io(getSocketUrl(), { transports: ['websocket', 'polling'] });
    const room = privateKey || 'global';
    socket.on('connect', () => {
      setConnected(true);
      socket.emit('join-room', room);
      // Sinkronkan room; history lama tidak ditampilkan supaya OBS yang
      // di-refresh tidak menampilkan donasi lampau.
      socket.emit('donation-get', { privateKey: room, key: room });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('donation', (data: DonationPayload) => showDonation(data));
    return () => { socket.disconnect(); };
  }, [privateKey, simulate, holdSec, minAmount, badgeText, fallbackMessage, showAmount, accent, playDonationSound]);

  const fontFamily = `'${font}', sans-serif`;

  return (
    <div className="w-screen h-screen overflow-hidden bg-transparent" style={{ fontFamily }}>
      <style>{`${KEYFRAMES_CSS}${PINNED_CHAT_CSS} .pinned-font { font-family: '${font}', sans-serif; }`}</style>
      <div className="w-full h-full flex" style={posStyle as React.CSSProperties}>
        {card ? (
          <div
            className={borderFx === 'glow' ? 'pin-fx-glow' : undefined}
            style={{ '--pin-accent': fxColor } as React.CSSProperties}
          >
            <div key={`${cardSeq}-${card.nickname}`} style={{ animation: exiting ? 'pinOut 0.38s cubic-bezier(0.16,1,0.3,1) both' : `${animName} 0.45s cubic-bezier(0.16,1,0.3,1) both` }}>
              <AutoScale defaultBase={420} baseWidth={pinnedBaseWidth(theme)}>
                <PinnedChatCard
                  item={card}
                  theme={theme}
                  fontSize={fontSize}
                  accent={accent}
                  showAvatar={showAvatar}
                  showPlatform={showPlatform}
                  showTimestamp={showTimestamp}
                  timeStr={timeStr}
                  cardBg={cardBg}
                  fxColor={fxColor}
                  spinActive={spinActive}
                  kbTheme={kbTheme}
                  kbGlow={kbGlow}
                  kbCaps={kbCaps}
                  mkText={mkText}
                  mkDim={mkDim}
                  brutalistBg={brutalistBg}
                  brutalistTextColor={brutalistTextColor}
                  brutalistBadgeBg={brutalistBadgeBg}
                  brutalistBorderColor={brutalistBorderColor}
                  brutalistShadow={brutalistShadow}
                  brutalistHalftone={brutalistHalftone}
                  brutalistTail={brutalistTail}
                  brutalistItalic={brutalistItalic}
                  brutalistUppercase={brutalistUppercase}
                  charDelayMs={charDelayMs}
                  charDurationS={charDurationS}
                  typedCount={typedCount}
                  badge={badge}
                  noShadow={theme !== 'brutalist'}
                />
              </AutoScale>
            </div>
          </div>
        ) : (
          !obsMode && (
            <div className="px-3 py-1.5 bg-amber-500/20 border border-amber-500/30 rounded-full text-amber-300 text-[10px] font-black uppercase tracking-widest">
              {simulate ? 'SIMULATE' : connected ? 'Menunggu donasi masuk…' : 'Menghubungkan…'}
            </div>
          )
        )}
      </div>
    </div>
  );
}

export default function DonationDisplayPage() {
  return (
    <Suspense fallback={<div className="w-screen h-screen bg-transparent" />}>
      <DonationInner />
    </Suspense>
  );
}
