'use client';

import { useCallback, useEffect, useMemo, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ExternalLink, Monitor, Sparkles, RefreshCw, GripVertical, MessageSquare } from 'lucide-react';
import { gooeyToast } from 'goey-toast';
import { useChatSettings } from './hooks/useChatSettings';
import { useWidgetPageShell } from '../_shared/hooks/useWidgetPage';
import { WidgetPageModals, toggleShowKey } from '../_shared/components/WidgetPageModals';
import { buildChatUrl } from './config';
import { WidgetShell } from '../_shared/components/WidgetShell';
import { UrlBar } from '../_shared/components/UrlBar';
import { ChatSettingsForm } from './components/ChatSettingsForm';
import { KEYFRAMES_CSS } from '../_shared/constants/animations';
import { useCustomThemes } from './custom/useCustomThemes';
import { decodeCustomTheme, encodeCustomTheme } from './custom/codec';
import { CUSTOM_THEME_LIMITS } from './custom/types';

function ChatSettingsInner() {
  const { state, update, reset, privateKey, loadFromUrl: loadSettingsFromUrl } = useChatSettings();
  const searchParams = useSearchParams();
  const urlSearch = searchParams?.toString() || '';
  const custom = useCustomThemes();
  const { loaded: customLoaded, activeTheme, upsertFromPayload } = custom;

  const [encodedCustom, setEncodedCustom] = useState<{ id: string; sig: string; value: string } | null>(null);
  const [customEncoding, setCustomEncoding] = useState(false);

  // Impor tema custom dari parameter `ct` saat halaman dibuka lewat URL.
  useEffect(() => {
    if (!customLoaded || state.theme !== 'custom') return;
    const ct = new URLSearchParams(urlSearch).get('ct');
    if (!ct) return;
    let alive = true;
    decodeCustomTheme(ct)
      .then((theme) => { if (alive) upsertFromPayload(theme); })
      .catch(() => {});
    return () => { alive = false; };
  }, [customLoaded, state.theme, urlSearch, upsertFromPayload]);

  const handleLoadFromUrl = useCallback((url: string) => {
    const parsed = new URL(url);
    loadSettingsFromUrl(url);
    const ct = parsed.searchParams.get('ct');
    if (ct) {
      decodeCustomTheme(ct)
        .then((theme) => upsertFromPayload(theme))
        .catch(() => gooeyToast.error('Kode tema custom di URL tidak valid.'));
    }
  }, [loadSettingsFromUrl, upsertFromPayload]);

  const shell = useWidgetPageShell(handleLoadFromUrl);

  const activeCodeSig = activeTheme
    ? [activeTheme.id, activeTheme.name, activeTheme.html, activeTheme.css, activeTheme.js].join('\u0000')
    : '';

  // Encode tema aktif ke payload URL (debounce agar tidak encode tiap ketukan).
  useEffect(() => {
    if (state.theme !== 'custom' || !activeTheme) {
      setEncodedCustom(null);
      setCustomEncoding(false);
      return;
    }
    let alive = true;
    setCustomEncoding(true);
    const theme = activeTheme;
    const sig = activeCodeSig;
    const timer = setTimeout(() => {
      encodeCustomTheme(theme)
        .then((value) => {
          if (!alive) return;
          setEncodedCustom({ id: theme.id, sig, value });
          setCustomEncoding(false);
        })
        .catch(() => {
          if (!alive) return;
          setEncodedCustom(null);
          setCustomEncoding(false);
        });
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [state.theme, activeTheme, activeCodeSig]);

  // `usableCt` = payload terakhir untuk tema aktif (tetap dipakai preview selama encode ulang).
  // `readyCt` = payload yang sudah sesuai kode terbaru (wajib untuk copy URL OBS).
  const usableCt = state.theme === 'custom' && activeTheme && encodedCustom
    && encodedCustom.id === activeTheme.id
    ? encodedCustom.value
    : '';
  const readyCt = usableCt && activeTheme && encodedCustom?.sig === activeCodeSig ? usableCt : '';
  const ctForUrl = usableCt && usableCt.length <= CUSTOM_THEME_LIMITS.maxUrlParam ? usableCt : '';

  const widgetUrl = useMemo(() => {
    const u = buildChatUrl(
      typeof window !== 'undefined' ? `${window.location.origin}/widgets/chat/display` : '',
      state,
      state.theme === 'custom' && ctForUrl ? { ct: ctForUrl } : undefined,
    );
    return u + (privateKey ? `&key=${privateKey}` : '');
  }, [state, privateKey, ctForUrl]);
  const obsUrl = useMemo(() => `${widgetUrl}&obs=1`, [widgetUrl]);
  const previewUrl = useMemo(() => buildChatUrl(
    '/widgets/chat/display',
    state,
    state.theme === 'custom' && ctForUrl ? { ct: ctForUrl } : undefined,
  ), [state, ctForUrl]);
  const simulateUrl = useMemo(() => `${previewUrl}${previewUrl.includes('?') ? '&' : '?'}simulate=1`, [previewUrl]);

  const handleCopy = () => {
    if (state.theme === 'custom') {
      if (!activeTheme) {
        gooeyToast.error('Tema custom belum siap.');
        return;
      }
      if (customEncoding || !readyCt) {
        gooeyToast.error('Kode tema custom sedang diproses. Coba lagi sebentar.');
        return;
      }
      if (usableCt.length > CUSTOM_THEME_LIMITS.maxUrlParam) {
        gooeyToast.error('URL OBS terlalu panjang. Ringkas CSS/JS tema custom.');
        return;
      }
    }
    shell.copy(obsUrl);
  };

  return (
    <>
      <style>{KEYFRAMES_CSS}</style>
      <WidgetShell
        sidebarOpen={shell.sidebarOpen}
        setSidebarOpen={shell.setSidebarOpen}
        user={shell.user}
        headerIcon={<MessageSquare className="w-4 h-4 text-white" />}
        title="Chat Overlay"
        subtitle="TikTok + Streamer.bot (Twitch / YouTube / Kick) - via server.ts tiktok-chat"
        headerActions={
          <>
            <button onClick={() => shell.setShowDefaultsConfirm(true)} className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 btn-secondary border rounded-xl text-[10px] font-black uppercase "><RefreshCw className="w-3 h-3" /> Defaults</button>
            <button onClick={() => shell.setShowLoadPopup(true)} className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 btn-secondary border rounded-xl text-[10px] font-black uppercase ">Load URL</button>
            <a href={previewUrl} target="_blank" className="inline-flex items-center gap-1.5 px-3 py-1.5 btn-primary rounded-xl text-[10px] font-black uppercase "><ExternalLink className="w-3 h-3" /> Preview</a>
          </>
        }
        urlBar={<UrlBar obsUrl={obsUrl} showKey={shell.showKey} onToggleKey={() => toggleShowKey(shell, obsUrl)} copied={shell.copied} onCopy={handleCopy} />}
        settingsPanel={
          <ChatSettingsForm
            state={state}
            update={update}
            reset={reset}
            privateKey={privateKey}
            onCopy={handleCopy}
            customThemes={custom}
            customUrlLength={usableCt.length}
            customEncoding={customEncoding}
            customUrlReady={!!readyCt && usableCt.length <= CUSTOM_THEME_LIMITS.maxUrlParam}
            customPreviewSrc={simulateUrl}
            customPreviewHref={previewUrl}
            customObsHref={obsUrl}
          />
        }
        previewPanel={
          <>
            <div className="flex items-center justify-between mb-3">
              <div className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Monitor className="w-4 h-4 text-white" /> Preview - {state.theme === 'custom' && activeTheme ? `custom: ${activeTheme.name || 'Custom'}` : `${state.theme} • ${state.anim}`}</div>
              <span className="text-[10px] font-mono text-gray-500 hidden sm:inline">{state.font} • {state.maxMessages} msgs • OBS = data real</span>
            </div>
            <div className="flex-1 bg-black border border-white/10 rounded-2xl overflow-hidden relative shadow-2xl min-h-[360px]">
              <iframe key={simulateUrl} src={simulateUrl} className="absolute inset-0 w-full h-full border-0 bg-transparent" title="chat-preview" />
            </div>
            <div className="mt-2 text-[10px] text-gray-500 text-center">Preview simulasi live - data dummy mengalir seperti real (animasi masuk + keluar). Data real hanya di OBS (<code className="bg-white/10 px-1 rounded text-white">…/chat/display?obs=1</code>) yang terhubung via socket.</div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-[10px]">
              <a href={obsUrl} target="_blank" className="h-9 btn-primary rounded-xl font-black uppercase flex items-center justify-center gap-1.5"><Monitor className="w-3 h-3" /> Buka OBS (real)</a>
              <Link href="/widgets" className="h-9 btn-secondary border rounded-xl font-black uppercase flex items-center justify-center gap-1.5 ">Widgets</Link>
              <button onClick={() => window.open(previewUrl, '_blank')} className="h-9 btn-secondary border rounded-xl font-black uppercase flex items-center justify-center gap-1.5 "><ExternalLink className="w-3 h-3" /> Popout Style</button>
            </div>
          </>
        }
      />

      <WidgetPageModals shell={shell} onReset={reset} />
    </>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0a0a] grid place-items-center text-gray-500">Loading...</div>}>
      <ChatSettingsInner />
    </Suspense>
  );
}
