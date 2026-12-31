'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { io, type Socket } from 'socket.io-client';
import { getStringParam, getIntParam, getBoolParam } from '../../_shared/utils/url';
import { getSocketUrl } from '../../_shared/utils/socket';
import { getPositionStyle } from '../../_shared/constants/positions';
import { loadGoogleFont } from '../../_shared/utils/font';
import { subtitleThemeComponents } from '../themes/registry';
import StandardTheme from '../themes/Standard';
import MarqueeTheme from '../themes/Marquee';
import DanmakuTheme from '../themes/Danmaku';
import { SUBTITLE_DEFAULTS, SUBTITLE_THEME_PRESETS, resolveSubtitleLang, resolveSubtitleTheme } from '../config';
import type { SubtitleMode } from '../themes/types';
import { SubtitleAvatar, type SubtitleAvatarName } from '../components/SubtitleAvatar';

// Web Speech API belum ada di lib.dom TypeScript - deklarasi minimal.
type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};
type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  start: () => void;
  stop: () => void;
  onstart: (() => void) | null;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const MAX_CHARS = 140;
const subscribeNoop = () => () => {};

function trimTextIfNeeded(text: string): string {
  if (text.length <= MAX_CHARS) return text;
  const sliced = text.slice(-MAX_CHARS);
  const firstSpace = sliced.indexOf(' ');
  return firstSpace > 0 ? sliced.slice(firstSpace + 1) : sliced;
}

function SubtitleInner() {
  const searchParams = useSearchParams();
  const params = useMemo(() => new URLSearchParams(searchParams.toString()), [searchParams]);

  const obsMode = getBoolParam(params, 'obs', false) || getBoolParam(params, 'transparent', false);
  const showControls = getBoolParam(params, 'controls', false);
  const simulate =
    getBoolParam(params, 'simulate', false) ||
    getBoolParam(params, 'preview', false) ||
    getBoolParam(params, 'demo', false) ||
    getBoolParam(params, 'test', false);

  const themeParam = getStringParam(params, 'theme', SUBTITLE_DEFAULTS.theme);
  const typeParam = getStringParam(params, 'type', '');
  const { type: displayType, bubble } = resolveSubtitleTheme(themeParam, typeParam);
  const mode = (getStringParam(params, 'mode', SUBTITLE_DEFAULTS.mode) === 'box' ? 'box' : 'word') as SubtitleMode;
  const fontSize = Math.max(12, Math.min(120, getIntParam(params, 'fontSize', SUBTITLE_DEFAULTS.fontSize)));
  const bgOpacity = Math.max(0, Math.min(100, getIntParam(params, 'bgOpacity', SUBTITLE_DEFAULTS.bgOpacity)));
  const timeout = Math.max(1, Math.min(60, getIntParam(params, 'timeout', SUBTITLE_DEFAULTS.timeout)));
  const langParam = getStringParam(params, 'lang', SUBTITLE_DEFAULTS.lang);
  // "auto" butuh navigator.language yang hanya ada di client. useSyncExternalStore
  // memberi snapshot default saat SSR lalu nilai hasil resolve di client tanpa
  // hydration mismatch (pola yang sama dipakai halaman settings widget).
  const lang = useSyncExternalStore(
    subscribeNoop,
    () => resolveSubtitleLang(langParam),
    () => (langParam === 'auto' ? SUBTITLE_DEFAULTS.lang : langParam),
  );
  const align = getStringParam(params, 'align', SUBTITLE_DEFAULTS.align);
  const avatar = getStringParam(params, 'avatar', SUBTITLE_DEFAULTS.avatar) as SubtitleAvatarName | 'none';
  const avatarPos = getStringParam(params, 'avatarPos', SUBTITLE_DEFAULTS.avatarPos);
  const accent = getStringParam(params, 'accent', SUBTITLE_DEFAULTS.accent);
  const textColorParam = getStringParam(params, 'textColor', '');
  const interimColorParam = getStringParam(params, 'interimColor', '');
  const maxWidth = Math.max(30, Math.min(100, getIntParam(params, 'maxWidth', SUBTITLE_DEFAULTS.maxWidth)));
  const paddingScale = Math.max(40, Math.min(250, getIntParam(params, 'pad', SUBTITLE_DEFAULTS.paddingScale)));
  const brutalistBg = getStringParam(params, 'brutalistBg', '');
  const brutalistTextColor = getStringParam(params, 'brutalistTextColor', '');
  const brutalistBorderColor = getStringParam(params, 'brutalistBorderColor', '');
  const brutalistShadow = Math.max(0, Math.min(14, getIntParam(params, 'brutalistShadow', 6)));
  const brutalistHalftone = getBoolParam(params, 'brutalistHalftone', true);
  const brutalistTail = getBoolParam(params, 'brutalistTail', true);
  const brutalistItalic = getBoolParam(params, 'brutalistItalic', true);
  const brutalistUppercase = getBoolParam(params, 'brutalistUppercase', true);
  const autostart = getBoolParam(params, 'autostart', SUBTITLE_DEFAULTS.autostart);
  const pos = getStringParam(params, 'pos', SUBTITLE_DEFAULTS.pos);

  // Room untuk trigger Automation (halaman /automation): cukup kirim transkrip
  // final. Tanpa key (mis. preview) tidak ada koneksi socket.
  const subtitleRoomKey = getStringParam(params, 'key', '') || getStringParam(params, 'privateKey', '');
  const subtitleSocketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!subtitleRoomKey) return;
    const socket = io(getSocketUrl(), {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelayMax: 5000,
    });
    subtitleSocketRef.current = socket;
    const join = () => socket.emit('join-room', subtitleRoomKey);
    socket.on('connect', join);
    return () => {
      socket.off('connect', join);
      socket.disconnect();
      if (subtitleSocketRef.current === socket) subtitleSocketRef.current = null;
    };
  }, [subtitleRoomKey]);

  const preset = SUBTITLE_THEME_PRESETS[bubble] || SUBTITLE_THEME_PRESETS.standard;
  const textColor = textColorParam || preset.text;
  const interimColor = interimColorParam || preset.interim;

  const BubbleTheme = subtitleThemeComponents[bubble] || StandardTheme;
  const isTickerTheme = displayType !== 'standard';
  const showAvatar = avatar !== 'none' && mode === 'box' && !isTickerTheme;
  const alignClass = align === 'left' || align === 'right' ? align : 'center';

  const bubbleProps = {
    fontSize,
    textColor,
    interimColor,
    bgOpacity,
    accent,
    align: alignClass,
    paddingScale,
    brutalistBg,
    brutalistTextColor,
    brutalistBorderColor,
    brutalistShadow,
    brutalistHalftone,
    brutalistTail,
    brutalistItalic,
    brutalistUppercase,
  } as const;

  const [finalText, setFinalText] = useState(simulate ? 'Halo semuanya!' : '');
  const [interimText, setInterimText] = useState(simulate ? 'Ini preview subtitle realtime.' : '');
  const [finalChunk, setFinalChunk] = useState(simulate ? 'Halo semuanya!' : '');
  const [finalChunkId, setFinalChunkId] = useState(simulate ? 1 : 0);
  const [visible, setVisible] = useState(simulate);
  const [listening, setListening] = useState(false);
  const [talking, setTalking] = useState(simulate);
  const [error, setError] = useState('');
  const [micMode, setMicMode] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const listeningRef = useRef(false);
  const manuallyStoppedRef = useRef(false);
  const demoActiveRef = useRef(simulate);
  const finalBufferRef = useRef('');
  const clearTimerRef = useRef<number | null>(null);
  const innerClearTimerRef = useRef<number | null>(null);
  const timeoutMsRef = useRef(timeout * 1000);
  const talkingTimerRef = useRef<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    timeoutMsRef.current = timeout * 1000;
  }, [timeout]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    loadGoogleFont('Plus Jakarta Sans', '600;700;800', 'subtitle-font');
  }, []);

  const markTalking = useCallback((ms = 450) => {
    setTalking(true);
    if (talkingTimerRef.current) window.clearTimeout(talkingTimerRef.current);
    talkingTimerRef.current = window.setTimeout(() => setTalking(false), ms);
  }, []);

  const stopMicMonitor = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setTalking(false);
  }, []);

  const startMicMonitor = useCallback(async () => {
    if (avatar === 'none' || analyserRef.current) return;
    try {
      if (!navigator.mediaDevices?.getUserMedia) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const ctx = new Ctx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      streamRef.current = stream;
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        const activeAnalyser = analyserRef.current;
        if (!activeAnalyser || !listeningRef.current) return;
        activeAnalyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        setTalking(sum / data.length > 14);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Fallback: mulut avatar tetap bergerak tiap ada hasil interim (lihat onresult).
    }
  }, [avatar]);

  const clearSubtitleText = useCallback(() => {
    setVisible(false);
    if (innerClearTimerRef.current) window.clearTimeout(innerClearTimerRef.current);
    innerClearTimerRef.current = window.setTimeout(() => {
      finalBufferRef.current = '';
      setFinalText('');
      setInterimText('');
    }, 260);
  }, []);

  const resetClearTimer = useCallback(() => {
    if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current);
    if (innerClearTimerRef.current) window.clearTimeout(innerClearTimerRef.current);
    if (demoActiveRef.current || isTickerTheme) return;
    clearTimerRef.current = window.setTimeout(() => {
      clearSubtitleText();
    }, timeoutMsRef.current);
  }, [clearSubtitleText, isTickerTheme]);

  const ensureRecognition = useCallback(() => {
    if (recognitionRef.current) return recognitionRef.current;
    if (typeof window === 'undefined') return null;
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setError('Browser/OBS ini belum mendukung Web Speech API. Pakai Chrome/Edge atau OBS versi terbaru.');
      return null;
    }

    const recog = new Ctor();
    recog.continuous = true;
    recog.interimResults = true;
    recog.maxAlternatives = 1;
    recog.lang = lang;

    recog.onstart = () => {
      listeningRef.current = true;
      setListening(true);
      setError('');
      startMicMonitor();
    };

    recog.onresult = (event) => {
      let interim = '';
      let newFinal = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || '';
        if (result.isFinal) newFinal += `${transcript} `;
        else interim += transcript;
      }

      if (newFinal) {
        const merged = `${(finalBufferRef.current + newFinal).trim()} `;
        // Ticker tidak memotong depan teks agar kereta tidak bergeser/glitch.
        finalBufferRef.current = displayType === 'ticker' ? merged : trimTextIfNeeded(merged);
        const chunk = newFinal.trim();
        if (chunk) {
          setFinalChunk(chunk);
          setFinalChunkId((v) => v + 1);
          // Kirim hanya hasil final (bukan interim) ke engine Automation.
          // Hanya transkrip baru, bukan buffer akumulasi, supaya setiap ucapan
          // dievaluasi sekali dan tidak memicu ulang perintah lama.
          if (subtitleRoomKey) {
            subtitleSocketRef.current?.emit('subtitle-transcript', {
              privateKey: subtitleRoomKey,
              text: chunk,
            });
          }
        }
      }

      const displayFinal = (displayType === 'ticker' ? finalBufferRef.current : trimTextIfNeeded(finalBufferRef.current)).trim();
      setFinalText(displayFinal);
      setInterimText(interim.trim());

      if (displayFinal || interim.trim()) {
        setVisible(true);
        resetClearTimer();
        if (!analyserRef.current) markTalking();
      }
    };

    recog.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        listeningRef.current = false;
        setListening(false);
        stopMicMonitor();
        setError('Izin mikrofon ditolak. Aktifkan akses Mic di browser / OBS Interact lalu coba lagi.');
      } else if (event.error === 'network') {
        setError('Koneksi internet terputus. Speech-to-text butuh internet aktif.');
      } else {
        setError(`Info audio: ${event.error}`);
      }
    };

    recog.onend = () => {
      if (listeningRef.current) {
        // Speech recognition berhenti sendiri setelah hening - sambung lagi.
        try {
          recog.start();
        } catch {
          /* start terlalu cepat - abaikan */
        }
      } else {
        setListening(false);
        stopMicMonitor();
      }
    };

    recognitionRef.current = recog;
    return recog;
  }, [lang, markTalking, resetClearTimer, startMicMonitor, stopMicMonitor, displayType, subtitleRoomKey]);

  const startListening = useCallback(() => {
    setError('');
    manuallyStoppedRef.current = false;
    demoActiveRef.current = false;
    setMicMode(true);
    if (simulate) {
      finalBufferRef.current = '';
      setFinalText('');
      setInterimText('');
      setFinalChunk('');
      setFinalChunkId((v) => v + 1);
      setVisible(false);
    }
    const recog = ensureRecognition();
    if (!recog) return;
    recog.lang = lang;
    listeningRef.current = true;
    try {
      recog.start();
    } catch {
      // Sudah berjalan / start terlalu cepat - biarkan onstart yang mengatur state.
    }
  }, [ensureRecognition, lang, simulate]);

  const stopListening = useCallback(() => {
    manuallyStoppedRef.current = true;
    listeningRef.current = false;
    setListening(false);
    try {
      recognitionRef.current?.stop();
    } catch {
      /* noop */
    }
    stopMicMonitor();
    if (simulate) {
      demoActiveRef.current = true;
      setMicMode(false);
      setFinalText('Halo semuanya!');
      setInterimText('Ini preview subtitle realtime.');
      setFinalChunk('Halo semuanya!');
      setFinalChunkId((v) => v + 1);
      setVisible(true);
    }
  }, [simulate, stopMicMonitor]);

  // Di OBS (?obs=1) mic selalu auto start tanpa perlu klik tombol.
  // Preview (?simulate=1) tetap manual lewat tombol Mulai Mic.
  const autoStartEnabled = autostart || obsMode;
  useEffect(() => {
    if (simulate || !autoStartEnabled || manuallyStoppedRef.current) return;
    const t = window.setTimeout(() => startListening(), 400);
    return () => window.clearTimeout(t);
  }, [autoStartEnabled, simulate, startListening]);

  // Kalau browser/OBS memblokir start tanpa gesture, coba lagi pada klik pertama.
  useEffect(() => {
    if (simulate || !obsMode) return;
    const retry = () => {
      if (!listeningRef.current && !manuallyStoppedRef.current) startListening();
    };
    window.addEventListener('pointerdown', retry);
    window.addEventListener('keydown', retry);
    return () => {
      window.removeEventListener('pointerdown', retry);
      window.removeEventListener('keydown', retry);
    };
  }, [obsMode, simulate, startListening]);

  // Simulasi: avatar bicara bergantian supaya preview terasa hidup.
  useEffect(() => {
    if (!simulate || micMode) return;
    const t = window.setInterval(() => setTalking((v) => !v), 700);
    return () => {
      window.clearInterval(t);
      setTalking(false);
    };
  }, [simulate, micMode]);

  // Simulasi tema ticker: suplai kalimat contoh supaya preview terus hidup.
  useEffect(() => {
    if (!simulate || !isTickerTheme) return;
    const samples = [
      'Halo semuanya!',
      'Selamat datang di stream malam ini.',
      'Jangan lupa follow dan share ya.',
      'Terima kasih sudah mampir!',
    ];
    let i = 0;
    const push = () => {
      const text = samples[i % samples.length];
      i += 1;
      if (displayType === 'ticker') {
        setFinalText(text);
        setInterimText('');
        setVisible(true);
      } else {
        setFinalChunk(text);
        setFinalChunkId((v) => v + 1);
      }
    };
    const first = window.setTimeout(push, 1600);
    const timer = window.setInterval(push, 4600);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [simulate, isTickerTheme, displayType]);

  // Cleanup saat unmount.
  useEffect(() => {
    return () => {
      listeningRef.current = false;
      try {
        recognitionRef.current?.stop();
      } catch {
        /* noop */
      }
      if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current);
      if (innerClearTimerRef.current) window.clearTimeout(innerClearTimerRef.current);
      if (talkingTimerRef.current) window.clearTimeout(talkingTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  const controlsQuiet = listening && !error;

  return (
    <div
      className="subtitle-root"
      style={{ ...getPositionStyle(pos), padding: '6vh 3vw 7vh' }}
    >
      <style>{`
        html, body {
          margin: 0; padding: 0; overflow: hidden;
          background: transparent !important;
        }
        .subtitle-root {
          position: fixed; inset: 0; overflow: hidden; user-select: none;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          background: transparent;
        }
        .subtitle-stage {
          display: flex; justify-content: inherit; align-items: inherit;
          opacity: 0; transform: translateY(14px); pointer-events: none;
          transition: opacity 0.25s cubic-bezier(0.16, 1, 0.3, 1), transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
          max-width: 100%;
        }
        .subtitle-stage.is-visible { opacity: 1; transform: translateY(0); }
        .subtitle-stack {
          display: flex; flex-direction: row; align-items: flex-end; justify-content: center;
          gap: 16px; max-width: 100%;
        }
        .subtitle-stack.align-left { text-align: left; }
        .subtitle-stack.align-center { text-align: center; }
        .subtitle-stack.align-right { text-align: right; }
        .subtitle-stack.avatar-right { flex-direction: row-reverse; }
        .subtitle-stack.avatar-center { flex-direction: column; align-items: center; }
        .subtitle-stack.avatar-center.align-left { align-items: flex-start; }
        .subtitle-stack.avatar-center.align-right { align-items: flex-end; }
        .subtitle-theme-host { max-width: 100%; min-width: 0; }
        .subtitle-avatar {
          flex-shrink: 0; width: 2.45em; height: 2.45em;
          display: flex; align-items: center; justify-content: center;
          transform-origin: bottom center;
          filter: drop-shadow(0 8px 16px rgba(0, 0, 0, 0.45));
        }
        .subtitle-avatar .mouth-open { display: none; }
        .subtitle-avatar.is-talking .mouth-closed { display: none; }
        .subtitle-avatar.is-talking .mouth-open { display: block; }
        .subtitle-avatar.is-idle { animation: subtitle-idle-float 2.8s ease-in-out infinite; }
        .subtitle-avatar.is-talking { animation: subtitle-talk-bounce 0.32s ease-in-out infinite; }
        @keyframes subtitle-talk-bounce {
          0%, 100% { transform: translateY(0) scale(1, 1) rotate(0deg); }
          35% { transform: translateY(-7px) scale(1.04, 0.97) rotate(-2deg); }
          70% { transform: translateY(-4px) scale(0.98, 1.03) rotate(2deg); }
        }
        @keyframes subtitle-idle-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-3px); }
        }
        @keyframes subtitle-word-pop {
          0% { opacity: 0; transform: translateY(12px) scale(0.86); }
          65% { transform: translateY(-2px) scale(1.03); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        .word-chip.animate-pop { animation: subtitle-word-pop 0.26s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        @keyframes subtitle-mic-pulse {
          0% { transform: scale(0.85); opacity: 0.9; }
          70% { transform: scale(1.6); opacity: 0; }
          100% { transform: scale(1.6); opacity: 0; }
        }
        .subtitle-controls {
          position: fixed; top: 14px; left: 50%; transform: translateX(-50%);
          display: flex; align-items: center; gap: 10px; z-index: 80;
          max-width: min(94vw, 900px);
          padding: 8px 12px; border-radius: 999px;
          background: rgba(10, 15, 25, 0.88); border: 1px solid rgba(255, 255, 255, 0.14);
          color: #e2e8f0; backdrop-filter: blur(12px);
          box-shadow: 0 12px 30px rgba(0, 0, 0, 0.5);
          font-size: 12px; font-weight: 600;
          opacity: 0.92; transition: opacity 0.2s ease;
        }
        .subtitle-controls.is-quiet { opacity: 0.25; }
        .subtitle-controls.is-quiet:hover { opacity: 1; }
        .subtitle-controls.is-obs { opacity: 0.18; }
        .subtitle-controls.is-obs:hover { opacity: 1; }
        .subtitle-controls.has-error { opacity: 1; }
        .subtitle-controls button {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 6px 12px; border-radius: 999px; border: none;
          font-size: 11px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase;
          cursor: pointer; color: #052e22; background: #34d399;
          transition: background 0.15s ease;
        }
        .subtitle-controls button:hover { background: #6ee7b7; }
        .subtitle-controls button.is-stop { background: #f87171; color: #450a0a; }
        .subtitle-controls button.is-stop:hover { background: #fca5a5; }
        .subtitle-dot {
          position: relative; width: 9px; height: 9px; border-radius: 50%;
          background: #ef4444; flex-shrink: 0;
        }
        .subtitle-dot.is-live { background: #34d399; }
        .subtitle-dot.is-live::after {
          content: ''; position: absolute; inset: -4px; border-radius: 50%;
          border: 2px solid rgba(52, 211, 153, 0.6);
          animation: subtitle-mic-pulse 1.5s cubic-bezier(0.215, 0.61, 0.355, 1) infinite;
        }
        .subtitle-lang { font-size: 10px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #94a3b8; }
        .subtitle-error { font-size: 10.5px; font-weight: 600; color: #fecaca; max-width: 460px; line-height: 1.35; }
        .subtitle-obs-error {
          position: fixed; top: 16px; left: 50%; transform: translateX(-50%); z-index: 30;
          padding: 8px 14px; border-radius: 12px; background: rgba(69, 10, 10, 0.92);
          border: 1px solid rgba(248, 113, 113, 0.55); color: #fecaca;
          font-size: 11px; font-weight: 600; line-height: 1.35; text-align: center;
          max-width: min(90vw, 560px); box-shadow: 0 10px 24px rgba(0, 0, 0, 0.45);
        }
      `}</style>

      {showControls && (
        <div
          className={`subtitle-controls${controlsQuiet ? ' is-quiet' : ''}${error ? ' has-error' : ''}`}
        >
          <span className={`subtitle-dot${listening ? ' is-live' : ''}`} />
          <button type="button" onClick={listening ? stopListening : startListening} className={listening ? 'is-stop' : ''}>
            {listening ? 'Stop Mic' : 'Mulai Mic'}
          </button>
          <span className="subtitle-lang">{lang}</span>
          {error && <span className="subtitle-error">{error}</span>}
        </div>
      )}

      {!simulate && !showControls && error && (
        <div className="subtitle-obs-error">{error}</div>
      )}

      <div className={`subtitle-stage${visible ? ' is-visible' : ''}`}>
        <div
          className={`subtitle-stack align-${alignClass}${showAvatar ? ` avatar-${avatarPos === 'right' ? 'right' : avatarPos === 'center' ? 'center' : 'left'}` : ''}`}
          style={{ fontSize: `${fontSize}px`, maxWidth: isTickerTheme ? '100vw' : `${maxWidth}vw` }}
        >
          {showAvatar && (
            <div className={`subtitle-avatar ${talking ? 'is-talking' : 'is-idle'}`}>
              <SubtitleAvatar name={avatar as SubtitleAvatarName} />
            </div>
          )}
          <div className="subtitle-theme-host" style={{ textAlign: alignClass }}>
            {displayType === 'standard' && (
              <BubbleTheme
                {...bubbleProps}
                finalText={finalText}
                interimText={interimText}
                mode={mode}
                finalChunk={finalChunk}
                finalChunkId={finalChunkId}
                onRequestClear={clearSubtitleText}
              />
            )}
            {displayType === 'ticker' && (
              <MarqueeTheme
                {...bubbleProps}
                finalText={finalText}
                interimText={interimText}
                mode={mode}
                onRequestClear={clearSubtitleText}
                Bubble={BubbleTheme}
              />
            )}
            {displayType === 'fullscreen' && (
              <DanmakuTheme
                {...bubbleProps}
                finalText={finalText}
                interimText={interimText}
                mode={mode}
                finalChunk={finalChunk}
                finalChunkId={finalChunkId}
                Bubble={BubbleTheme}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SubtitleDisplayPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-transparent" />}>
      <SubtitleInner />
    </Suspense>
  );
}
