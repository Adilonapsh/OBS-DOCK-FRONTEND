'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useSearchParams } from 'next/navigation';
import { getBoolParam, getIntParam, getStringParam } from '../../_shared/utils/url';
import { useWidgetSocket } from '../../_shared/hooks/useWidgetSocket';
import { StingerCanvas, type StingerCanvasHandle } from '../components/StingerCanvas';
import {
  normalizeStingerFont,
  normalizeStingerTheme,
  normalizeStingerTrigger,
  parseStingerEmotesParam,
  stingerTriggerAllowsGift,
  stingerTriggerAllowsManual,
  STINGER_DEFAULTS,
  STINGER_MAX_LIVE_AVATARS,
} from '../config';
import { loadGoogleFont } from '../../_shared/utils/font';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

const CHECKERBOARD: CSSProperties = {
  backgroundColor: '#111827',
  backgroundImage:
    'linear-gradient(45deg, #1f2937 25%, transparent 25%), linear-gradient(-45deg, #1f2937 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1f2937 75%), linear-gradient(-45deg, transparent 75%, #1f2937 75%)',
  backgroundSize: '32px 32px',
  backgroundPosition: '0 0, 0 16px, 16px -16px, -16px 0',
};

function StingerDisplayInner() {
  const searchParams = useSearchParams();
  const params = useMemo(
    () => new URLSearchParams(searchParams.toString()),
    [searchParams],
  );

  const obsMode =
    getBoolParam(params, 'obs', false) ||
    getBoolParam(params, 'transparent', false);
  const previewMode =
    getBoolParam(params, 'preview', false) ||
    getBoolParam(params, 'simulate', false) ||
    getBoolParam(params, 'demo', false);
  const autoStart =
    getBoolParam(params, 'autoplay', true) || previewMode || !obsMode;

  const size = clamp(getIntParam(params, 'size', STINGER_DEFAULTS.size), 130, 350);
  const density = clamp(
    getIntParam(params, 'density', STINGER_DEFAULTS.density),
    200,
    550,
  );
  const speed = getStringParam(params, 'speed', STINGER_DEFAULTS.speed);
  const direction = getStringParam(
    params,
    'direction',
    STINGER_DEFAULTS.direction,
  );
  const circleAvatar = getBoolParam(
    params,
    'circle',
    STINGER_DEFAULTS.circleAvatar,
  );
  const trigger = normalizeStingerTrigger(
    getStringParam(params, 'trigger', STINGER_DEFAULTS.trigger),
  );
  const imageSource = getStringParam(
    params,
    'source',
    STINGER_DEFAULTS.imageSource,
  );
  const theme = normalizeStingerTheme(
    getStringParam(params, 'theme', STINGER_DEFAULTS.theme),
  );
  const font = normalizeStingerFont(
    getStringParam(params, 'font', STINGER_DEFAULTS.font),
  );
  const privateKey = getStringParam(
    params,
    'key',
    getStringParam(params, 'privateKey', ''),
  );
  const uploads = useMemo(
    () =>
      parseStingerEmotesParam(
        params.get('emotes') || params.get('uploads'),
      ),
    [params],
  );

  const canvasRef = useRef<StingerCanvasHandle | null>(null);
  const { socket, connected } = useWidgetSocket(privateKey);
  const [liveCount, setLiveCount] = useState(0);

  const seenJoinRef = useRef<Map<string, number>>(new Map());

  // Avatar yang sudah terkumpul disimpan di sessionStorage supaya tetap ada
  // saat Browser Source OBS di-refresh (refresh = trigger transisi). Pool
  // tetap dibatasi 60 dan dibersihkan saat sesi browser/OBS benar-benar baru.
  const avatarStorageKey = `stinger-avatars:${privateKey || 'global'}`;

  const persistAvatar = useCallback(
    (url: string) => {
      if (!url) return;
      try {
        const raw = sessionStorage.getItem(avatarStorageKey);
        const parsed = raw ? JSON.parse(raw) : [];
        const list = Array.isArray(parsed)
          ? parsed.filter((item): item is string => typeof item === 'string')
          : [];
        if (!list.includes(url)) list.push(url);
        sessionStorage.setItem(
          avatarStorageKey,
          JSON.stringify(list.slice(-STINGER_MAX_LIVE_AVATARS)),
        );
      } catch {}
    },
    [avatarStorageKey],
  );

  // Pulihkan avatar sebelum animasi autoplay berjalan.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(avatarStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      for (const url of parsed.slice(-STINGER_MAX_LIVE_AVATARS)) {
        if (typeof url === 'string') canvasRef.current?.addAvatar(url);
      }
    } catch {}
  }, [avatarStorageKey]);

  // Font tema dimuat dari Google Fonts; dipakai tema berbasis teks.
  useEffect(() => {
    loadGoogleFont(font, '400;600;800;900', 'stinger-font');
  }, [font]);

  // Live count hanya untuk badge preview (bukan bagian dari animasi).
  useEffect(() => {
    const id = window.setInterval(() => {
      setLiveCount(canvasRef.current?.getLiveCount() ?? 0);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Tombol Test di halaman settings memicu replay tanpa reload iframe.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string } | null;
      if (data?.type === 'stinger-play') canvasRef.current?.playWhenReady();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!socket) return;

    const avatarUrl = (d: Record<string, unknown>) => {
      if (typeof d.profilePictureUrl === 'string' && d.profilePictureUrl) {
        return d.profilePictureUrl;
      }
      const name = d.nickname || d.donorName || d.uniqueId;
      return name
        ? `https://ui-avatars.com/api/?name=${encodeURIComponent(String(name))}`
        : '';
    };

    const addUniqueAvatar = (url: string) => {
      if (!url) return;
      canvasRef.current?.addAvatar(url);
      persistAvatar(url);
    };

    // Join & chat hanya mengumpulkan avatar ke pool. Mereka TIDAK memicu
    // animasi; pool yang makin besar dipakai setiap kali stinger dimainkan.
    const onJoin = (d: Record<string, unknown>) => {
      const nickname = String(d.nickname || d.uniqueId || 'Someone');
      const key = String(d.uniqueId || nickname).toLowerCase();
      const now = Date.now();
      if ((seenJoinRef.current.get(key) || 0) > now - 5000) return;

      // Buang entri lama supaya map tidak tumbuh tanpa batas di stream panjang.
      if (seenJoinRef.current.size > 500) {
        for (const [seenKey, seenAt] of seenJoinRef.current) {
          if (seenAt < now - 5000) seenJoinRef.current.delete(seenKey);
        }
      }

      seenJoinRef.current.set(key, now);
      addUniqueAvatar(avatarUrl(d));
    };

    const onChat = (d: Record<string, unknown>) => {
      addUniqueAvatar(avatarUrl(d));
    };

    const onGift = (d: Record<string, unknown>) => {
      addUniqueAvatar(avatarUrl(d));
      if (stingerTriggerAllowsGift(trigger)) canvasRef.current?.playWhenReady();
    };

    const onLike = (d: Record<string, unknown>) => {
      addUniqueAvatar(avatarUrl(d));
    };

    const onDonation = (d: Record<string, unknown>) => {
      addUniqueAvatar(avatarUrl(d));
      if (stingerTriggerAllowsGift(trigger)) canvasRef.current?.playWhenReady();
    };

    // Trigger manual dari halaman settings / event eksternal lewat backend.
    const onManual = () => {
      if (!stingerTriggerAllowsManual(trigger)) return;
      canvasRef.current?.playWhenReady();
    };

    socket.on('tiktok-member', onJoin);
    socket.on('tiktok-follow', onJoin);
    socket.on('tiktok-chat', onChat);
    socket.on('tiktok-gift', onGift);
    socket.on('tiktok-like', onLike);
    socket.on('donation', onDonation);
    socket.on('stinger-play', onManual);

    return () => {
      socket.off('tiktok-member', onJoin);
      socket.off('tiktok-follow', onJoin);
      socket.off('tiktok-chat', onChat);
      socket.off('tiktok-gift', onGift);
      socket.off('tiktok-like', onLike);
      socket.off('donation', onDonation);
      socket.off('stinger-play', onManual);
    };
  }, [socket, trigger, persistAvatar]);

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html:
            'html,body{margin:0!important;padding:0!important;overflow:hidden!important;width:100vw!important;height:100vh!important;background:transparent!important}*{box-sizing:border-box}',
        }}
      />
      <div
        className="fixed inset-0 h-screen w-screen overflow-hidden"
        style={{
          ...(obsMode || previewMode ? { background: 'transparent' } : CHECKERBOARD),
          fontFamily: `'${font}', sans-serif`,
        }}
      >
        <StingerCanvas
          ref={canvasRef}
          size={size}
          density={density}
          speed={speed}
          direction={direction}
          circleAvatar={circleAvatar}
          imageSource={imageSource}
          theme={theme}
          font={font}
          uploads={uploads}
          autoPlay={autoStart}
        />

        {!obsMode && !previewMode && (
          <div className="fixed bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-black/70 px-3 py-2 backdrop-blur">
            <button
              onClick={() => canvasRef.current?.playWhenReady()}
              className="rounded-full bg-white px-3 py-1 text-[10px] font-black uppercase tracking-widest text-black"
            >
              ▶ Putar
            </button>
            <span className="text-[10px] font-black uppercase tracking-widest text-white/60">
              {connected ? 'Live' : 'Offline'} • {liveCount} avatar
            </span>
          </div>
        )}
      </div>
    </>
  );
}

export default function StingerDisplayPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-transparent" />}>
      <StingerDisplayInner />
    </Suspense>
  );
}
