'use client';

import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import Link from 'next/link';
import {
  ExternalLink,
  GripVertical,
  Monitor,
  Play,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useStingerSettings } from './hooks/useStingerSettings';
import { useWidgetSocket } from '../_shared/hooks/useWidgetSocket';
import { useWidgetPageShell } from '../_shared/hooks/useWidgetPage';
import {
  WidgetPageModals,
  toggleShowKey,
} from '../_shared/components/WidgetPageModals';
import { buildStingerUrl, STINGER_THEMES } from './config';
import { WidgetShell } from '../_shared/components/WidgetShell';
import { UrlBar } from '../_shared/components/UrlBar';
import { StingerSettingsForm } from './components/StingerSettingsForm';

const CHECKERBOARD: CSSProperties = {
  backgroundColor: '#111827',
  backgroundImage:
    'linear-gradient(45deg, #1f2937 25%, transparent 25%), linear-gradient(-45deg, #1f2937 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1f2937 75%), linear-gradient(-45deg, transparent 75%, #1f2937 75%)',
  backgroundSize: '28px 28px',
  backgroundPosition: '0 0, 0 14px, 14px -14px, -14px 0',
};

function StingerSettingsInner() {
  const { state, update, reset, privateKey, loadFromUrl } = useStingerSettings();
  const shell = useWidgetPageShell(loadFromUrl);
  const { socket } = useWidgetSocket(privateKey);

  const widgetUrl = useMemo(
    () =>
      buildStingerUrl(
        typeof window !== 'undefined'
          ? `${window.location.origin}/widgets/stinger/display`
          : '',
        state,
      ) + (privateKey ? `&key=${privateKey}` : ''),
    [state, privateKey],
  );
  const obsUrl = useMemo(() => `${widgetUrl}&obs=1`, [widgetUrl]);
  const previewBase = useMemo(
    () => buildStingerUrl('/widgets/stinger/display', state),
    [state],
  );
  const previewUrl = useMemo(
    () =>
      `${previewBase}${previewBase.includes('?') ? '&' : '?'}preview=1&autoplay=1`,
    [previewBase],
  );

  // Slider bisa berubah cepat; debounce reload iframe supaya tidak spam.
  const [debouncedPreview, setDebouncedPreview] = useState(previewUrl);
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedPreview(previewUrl), 300);
    return () => window.clearTimeout(id);
  }, [previewUrl]);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const replay = () => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.postMessage({ type: 'stinger-play' }, window.location.origin);
    } else {
      setDebouncedPreview(
        `${previewUrl}${previewUrl.includes('?') ? '&' : '?'}t=${Date.now()}`,
      );
    }
  };

  // Trigger manual untuk Browser Source OBS di room yang sama + preview lokal.
  const triggerObs = () => {
    socket?.emit('stinger-play', { privateKey });
    replay();
  };

  return (
    <>
      <WidgetShell
        sidebarOpen={shell.sidebarOpen}
        setSidebarOpen={shell.setSidebarOpen}
        user={shell.user}
        headerIcon={<Sparkles className="w-4 h-4 text-white" />}
        title="Stinger Transition"
        subtitle="Transisi emote / avatar penonton full-screen untuk OBS"
        headerActions={
          <>
            <button
              onClick={() => shell.setShowDefaultsConfirm(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 btn-secondary border rounded-xl text-[10px] font-black uppercase"
            >
              <RefreshCw className="w-3 h-3" /> Defaults
            </button>
            <button
              onClick={() => shell.setShowLoadPopup(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 btn-secondary border rounded-xl text-[10px] font-black uppercase"
            >
              Load URL
            </button>
            <a
              href={previewUrl}
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 btn-primary rounded-xl text-[10px] font-black uppercase"
            >
              <ExternalLink className="w-3 h-3" /> Preview
            </a>
          </>
        }
        urlBar={
          <UrlBar
            obsUrl={obsUrl}
            showKey={shell.showKey}
            onToggleKey={() => toggleShowKey(shell, obsUrl)}
            copied={shell.copied}
            onCopy={() => shell.copy(obsUrl)}
          />
        }
        settingsPanel={
          <StingerSettingsForm
            state={state}
            update={update}
            reset={reset}
            onCopy={() => shell.copy(obsUrl)}
            onTriggerObs={triggerObs}
          />
        }
        previewPanel={
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2">
                <Monitor className="w-4 h-4 text-white" /> Preview •{' '}
                {STINGER_THEMES.find((t) => t.value === state.theme)?.label ?? state.theme} •{' '}
                {state.direction} • {state.speed}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={replay}
                  className="h-8 px-3 btn-primary rounded-xl text-[10px] font-black uppercase flex items-center gap-1.5"
                >
                  <Play className="w-3 h-3" /> Test
                </button>
                <span className="text-[10px] font-mono text-gray-500 hidden sm:inline">
                  {state.size}px • {state.density} emote
                </span>
              </div>
            </div>

            <div className="flex-1 flex min-h-0">
              <div
                className="relative w-full h-full min-h-[320px] rounded-2xl overflow-hidden border border-white/10 shadow-2xl"
                style={CHECKERBOARD}
              >
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none opacity-40 p-6 text-center">
                  <p className="text-lg sm:text-2xl font-bold text-slate-300 tracking-wider uppercase">
                    Area Transparan (Alpha Channel)
                  </p>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    Layar stream kamu akan terlihat di area kotak-kotak ini
                  </p>
                </div>
                <iframe
                  ref={iframeRef}
                  key={debouncedPreview}
                  src={debouncedPreview}
                  className="absolute inset-0 w-full h-full border-0 bg-transparent"
                  title="stinger-preview"
                />
              </div>
            </div>

            <div className="mt-2 text-[10px] text-gray-500 text-center">
              Preview penuh memakai latar kotak-kotak. OBS Browser Source tetap transparan 1920×1080.
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-[10px]">
              <a
                href={obsUrl}
                target="_blank"
                className="h-9 btn-primary rounded-xl font-black uppercase flex items-center justify-center gap-1.5"
              >
                <Monitor className="w-3 h-3" /> Buka OBS
              </a>
              <Link
                href="/widgets"
                className="h-9 btn-secondary border rounded-xl font-black uppercase flex items-center justify-center gap-1.5"
              >
                Widgets
              </Link>
              <button
                onClick={() => window.open(previewUrl, '_blank')}
                className="h-9 btn-secondary border rounded-xl font-black uppercase flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3 h-3" /> Popout
              </button>
            </div>

            <a
              href={obsUrl}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', obsUrl);
                e.dataTransfer.setData('text/uri-list', obsUrl);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              title="Tahan & drag langsung ke OBS Sources"
              className="mt-2 h-9 flex items-center justify-center gap-1.5 btn-primary border border-dashed border-zinc-300 rounded-xl text-[10px] font-black uppercase cursor-grab active:cursor-grabbing select-none"
            >
              <GripVertical className="w-3.5 h-3.5" /> Drag ke OBS
            </a>
          </>
        }
      />

      <WidgetPageModals shell={shell} onReset={reset} />
    </>
  );
}

export default function StingerPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0a0a0a] grid place-items-center text-gray-500">
          Loading...
        </div>
      }
    >
      <StingerSettingsInner />
    </Suspense>
  );
}
