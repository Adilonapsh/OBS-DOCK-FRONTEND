'use client';

import { useMemo, useState, useSyncExternalStore, Suspense } from 'react';
import Link from 'next/link';
import { Captions, ExternalLink, GripVertical, Monitor, RefreshCw } from 'lucide-react';
import { useSubtitleSettings } from './hooks/useSubtitleSettings';
import { useWidgetPageShell } from '../_shared/hooks/useWidgetPage';
import { WidgetPageModals, toggleShowKey } from '../_shared/components/WidgetPageModals';
import { buildSubtitleUrl, SUBTITLE_THEMES, SUBTITLE_TYPES } from './config';
import { WidgetShell } from '../_shared/components/WidgetShell';
import { UrlBar } from '../_shared/components/UrlBar';
import { SubtitleSettingsForm } from './components/SubtitleSettingsForm';

function SubtitleSettingsInner() {
  const { state, update, reset, privateKey, loadFromUrl } = useSubtitleSettings();
  const shell = useWidgetPageShell(loadFromUrl);
  const [previewNonce, setPreviewNonce] = useState(0);
  // Origin baru tersedia di client - render awal pakai snapshot kosong supaya
  // tidak hydration mismatch dengan HTML dari server.
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => '',
  );

  const widgetUrl = useMemo(
    () =>
      buildSubtitleUrl(
        origin ? `${origin}/widgets/subtitle/display` : '',
        state,
      ) + (privateKey ? `&key=${privateKey}` : ''),
    [state, privateKey, origin],
  );
  const obsUrl = useMemo(() => `${widgetUrl}&obs=1`, [widgetUrl]);
  const previewUrl = useMemo(
    () => `${buildSubtitleUrl('/widgets/subtitle/display', state)}&simulate=1&controls=1&t=${previewNonce}`,
    [state, previewNonce],
  );

  const handleCopy = () => shell.copy(obsUrl);
  const typeLabel = SUBTITLE_TYPES.find((t) => t.value === state.type)?.label ?? state.type;
  const bubbleLabel = SUBTITLE_THEMES.find((t) => t.value === state.theme)?.label ?? state.theme;

  return (
    <>
      <WidgetShell
        sidebarOpen={shell.sidebarOpen}
        setSidebarOpen={shell.setSidebarOpen}
        user={shell.user}
        headerIcon={<Captions className="w-4 h-4 text-white" />}
        title="Realtime Subtitle"
        subtitle="Speech-to-text live subtitle + avatar PNGTuber reaktif untuk OBS"
        headerActions={
          <>
            <button onClick={() => shell.setShowDefaultsConfirm(true)} className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 btn-secondary border rounded-xl text-[10px] font-black uppercase "><RefreshCw className="w-3 h-3" /> Defaults</button>
            <button onClick={() => shell.setShowLoadPopup(true)} className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 btn-secondary border rounded-xl text-[10px] font-black uppercase ">Load URL</button>
            <button onClick={() => setPreviewNonce((n) => n + 1)} className="inline-flex items-center gap-1.5 px-3 py-1.5 btn-secondary border rounded-xl text-[10px] font-black uppercase ">Test Teks</button>
            <a href={previewUrl} target="_blank" className="inline-flex items-center gap-1.5 px-3 py-1.5 btn-primary rounded-xl text-[10px] font-black uppercase "><ExternalLink className="w-3 h-3" /> Preview</a>
          </>
        }
        urlBar={<UrlBar obsUrl={obsUrl} showKey={shell.showKey} onToggleKey={() => toggleShowKey(shell, obsUrl)} copied={shell.copied} onCopy={handleCopy} />}
        settingsPanel={<SubtitleSettingsForm state={state} update={update} reset={reset} privateKey={privateKey} onCopy={handleCopy} />}
        previewPanel={
          <>
            <div className="flex items-center justify-between mb-3">
              <div className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Monitor className="w-4 h-4 text-white" /> Preview - {bubbleLabel} • {typeLabel.split(' - ')[0]}</div>
              <span className="text-[10px] font-mono text-gray-500 hidden sm:inline">{state.lang} • {state.fontSize}px • OBS = transparan</span>
            </div>
            <div className="flex-1 bg-black border border-white/10 rounded-2xl overflow-hidden relative shadow-2xl min-h-[360px]">
              <iframe
                key={previewUrl}
                src={previewUrl}
                className="absolute inset-0 w-full h-full border-0 bg-transparent"
                title="subtitle-preview"
                allow="microphone"
              />
            </div>
            <div className="mt-2 text-[10px] text-gray-500 text-center">Preview simulasi. Klik <span className="text-white font-bold">Mulai Mic</span> di dalam preview untuk tes suara asli.</div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-[10px]">
              <a href={obsUrl} target="_blank" className="h-9 btn-primary rounded-xl font-black uppercase flex items-center justify-center gap-1.5"><Monitor className="w-3 h-3" /> Buka OBS</a>
              <Link href="/widgets" className="h-9 btn-secondary border rounded-xl font-black uppercase flex items-center justify-center gap-1.5 ">Widgets</Link>
              <button onClick={() => window.open(previewUrl, '_blank')} className="h-9 btn-secondary border rounded-xl font-black uppercase flex items-center justify-center gap-1.5 "><ExternalLink className="w-3 h-3" /> Popout Style</button>
            </div>
            <a
              href={obsUrl}
              draggable
              onDragStart={(e) => { e.dataTransfer.setData('text/plain', obsUrl); e.dataTransfer.setData('text/uri-list', obsUrl); e.dataTransfer.effectAllowed = 'copy'; }}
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

export default function SubtitlePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0a0a] grid place-items-center text-gray-500">Loading...</div>}>
      <SubtitleSettingsInner />
    </Suspense>
  );
}
