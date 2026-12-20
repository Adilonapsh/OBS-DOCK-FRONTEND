'use client';
import { useEffect, useState, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Sidebar from '../../components/Sidebar';
import { useWidgetPageShell } from '../_shared/hooks/useWidgetPage';
import { WidgetPageModals, toggleShowKey } from '../_shared/components/WidgetPageModals';
import { Copy, Check, ExternalLink, Monitor, Palette, Music, Image as ImageIcon, Sparkles, ArrowLeft, RefreshCw, Settings2, Menu, Mic2, GripVertical, Eye, EyeOff } from 'lucide-react';
import { WIDGET_FONTS } from '../_shared/constants/fonts';
import { BRUTALIST_DEFAULTS, appendBrutalistParams } from '../_shared/constants/brutalist';
import { BrutalistSettingsSection } from '../_shared/components/BrutalistSettingsSection';
import { getPositionStyle } from '../_shared/constants/positions';
import { PositionPicker } from '../_shared/components/PositionPicker';

const themes = [
  { value: 'standard', label: 'Standard' },
  { value: 'matte', label: 'Matte (Light)' },
  { value: 'matte-dark', label: 'Matte (Dark)' },
  { value: 'compact', label: 'Compact' },
  { value: 'compact-inverted', label: 'Compact (Inverted)' },
  { value: 'simple', label: 'Simple' },
  { value: 'classic', label: 'Classic' },
  { value: 'card', label: 'Card' },
  { value: 'album-art', label: 'Album Art' },
  { value: 'vinyl', label: 'Vinyl' },
  { value: 'color-palette', label: 'Color Palette' },
  { value: 'plain', label: 'Plain' },
  { value: 'brutalist', label: 'Brutalist' },
  { value: 'apple-wipe', label: 'Apple Music - Karaoke Wipe' },
  { value: 'retro-cartoon', label: 'Retro Cartoon - Kinetic Typography' },
  { value: 'kinetic-scenes', label: '2D Motion Graphics - Kinetic Scenes' },
  { value: 'ransom-collage', label: 'Ransom Note - Collage' },
  { value: 'comic-ink-slash', label: 'Comic Ink-Slash - Sketch' },
  { value: 'humankind-ink', label: 'HumanKind Ink - Sketch' },
  { value: 'bad-manners', label: 'Bad Manners - Street Graffiti' },
];
const fontsList = [...WIDGET_FONTS];
const sources = [
  { value: 'auto', label: 'Auto - Music Request, fallback Media Player' },
  { value: 'smtc', label: 'Media Player (SMTC)' },
  { value: 'music', label: 'Music Request (socket)' },
];
const showAnimations = ['fade-in','slide-in-from-top','slide-in-from-bottom','slide-in-from-left','slide-in-from-right'];
const hideAnimations = ['fade-out','slide-out-top','slide-out-bottom','slide-out-left','slide-out-right'];

function buildUrl(base: string, state: any): string {
  const p = new URLSearchParams();
  p.set('source', state.source);
  p.set('theme', state.theme);
  if (state.font) p.set('font', state.font);
  p.set('fontSize', String(state.fontSize));
  p.set('maxWidth', String(state.maxWidth));
  p.set('verticalAlignment', state.verticalAlignment);
  p.set('textAlignment', state.textAlignment);
  p.set('useCustomColors', String(state.useCustomColors));
  p.set('color1', state.color1);
  p.set('color2', state.color2);
  p.set('showWhilePaused', String(state.showWhilePaused));
  p.set('autoHide', String(state.autoHide));
  p.set('displayDuration', String(state.displayDuration));
  if (state.includedApplications) p.set('includedApplications', state.includedApplications);
  if (state.excludedApplications) p.set('excludedApplications', state.excludedApplications);
  p.set('showAlbumArt', String(state.showAlbumArt));
  p.set('showProgressBar', String(state.showProgressBar));
  p.set('swapArtistTrack', String(state.swapArtistTrack));
  p.set('showPrimary', String(state.showPrimary));
  p.set('showSecondary', String(state.showSecondary));
  p.set('showAnimation', state.showAnimation);
  p.set('hideAnimation', state.hideAnimation);
  p.set('smtcBridgeAddress', state.smtcBridgeAddress);
  p.set('smtcBridgePort', state.smtcBridgePort);
  // lyrics specific
  p.set('showLyrics', String(state.showLyrics));
  p.set('lyricsAlign', state.lyricsAlign);
  p.set('lyricsFontSize', String(state.lyricsFontSize));
  p.set('maxLyricsLines', String(state.maxLyricsLines));
  p.set('lrclibEnabled', String(state.lrclibEnabled));
  p.set('lyricsAutoSync', String(state.lyricsAutoSync));
  p.set('lyricsOffset', String(state.lyricsOffset));
  p.set('lyricsAltAlign', String(state.lyricsAltAlign));
  p.set('lyricsKaraoke', String(state.lyricsKaraoke));
  p.set('lyricsBlur', String(state.lyricsBlur));
  p.set('lyricsGlow', String(state.lyricsGlow));
  p.set('useLyricsTextColor', String(state.useLyricsTextColor));
  p.set('lyricsTextColor', state.lyricsTextColor);
  p.set('pos', state.pos || 'center');
  appendBrutalistParams(p, state as unknown as Record<string, unknown>);
  // Retro Cartoon kinetic lyric
  p.set('retroFont', state.retroFont);
  p.set('retroSpeed', String(state.retroSpeed));
  p.set('retroBob', String(state.retroBob));
  p.set('retroSway', String(state.retroSway));
  p.set('retroSparkles', String(state.retroSparkles));
  p.set('retroBackdrop', state.retroBackdrop);
  p.set('retroTextColor', state.retroTextColor);
  p.set('retroOutlineColor', state.retroOutlineColor);
  p.set('retroUppercase', String(state.retroUppercase));
  p.set('retroCharSplit', String(state.retroCharSplit));
  // 2D Motion Graphics kinetic scenes
  p.set('kineticFont', state.kineticFont);
  p.set('kineticSpeed', String(state.kineticSpeed));
  p.set('kineticPalette', state.kineticPalette);
  p.set('kineticScene', state.kineticScene);
  p.set('kineticBrush', String(state.kineticBrush));
  p.set('kineticUppercase', String(state.kineticUppercase));
  p.set('kineticTextColor', state.kineticTextColor);
  p.set('kineticAccentColor', state.kineticAccentColor);
  // Ransom Note Collage
  p.set('ransomStagger', String(state.ransomStagger));
  p.set('ransomBackdrop', state.ransomBackdrop);
  p.set('ransomBrutalism', String(state.ransomBrutalism));
  p.set('ransomGrunge', String(state.ransomGrunge));
  p.set('ransomStickers', String(state.ransomStickers));
  p.set('ransomUppercase', String(state.ransomUppercase));
  // Comic Ink-Slash
  p.set('comicStagger', String(state.comicStagger));
  p.set('comicAnim', state.comicAnim);
  p.set('comicFont', state.comicFont);
  p.set('comicBackdrop', state.comicBackdrop);
  p.set('comicSlash', String(state.comicSlash));
  p.set('comicTagline', String(state.comicTagline));
  // HumanKind Ink Illustration
  p.set('inkStagger', String(state.inkStagger));
  p.set('inkAnim', state.inkAnim);
  p.set('inkBackdrop', state.inkBackdrop);
  p.set('inkMascots', String(state.inkMascots));
  p.set('inkCaption', String(state.inkCaption));
  // Bad Manners - Street Graffiti
  p.set('badBackdrop', state.badBackdrop);
  p.set('badSpeed', String(state.badSpeed));
  p.set('badDecor', String(state.badDecor));
  p.set('badNext', String(state.badNext));
  p.set('badUppercase', String(state.badUppercase));
  p.set('badTextColor', state.badTextColor);
  p.set('badAccentColor', state.badAccentColor);
  return `${base}?${p.toString()}`;
}

const defaults = {
  source: 'smtc',
  theme: 'standard',
  font: 'Outfit',
  fontSize: 20,
  maxWidth: 560,
  verticalAlignment: 'align-to-center',
  textAlignment: 'left',
  useCustomColors: false,
  color1: '#ffffff',
  color2: '#1d1d1d',
  showWhilePaused: true,
  autoHide: false,
  displayDuration: 5,
  includedApplications: '',
  excludedApplications: '',
  // deprecated: cover/progress dihapus untuk lyrics-only, keep for URL compat
  showAlbumArt: false,
  showProgressBar: false,
  swapArtistTrack: false,
  showPrimary: false,
  showSecondary: false,
  showAnimation: 'slide-in-from-bottom',
  hideAnimation: 'slide-out-bottom',
  smtcBridgeAddress: '127.0.0.1',
  smtcBridgePort: '5000',
  // lyrics
  showLyrics: true,
  lyricsAlign: 'center',
  lyricsFontSize: 20,
  maxLyricsLines: 3,
  lrclibEnabled: true,
  lyricsAutoSync: true,
  lyricsOffset: 0,
  lyricsAltAlign: true,
  lyricsKaraoke: true,
  lyricsBlur: true,
  lyricsGlow: true,
  useLyricsTextColor: false,
  lyricsTextColor: '#ffffff',
  pos: 'center',
  // Retro Cartoon kinetic lyric
  retroFont: 'Lilita One',
  retroSpeed: 180,
  retroBob: 100,
  retroSway: 100,
  retroSparkles: true,
  retroBackdrop: 'none',
  retroTextColor: '#FBFAF5',
  retroOutlineColor: '#2B231D',
  retroUppercase: true,
  retroCharSplit: true,
  // 2D Motion Graphics kinetic scenes
  kineticFont: 'Bowlby One SC',
  kineticSpeed: 100,
  kineticPalette: 'auto',
  kineticScene: 'auto',
  kineticBrush: true,
  kineticUppercase: true,
  kineticTextColor: '#ffffff',
  kineticAccentColor: '#ffd000',
  // Ransom Note Collage
  ransomStagger: 28,
  ransomBackdrop: 'none',
  ransomBrutalism: false,
  ransomGrunge: true,
  ransomStickers: true,
  ransomUppercase: false,
  // Comic Ink-Slash
  comicStagger: 26,
  comicAnim: 'random',
  comicFont: 'comic',
  comicBackdrop: 'none',
  comicSlash: true,
  comicTagline: true,
  // HumanKind Ink Illustration
  inkStagger: 35,
  inkAnim: 'random',
  inkBackdrop: 'none',
  inkMascots: true,
  inkCaption: true,
  // Bad Manners - Street Graffiti
  badBackdrop: 'none',
  badSpeed: 100,
  badDecor: true,
  badNext: true,
  badUppercase: true,
  badTextColor: 'auto',
  badAccentColor: '#ccff00',
  ...BRUTALIST_DEFAULTS,
};

function LyricsSettingsInner() {
  const searchParams = useSearchParams();
  // Namespace per layer Custom Overlay.
  const settingsId = searchParams.get('settingsId') || '';
  const storeKey = settingsId ? `lyrics-settings::${settingsId}` : 'lyrics-settings';
  const [privateKey, setPrivateKey] = useState<string>('');
  const [state, setState] = useState<any>({...defaults});
  const loadFromUrl = (urlStr: string) => {
    const url = new URL(urlStr);
    const p = url.searchParams;
    const s: any = { ...defaults };
    for (const k of Object.keys(defaults)) {
      const v = p.get(k);
      if (v !== null) {
        const def = (defaults as any)[k];
        if (typeof def === 'boolean') s[k] = v === 'true' || v === '1';
        else if (typeof def === 'number') s[k] = parseInt(v) || def;
        else s[k] = v;
      }
    }
    setState(s);
  };
  const shell = useWidgetPageShell(loadFromUrl);
  const reset = () => setState({...defaults});

  useEffect(() => {
    const pk = searchParams.get('key') || (typeof window !== 'undefined' ? sessionStorage.getItem('dock_private_verified') || '' : '');
    if (pk) setPrivateKey(pk);
    const hasParams = searchParams.get('theme');
    if (hasParams) {
      const s: any = { ...defaults };
      for (const k of Object.keys(defaults)) {
        const v = searchParams.get(k);
        if (v !== null) {
          const def = (defaults as any)[k];
          if (typeof def === 'boolean') s[k] = v === 'true' || v === '1';
          else if (typeof def === 'number') s[k] = parseInt(v) || def;
          else s[k] = v;
        }
      }
      // fallback lyricsAlign to textAlignment if not set
      if (!searchParams.get('lyricsAlign')) s.lyricsAlign = s.textAlignment;
      setState(s);
    } else {
      const saved = localStorage.getItem(storeKey);
      if (saved) try { setState({ ...defaults, ...JSON.parse(saved) }); } catch {}
    }
  }, []);

  useEffect(() => { localStorage.setItem(storeKey, JSON.stringify(state)); }, [state, storeKey]);

  const widgetUrl = useMemo(() => buildUrl(typeof window !== 'undefined' ? `${window.location.origin}/widgets/lyrics/display` : '', state) + (privateKey ? `&key=${privateKey}` : ''), [state, privateKey]);
  const obsUrl = useMemo(() => `${widgetUrl}&obs=1`, [widgetUrl]);

  const iframeSrc = useMemo(() => {
    const p = new URLSearchParams();
    Object.entries(state).forEach(([k,v]) => p.set(k, String(v)));
    return `/widgets/lyrics/display?${p.toString()}`;
  }, [state]);

  // Preview iframe di-debounce + mode simulate. Tanpa ini, tiap ganti setting
  // (mis. tema) iframe langsung di-remount total (key change) = boot ulang
  // display (fetch SMTC tiap 1 dtk + font + demo loop 200ms) dalam satu main
  // thread dengan halaman ini, sehingga UI sempat macet sesaat.
  const [previewSrc, setPreviewSrc] = useState(iframeSrc);
  useEffect(() => {
    const t = setTimeout(() => setPreviewSrc(iframeSrc), 500);
    return () => clearTimeout(t);
  }, [iframeSrc]);
  const previewSimulate = `${previewSrc}${previewSrc.includes('?') ? '&' : '?'}simulate=1`;

  const update = (k: string, v: any) => setState((prev: any) => ({ ...prev, [k]: v }));

  const handleCopy = () => shell.copy(obsUrl);

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex">
      <Sidebar active="widgets" open={shell.sidebarOpen} onClose={() => shell.setSidebarOpen(false)} user={shell.user} />
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[240px]">
        {/* Header */}
        <header className="h-14 bg-[#121212] border-b border-white/5 flex items-center justify-between px-4 md:px-6 shrink-0 gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button onClick={() => shell.setSidebarOpen(true)} className="lg:hidden p-2 -ml-2 text-gray-400 hover:text-white"><Menu className="w-5 h-5" /></button>
            <Link href="/widgets" className="p-1.5 btn-secondary border rounded-xl "><ArrowLeft className="w-4 h-4" /></Link>
            <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center"><Mic2 className="w-4 h-4 text-black" /></div>
            <div className="min-w-0">
              <div className="text-white font-black text-[12px] uppercase tracking-widest flex items-center gap-2"><Sparkles className="w-3 h-3 text-white" /> Lyrics <span className="hidden sm:inline px-2 py-0.5 bg-white text-black rounded-full text-[9px]">{state.source === 'music' ? 'LRCLIB | Music Request' : state.source === 'auto' ? 'LRCLIB | Auto Source' : 'LRCLIB | SMTC'}</span></div>
              <div className="hidden sm:block text-gray-500 text-[10px]">{state.source === 'music' ? 'Synced Lyrics | Music Request (socket) | LRCLIB' : state.source === 'auto' ? 'Synced Lyrics | Auto: Music Request → SMTC | LRCLIB' : 'Synced Lyrics | SMTC Bridge | LRCLIB'}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={() => shell.setShowDefaultsConfirm(true)} className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 btn-secondary border rounded-xl text-[10px] font-black uppercase "><RefreshCw className="w-3 h-3" /> Defaults</button>
            <button onClick={() => shell.setShowLoadPopup(true)} className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 btn-secondary border rounded-xl text-[10px] font-black uppercase ">Load Settings</button>
            <a href={iframeSrc} target="_blank" className="inline-flex items-center gap-1.5 px-3 py-1.5 btn-primary rounded-xl text-[10px] font-black uppercase "><ExternalLink className="w-3 h-3" /> Preview</a>
          </div>
        </header>

        {/* URL bar */}
        <div className="bg-[#161616] border-b border-white/5 px-4 md:px-6 py-3 flex flex-col sm:flex-row gap-2 sm:items-center">
          <div className="flex-1 min-w-0">
            <div className="text-[9px] font-black tracking-widest uppercase text-gray-500 mb-1 flex items-center gap-1.5"><Settings2 className="w-3 h-3" /> Widget URL - Click to copy (paste ke OBS Browser Source)</div>
            <div onClick={handleCopy} className="flex items-center gap-2 bg-black/40 border border-white/10 rounded-xl px-3 py-2 cursor-pointer hover:border-white/20 group">
              <code className={`flex-1 text-[11px] font-mono truncate ${shell.showKey ? "text-white" : "text-white blur-[3px] select-none"}`}>{shell.showKey ? obsUrl : obsUrl.replace(/key=[^&]+/, 'key=••••••••••••••••')}</code>
              <button type="button" onClick={(e) => { e.stopPropagation(); toggleShowKey(shell, obsUrl); }} className="shrink-0 w-7 h-7 grid place-items-center rounded-lg btn-secondary border " title={shell.showKey ? "Sembunyikan key" : "Tampilkan key (konfirmasi)"}>
                {shell.showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
              <span className={`shrink-0 w-7 h-7 grid place-items-center rounded-lg ${shell.copied ? 'bg-emerald-500 text-white' : 'bg-white text-black group-hover:bg-zinc-100'}`}>{shell.copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}</span>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button onClick={handleCopy} className="h-9 px-4 btn-primary rounded-xl font-black text-[11px] uppercase flex items-center gap-2 border "><Copy className="w-3.5 h-3.5" /> {shell.copied ? 'Copied!' : 'Copy URL'}</button>
            <a href={obsUrl} target="_blank" className="h-9 px-3 btn-secondary border rounded-xl font-black text-[11px] uppercase flex items-center gap-1.5"><Monitor className="w-3 h-3" /> OBS</a>
            <a
 href={obsUrl}
 draggable
 onDragStart={(e) => { e.dataTransfer.setData('text/plain', obsUrl); e.dataTransfer.setData('text/uri-list', obsUrl); e.dataTransfer.effectAllowed = 'copy'; }}
 title="Tahan & drag langsung ke OBS → Sources (akan buat Browser Source otomatis)"
 className="h-9 px-3 btn-primary border border-dashed border-zinc-300 rounded-xl font-black text-[11px] uppercase flex items-center gap-1.5 cursor-grab active:cursor-grabbing select-none"
 >
              <GripVertical className="w-3.5 h-3.5" /> Drag ke OBS
            </a>
          </div>
        </div>

        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Settings Panel */}
          <div className="w-full lg:w-[420px] shrink-0 bg-[#121212] border-b lg:border-b-0 lg:border-r border-white/5 flex flex-col max-h-[52vh] lg:max-h-none lg:h-[calc(100vh-112px)] overflow-hidden">
            <div className="flex-1 overflow-y-auto p-4 space-y-6 custom-scrollbar">
              {/* Appearance */}
              <div className="space-y-3">
                <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Palette className="w-4 h-4 text-white" /> Appearance</h2>
                <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                  <label className="block">
                    <span className="text-[11px] font-bold text-gray-300">Theme</span>
                    <select value={state.theme} onChange={e => update('theme', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                      {themes.map(t => <option key={t.value} value={t.value} className="bg-white text-zinc-900">{t.label}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-bold text-gray-300">Font <a href="ms-settings:fonts" className="text-white underline text-[10px] ml-1">Check installed fonts</a></span>
                    <input list="fonts-lyrics" value={state.font} onChange={e => update('font', e.target.value)} placeholder="Type to search..." className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" />
                    <datalist id="fonts-lyrics">{fontsList.map(f => <option key={f} value={f} />)}</datalist>
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block"><span className="text-[11px] font-bold text-gray-300">Lyrics Font Size</span><input type="number" min={10} max={64} value={state.lyricsFontSize} onChange={e => update('lyricsFontSize', parseInt(e.target.value)||20)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" /></label>
                    <label className="block"><span className="text-[11px] font-bold text-gray-300">Max Width <span className="font-normal opacity-60">0=full</span></span><input type="number" value={state.maxWidth} onChange={e => update('maxWidth', parseInt(e.target.value)||0)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" /></label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block"><span className="text-[11px] font-bold text-gray-300">Lyrics Align</span><select value={state.lyricsAlign} onChange={e => update('lyricsAlign', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white"><option value="left" className="bg-white text-zinc-900">Left</option><option value="center" className="bg-white text-zinc-900">Center</option><option value="right" className="bg-white text-zinc-900">Right</option></select></label>
                  </div>
                  <div className="bg-black/30 border border-white/5 rounded-xl p-2">
                    <PositionPicker value={(state as any).pos || 'center'} onChange={(v) => update('pos', v)} />
                  </div>
                  <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5">
                    <span className="text-[11px] font-bold text-white">Use Custom Colors</span>
                    <input type="checkbox" checked={state.useCustomColors} onChange={e => update('useCustomColors', e.target.checked)} className="w-4 h-4 accent-white" />
                  </label>
                  {state.useCustomColors && (
                    <div className="grid grid-cols-2 gap-3 animate-in slide-in">
                      <label className="block"><span className="text-[11px] font-bold text-gray-300">Primary</span><input type="color" value={state.color1} onChange={e => update('color1', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl p-1" /></label>
                      <label className="block"><span className="text-[11px] font-bold text-gray-300">Secondary</span><input type="color" value={state.color2} onChange={e => update('color2', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl p-1" /></label>
                    </div>
                  )}
                  <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5">
                    <div className="flex-1 min-w-0">
                      <div className="text-[11px] font-bold text-white">Custom Text Color</div>
                      <div className="text-[10px] text-gray-500 leading-tight">Warna teks global, berlaku untuk semua tema.</div>
                    </div>
                    <input type="checkbox" checked={state.useLyricsTextColor} onChange={e => update('useLyricsTextColor', e.target.checked)} className="w-4 h-4 accent-white shrink-0" />
                  </label>
                  {state.useLyricsTextColor && (
                    <div className="flex items-center gap-3 animate-in slide-in">
                      <input type="color" value={state.lyricsTextColor} onChange={e => update('lyricsTextColor', e.target.value)} className="w-12 h-9 bg-black/40 border border-white/10 rounded-xl p-1 shrink-0" />
                      <input type="text" value={state.lyricsTextColor} onChange={e => update('lyricsTextColor', e.target.value)} className="flex-1 h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white font-mono" />
                    </div>
                  )}
                </div>
              </div>

              {state.theme === 'brutalist' && <BrutalistSettingsSection state={state as unknown as Record<string, unknown>} update={update as unknown as (k: string, v: unknown) => void} />}

              {state.theme === 'apple-wipe' && (
                <div className="space-y-3">
                  <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Sparkles className="w-4 h-4 text-pink-300" /> Apple Wipe</h2>
                  <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                    <Toggle label="Alternating Align" desc="Kiri-kanan bergantian tiap 4 baris seperti Apple Music." checked={state.lyricsAltAlign} onChange={v => update('lyricsAltAlign', v)} />
                    <Toggle label="Karaoke Wipe" desc="Sapuan putih mengikuti progres baris aktif." checked={state.lyricsKaraoke} onChange={v => update('lyricsKaraoke', v)} />
                    <Toggle label="Blur Non-Active" desc="Baris lain blur & meredup bertingkat." checked={state.lyricsBlur} onChange={v => update('lyricsBlur', v)} />
                    <Toggle label="Glow" desc="Efek glow lembut di baris aktif." checked={state.lyricsGlow} onChange={v => update('lyricsGlow', v)} />
                    <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">
                      Tanpa background/card - hanya teks. Untuk hasil terbaik pakai 3-7 visible lines dan font tebal seperti Inter/Outfit.
                    </div>
                  </div>
                </div>
              )}

              {state.theme === 'retro-cartoon' && (
                <div className="space-y-3">
                  <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Sparkles className="w-4 h-4 text-amber-300" /> Retro Cartoon</h2>
                  <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                    <label className="block">
                      <span className="text-[11px] font-bold text-gray-300">Font Kartun</span>
                      <select value={state.retroFont} onChange={e => update('retroFont', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                        <option value="Lilita One" className="bg-white text-zinc-900">Lilita One (Retro Bold)</option>
                        <option value="Titan One" className="bg-white text-zinc-900">Titan One (Chunky)</option>
                        <option value="Fredoka" className="bg-white text-zinc-900">Fredoka (Smooth Round)</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-gray-300">Latar Belakang</span>
                      <select value={state.retroBackdrop} onChange={e => update('retroBackdrop', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                        <option value="none" className="bg-white text-zinc-900">Transparan (OBS)</option>
                        <option value="retro-desert" className="bg-white text-zinc-900">Retro Desert (Referensi)</option>
                        <option value="sunset" className="bg-white text-zinc-900">Sunset Drive</option>
                        <option value="dark-studio" className="bg-white text-zinc-900">Dark Studio</option>
                        <option value="green-screen" className="bg-white text-zinc-900">Green Screen (Chroma)</option>
                      </select>
                    </label>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold text-gray-300">
                        <span>Kecepatan Muncul Kata</span>
                        <span className="font-mono text-amber-300">{state.retroSpeed}ms</span>
                      </div>
                      <input type="range" min={80} max={450} step={10} value={state.retroSpeed} onChange={e => update('retroSpeed', parseInt(e.target.value))} className="w-full accent-amber-300 cursor-pointer" />
                      <p className="text-[10px] leading-snug text-gray-500">Kalau lirik punya timing per kata (word-sync), kemunculan kata otomatis mengikuti waktu lagu. Slider ini dipakai untuk lirik tanpa timing.</p>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold text-gray-300">
                        <span>Gelombang Naik-Turun</span>
                        <span className="font-mono text-amber-300">{state.retroBob === 0 ? 'Off' : `${state.retroBob}%`}</span>
                      </div>
                      <input type="range" min={0} max={200} step={10} value={state.retroBob} onChange={e => update('retroBob', parseInt(e.target.value))} className="w-full accent-amber-300 cursor-pointer" />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold text-gray-300">
                        <span>Rotate / Sway Teks</span>
                        <span className="font-mono text-amber-300">{state.retroSway === 0 ? 'Off' : `${state.retroSway}%`}</span>
                      </div>
                      <input type="range" min={0} max={200} step={10} value={state.retroSway} onChange={e => update('retroSway', parseInt(e.target.value))} className="w-full accent-amber-300 cursor-pointer" />
                    </div>

                    <Toggle label="Sparkle Bintang" desc="Kilauan bintang 4 sudut di sekitar lirik." checked={state.retroSparkles} onChange={v => update('retroSparkles', v)} />
                    <Toggle label="Huruf Kapital" desc="Ubah semua lirik jadi uppercase ala kartun retro." checked={state.retroUppercase} onChange={v => update('retroUppercase', v)} />
                    <Toggle label="Pecah per Huruf" desc="Campur animasi per kata dan per huruf secara acak." checked={state.retroCharSplit} onChange={v => update('retroCharSplit', v)} />

                    <div className="grid grid-cols-2 gap-3">
                      <label className="block"><span className="text-[11px] font-bold text-gray-300">Warna Teks</span><input type="color" value={state.retroTextColor} onChange={e => update('retroTextColor', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl p-1" /></label>
                      <label className="block"><span className="text-[11px] font-bold text-gray-300">Warna Outline</span><input type="color" value={state.retroOutlineColor} onChange={e => update('retroOutlineColor', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl p-1" /></label>
                    </div>

                    <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">
                      Default transparan untuk OBS. Efek 3D, outline, dan animasi tetap bekerja di atas background apa pun. Pilih salah satu backdrop kalau ingin tampil sebagai panel penuh.
                    </div>
                  </div>
                </div>
              )}

              {state.theme === 'kinetic-scenes' && (
                <div className="space-y-3">
                  <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Sparkles className="w-4 h-4 text-lime-300" /> 2D Motion Graphics</h2>
                  <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                    <label className="block">
                      <span className="text-[11px] font-bold text-gray-300">Gaya Font</span>
                      <select value={state.kineticFont} onChange={e => update('kineticFont', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                        <option value="Bowlby One SC" className="bg-white text-zinc-900">Bowlby One SC (Chunky Block)</option>
                        <option value="Archivo Black" className="bg-white text-zinc-900">Archivo Black (Heavy)</option>
                        <option value="Luckiest Guy" className="bg-white text-zinc-900">Luckiest Guy (Cartoon)</option>
                        <option value="Rubik Bubbles" className="bg-white text-zinc-900">Rubik Bubbles (Playful)</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-[11px] font-bold text-gray-300">Aksen Warna</span>
                      <select value={state.kineticPalette} onChange={e => update('kineticPalette', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                        <option value="auto" className="bg-white text-zinc-900">Auto - ikuti scene</option>
                        <option value="transparent" className="bg-white text-zinc-900">Kustom (warna teks &amp; aksen)</option>
                        <option value="coral" className="bg-white text-zinc-900">Coral - aksen kuning</option>
                        <option value="mustard" className="bg-white text-zinc-900">Mustard - aksen kuning</option>
                        <option value="mint" className="bg-white text-zinc-900">Mint - aksen coral</option>
                        <option value="green" className="bg-white text-zinc-900">Green - aksen kuning</option>
                      </select>
                      <p className="mt-1 text-[10px] leading-snug text-gray-500">Latar tema 2D Motion Graphics selalu transparan (aman untuk OBS). Ukuran teks responsif mengikuti tinggi layar OBS (vw/vh) dan otomatis menyusut kalau baris terlalu panjang, jadi tidak kecil dan tidak ter-crop.</p>
                    </label>

                    <label className="block">
                      <span className="text-[11px] font-bold text-gray-300">Scene</span>
                      <select value={state.kineticScene} onChange={e => update('kineticScene', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                        <option value="auto" className="bg-white text-zinc-900">Auto - bergiliran tiap baris</option>
                        <option value="0" className="bg-white text-zinc-900">Style 1 - Pop Color</option>
                        <option value="1" className="bg-white text-zinc-900">Style 2 - Slide Accent</option>
                        <option value="2" className="bg-white text-zinc-900">Style 3 - Push Focus</option>
                        <option value="3" className="bg-white text-zinc-900">Style 4 - Tilt Alternate</option>
                        <option value="4" className="bg-white text-zinc-900">Style 5 - Mirror Slide</option>
                      </select>
                    </label>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold text-gray-300">
                        <span>Kecepatan Animasi</span>
                        <span className="font-mono text-lime-300">{(state.kineticSpeed / 100).toFixed(1)}x</span>
                      </div>
                      <input type="range" min={60} max={160} step={10} value={state.kineticSpeed} onChange={e => update('kineticSpeed', parseInt(e.target.value))} className="w-full accent-lime-300 cursor-pointer" />
                      <p className="text-[10px] leading-snug text-gray-500">Kalau lirik punya timing per kata (word-sync), kemunculan kata otomatis mengikuti waktu lagu. Slider ini dipakai untuk lirik tanpa timing.</p>
                    </div>

                    <Toggle label="Sapuan Kuas" desc="Aksen brush stroke melingkar yang digambar tiap ganti baris." checked={state.kineticBrush} onChange={v => update('kineticBrush', v)} />
                    <Toggle label="Huruf Kapital" desc="Ubah semua lirik jadi uppercase ala motion graphics." checked={state.kineticUppercase} onChange={v => update('kineticUppercase', v)} />

                    <div className="grid grid-cols-2 gap-3">
                      <label className="block"><span className="text-[11px] font-bold text-gray-300">Warna Teks</span><input type="color" value={state.kineticTextColor} onChange={e => update('kineticTextColor', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl p-1" /></label>
                      <label className="block"><span className="text-[11px] font-bold text-gray-300">Warna Aksen</span><input type="color" value={state.kineticAccentColor} onChange={e => update('kineticAccentColor', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl p-1" /></label>
                    </div>

                    <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">
                      Semua 5 scene referensi (blok diputar, teks besar, tangga miring) digabung jadi satu tema dan bergiliran tiap baris lirik. Mode Auto memakai warna scene asli; pilih Transparan untuk overlay OBS tanpa background.
                    </div>
                  </div>
                </div>
              )}

              {state.theme === 'ransom-collage' && (
                <div className="space-y-3">
                  <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Sparkles className="w-4 h-4 text-amber-300" /> Ransom Note Collage</h2>
                  <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                    <label className="block">
                      <span className="text-[11px] font-bold text-gray-300">Latar Belakang</span>
                      <select value={state.ransomBackdrop} onChange={e => update('ransomBackdrop', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                        <option value="none" className="bg-white text-zinc-900">Transparan (OBS)</option>
                        <option value="stream-scenery" className="bg-white text-zinc-900">Scenery Blur (Referensi)</option>
                        <option value="dark-studio" className="bg-white text-zinc-900">Dark Studio</option>
                        <option value="green-screen" className="bg-white text-zinc-900">Green Screen (Chroma)</option>
                        <option value="blue-screen" className="bg-white text-zinc-900">Blue Screen (Chroma)</option>
                      </select>
                    </label>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold text-gray-300">
                        <span>Stagger Antar Huruf</span>
                        <span className="font-mono text-amber-300">{state.ransomStagger}ms</span>
                      </div>
                      <input type="range" min={10} max={75} step={1} value={state.ransomStagger} onChange={e => update('ransomStagger', parseInt(e.target.value))} className="w-full accent-amber-300 cursor-pointer" />
                      <p className="text-[10px] leading-snug text-gray-500">Kalau lirik punya timing per kata (word-sync), kemunculan huruf otomatis mengikuti waktu lagu. Slider ini dipakai untuk lirik tanpa timing.</p>
                    </div>

                    <Toggle label="Brutalism BG" desc="Plat kuning, garis hazard, dan kotak wire di belakang tiap baris." checked={state.ransomBrutalism} onChange={v => update('ransomBrutalism', v)} />
                    <Toggle label="Tekstur Grunge" desc="Noda kertas majalah dan grain halus di atas kolase." checked={state.ransomGrunge} onChange={v => update('ransomGrunge', v)} />
                    <Toggle label="Stiker & ? / !" desc="Stiker pastel (bintang, petir, hati, not) plus tanda tanya/seru." checked={state.ransomStickers} onChange={v => update('ransomStickers', v)} />
                    <Toggle label="Huruf Kapital" desc="Ubah semua lirik jadi uppercase ala potongan majalah." checked={state.ransomUppercase} onChange={v => update('ransomUppercase', v)} />

                    <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">
                      Tiap huruf otomatis memakai font majalah, warna kertas, sudut, dan ukuran acak (stabil per baris). Default transparan untuk OBS; pilih backdrop kalau ingin tampil sebagai panel penuh.
                    </div>
                  </div>
                </div>
              )}

              {state.theme === 'comic-ink-slash' && (
                <div className="space-y-3">
                  <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Palette className="w-4 h-4 text-fuchsia-300" /> Comic Ink-Slash</h2>
                  <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block">
                        <span className="text-[11px] font-bold text-gray-300">Latar Belakang</span>
                        <select value={state.comicBackdrop} onChange={e => update('comicBackdrop', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                          <option value="none" className="bg-white text-zinc-900">Transparan (OBS)</option>
                          <option value="paper" className="bg-white text-zinc-900">Putih Bersih (Referensi)</option>
                          <option value="halftone" className="bg-white text-zinc-900">Komik Halftone Dots</option>
                          <option value="dark-ink" className="bg-white text-zinc-900">Hitam Pekat (Inverted)</option>
                          <option value="green-screen" className="bg-white text-zinc-900">Green Screen (Chroma)</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-bold text-gray-300">Gaya Tinta Huruf</span>
                        <select value={state.comicFont} onChange={e => update('comicFont', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                          <option value="comic" className="bg-white text-zinc-900">Bangers Comic (Referensi)</option>
                          <option value="marker" className="bg-white text-zinc-900">Permanent Marker (Brush)</option>
                        </select>
                      </label>
                    </div>

                    <label className="block">
                      <span className="text-[11px] font-bold text-gray-300">Animasi Masuk</span>
                      <select value={state.comicAnim} onChange={e => update('comicAnim', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                        <option value="random" className="bg-white text-zinc-900">Mix Acak (12 Gaya)</option>
                        <option value="comicGlyphSlam" className="bg-white text-zinc-900">Comic Slam (Referensi)</option>
                        <option value="comicGlyphWhip" className="bg-white text-zinc-900">Whip Slide Samping</option>
                        <option value="comicGlyphSquash" className="bg-white text-zinc-900">Rubber Squash Pop</option>
                        <option value="comicGlyphDrop" className="bg-white text-zinc-900">Sky Drop Smash</option>
                        <option value="comicGlyphSpin" className="bg-white text-zinc-900">Spin Vortex Twist</option>
                        <option value="comicGlyphGlitch" className="bg-white text-zinc-900">Glitch Jitter Snap</option>
                        <option value="comicGlyphZoomPunch" className="bg-white text-zinc-900">Zoom Punch Out</option>
                        <option value="comicGlyphFlip" className="bg-white text-zinc-900">3D Flip Swing</option>
                        <option value="comicGlyphPendulum" className="bg-white text-zinc-900">Pendulum Swing</option>
                        <option value="comicGlyphStretchX" className="bg-white text-zinc-900">Accordion Stretch X</option>
                        <option value="comicGlyphTornado" className="bg-white text-zinc-900">Tornado Spiral</option>
                        <option value="comicGlyphSplitWave" className="bg-white text-zinc-900">Split Wave Up/Down</option>
                      </select>
                    </label>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold text-gray-300">
                        <span>Stagger Antar Huruf</span>
                        <span className="font-mono text-fuchsia-300">{state.comicStagger}ms</span>
                      </div>
                      <input type="range" min={10} max={70} step={1} value={state.comicStagger} onChange={e => update('comicStagger', parseInt(e.target.value))} className="w-full accent-fuchsia-300 cursor-pointer" />
                      <p className="text-[10px] leading-snug text-gray-500">Kalau lirik punya timing per kata (word-sync), kemunculan huruf otomatis mengikuti waktu lagu. Slider ini dipakai untuk lirik tanpa timing.</p>
                    </div>

                    <Toggle label="Goresan Ink Slash" desc="Semburan goresan tinta diagonal + percikan di belakang teks (4 varian acak)." checked={state.comicSlash} onChange={v => update('comicSlash', v)} />
                    <Toggle label="Subteks Artis" desc="Teks miring kecil di bawah emblem (nama artis) seperti tagline referensi." checked={state.comicTagline} onChange={v => update('comicTagline', v)} />

                    <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">
                      Baris lirik dipecah jadi dua tingkat: bagian atas lebih kecil dan bagian bawah raksasa, dimiringkan seperti emblem komik. Default transparan untuk OBS; pilih latar Putih/Halftone/Hitam/Green Screen kalau ingin panel penuh. Mode Hitam Pekat otomatis membalik huruf jadi hitam dengan outline putih.
                    </div>
                  </div>
                </div>
              )}

              {state.theme === 'humankind-ink' && (
                <div className="space-y-3">
                  <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Palette className="w-4 h-4 text-emerald-300" /> HumanKind Ink Illustration</h2>
                  <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block">
                        <span className="text-[11px] font-bold text-gray-300">Latar Belakang</span>
                        <select value={state.inkBackdrop} onChange={e => update('inkBackdrop', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                          <option value="none" className="bg-white text-zinc-900">Transparan (OBS)</option>
                          <option value="paper" className="bg-white text-zinc-900">Kertas Sketsa (Referensi)</option>
                          <option value="vellum" className="bg-white text-zinc-900">Warm Vellum</option>
                          <option value="green" className="bg-white text-zinc-900">Green Screen (Chroma)</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-bold text-gray-300">Animasi Masuk</span>
                        <select value={state.inkAnim} onChange={e => update('inkAnim', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                          <option value="random" className="bg-white text-zinc-900">Mix Acak (3 Gaya)</option>
                          <option value="inkLetterPop" className="bg-white text-zinc-900">Pop Organik (Referensi)</option>
                          <option value="inkLetterSnap" className="bg-white text-zinc-900">Sketch Snap</option>
                          <option value="inkLetterDrop" className="bg-white text-zinc-900">Bounce Drop</option>
                        </select>
                      </label>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold text-gray-300">
                        <span>Stagger Antar Huruf</span>
                        <span className="font-mono text-emerald-300">{state.inkStagger}ms</span>
                      </div>
                      <input type="range" min={15} max={90} step={1} value={state.inkStagger} onChange={e => update('inkStagger', parseInt(e.target.value))} className="w-full accent-emerald-300 cursor-pointer" />
                      <p className="text-[10px] leading-snug text-gray-500">Kalau lirik punya timing per kata (word-sync), kemunculan huruf otomatis mengikuti waktu lagu. Slider ini dipakai untuk lirik tanpa timing.</p>
                    </div>

                    <Toggle label="Karakter Maskot" desc="Delapan karakter sketsa tinta (monster, anak beruang, mohawk, penjelajah, dan lainnya) yang duduk & bergoyang di sekitar huruf." checked={state.inkMascots} onChange={v => update('inkMascots', v)} />
                    <Toggle label="Subteks Artis" desc="Subteks miring ala buku cerita di bawah rerumputan (nama artis/lagu)." checked={state.inkCaption} onChange={v => update('inkCaption', v)} />

                    <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">
                      Huruf blok hitam bertekstur stipple/arsir tinta dengan outline putih, garis rerumputan sketsa, dan maskot tinta di sekitarnya. Default transparan untuk OBS; pilih Kertas/Vellum/Green Screen kalau ingin panel penuh. Teks otomatis diskalakan agar tidak ter-crop.
                    </div>
                  </div>
                </div>
              )}

              {state.theme === 'bad-manners' && (
                <div className="space-y-3">
                  <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Sparkles className="w-4 h-4 text-lime-300" /> Bad Manners - Street Graffiti</h2>
                  <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block">
                        <span className="text-[11px] font-bold text-gray-300">Latar Belakang</span>
                        <select value={state.badBackdrop} onChange={e => update('badBackdrop', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                          <option value="none" className="bg-white text-zinc-900">Transparan (OBS, default)</option>
                          <option value="pink" className="bg-white text-zinc-900">Pink Poster (Referensi)</option>
                          <option value="green" className="bg-white text-zinc-900">Green Screen (Chroma)</option>
                          <option value="dark" className="bg-white text-zinc-900">Dark Street</option>
                        </select>
                      </label>
                      <div className="flex flex-col justify-center gap-1 text-[10px] leading-snug text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">
                        Teks default hitam (#111) agar kontras di pink. Warna teks mode Auto otomatis putih saat Transparan/Dark dan hitam saat Pink/Green Screen, jadi lirik tetap terlihat di scene OBS gelap.
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold text-gray-300">
                        <span>Kecepatan Animasi</span>
                        <span className="font-mono text-lime-300">{(state.badSpeed / 100).toFixed(1)}x</span>
                      </div>
                      <input type="range" min={60} max={160} step={10} value={state.badSpeed} onChange={e => update('badSpeed', parseInt(e.target.value))} className="w-full accent-lime-300 cursor-pointer" />
                      <p className="text-[10px] leading-snug text-gray-500">Kemunculan & sorotan kata mengikuti timing lirik: word-sync dipakai persis, LRC biasa disebar sepanjang durasi baris. Animasi masuk kata dimulai sebelum timestamp-nya supaya teks sudah terbaca saat dinyanyikan. Slider ini mengatur kecepatan animasi masuk kata & fallback lirik tanpa timing.</p>
                    </div>

                    <Toggle label="Ornamen Graffiti" desc="3-4 ornamen acak per bait (mahkota, petir, silang, kilat, bintang, panah, drip, seru ganda) plus sapuan kuas bawah." checked={state.badDecor} onChange={v => update('badDecor', v)} />
                    <Toggle label="Pratinjau Baris Berikutnya" desc="Teks tulisan tangan 'Selanjutnya: ...' di bawah sapuan kuas." checked={state.badNext} onChange={v => update('badNext', v)} />
                    <Toggle label="Huruf Kapital" desc="Ubah semua lirik jadi uppercase ala poster street/graffiti." checked={state.badUppercase} onChange={v => update('badUppercase', v)} />

                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="text-[11px] font-bold text-gray-300">Warna Teks <span className="font-normal opacity-60">(auto)</span></span>
                        <div className="mt-1 flex gap-2 items-center">
                          <input type="color" value={state.badTextColor === 'auto' ? (state.badBackdrop === 'pink' || state.badBackdrop === 'green' ? '#111111' : '#ffffff') : state.badTextColor} onChange={e => update('badTextColor', e.target.value)} className="flex-1 min-w-0 h-9 bg-black/40 border border-white/10 rounded-xl p-1" />
                          {state.badTextColor === 'auto' ? (
                            <span className="text-[10px] font-bold text-lime-300 bg-black/40 border border-white/10 rounded-lg px-2 h-9 flex items-center">Auto</span>
                          ) : (
                            <button type="button" onClick={() => update('badTextColor', 'auto')} className="text-[10px] font-bold text-lime-300 bg-black/40 hover:bg-black/60 border border-white/10 rounded-lg px-2 h-9">Auto</button>
                          )}
                        </div>
                      </label>
                      <label className="block"><span className="text-[11px] font-bold text-gray-300">Warna Aksen (Lime)</span><input type="color" value={state.badAccentColor} onChange={e => update('badAccentColor', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl p-1" /></label>
                    </div>

                    <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">
                      Font Anton uppercase + Permanent Marker + Inter, panggung miring -3°, tetesan tinta di bawah tiap kata, ornamen graffiti acak tiap baris baru, kata aktif jadi blok hitam dengan teks lime stabilo. Teks otomatis diskalakan agar tidak ter-crop di ukuran layer OBS apa pun.
                    </div>
                  </div>
                </div>
              )}

              {/* Source */}
              <div className="space-y-3">
                <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Music className="w-4 h-4 text-pink-400" /> Source</h2>
                <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                  <label className="block">
                    <span className="text-[11px] font-bold text-gray-300">Connect To</span>
                    <select value={state.source} onChange={e => update('source', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">
                      {sources.map(s => <option key={s.value} value={s.value} className="bg-white text-zinc-900">{s.label}</option>)}
                    </select>
                  </label>
                  {state.source === 'auto' ? (
                    <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">
                      Otomatis mengikuti lagu yang diputar di Music Request selama ada lagu aktif di antrean; jika Music Request kosong, lirik beralih ke Media Player (SMTC Bridge). Atur Address &amp; Port SMTC di bagian SMTC Bridge.
                    </div>
                  ) : state.source === 'music' ? (
                    <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">
                      Widget ini ikut lagu yang sedang diputar di Music Request. Room key memakai private key widget; kalau private key kosong, widget otomatis mengikuti room yang sedang memutar lagu (termasuk room global).
                    </div>
                  ) : (
                    <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">
                      Mengikuti lagu dari Media Player / SMTC Bridge. Atur Address &amp; Port di bagian SMTC Bridge.
                    </div>
                  )}
                </div>
              </div>

              {/* Lyrics */}
              <div className="space-y-3">
                <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Mic2 className="w-4 h-4 text-white" /> Lyrics</h2>
                <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                  <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5">
                    <div><div className="text-white font-bold text-[11px]">Ambil Lirik Otomatis</div><div className="text-gray-500 text-[10px]">LRCLIB → lrc.red → lyrics.ovh → Lyrist, satu fetch untuk semua overlay.</div></div>
                    <input type="checkbox" checked={state.lrclibEnabled} onChange={e => update('lrclibEnabled', e.target.checked)} className="w-4 h-4 accent-white shrink-0" />
                  </label>
                  <label className="flex items-center justify-between p-2.5 bg-black/30 rounded-xl border border-white/5">
                    <div><div className="text-white font-bold text-[11px]">Auto Sync Timing</div><div className="text-gray-500 text-[10px]">Samakan tempo lirik dengan durasi lagu yang diputar (termasuk versi sped-up/slowed).</div></div>
                    <input type="checkbox" checked={state.lyricsAutoSync} onChange={e => update('lyricsAutoSync', e.target.checked)} className="w-4 h-4 accent-white shrink-0" />
                  </label>
                  <label className="block"><span className="text-[11px] font-bold text-gray-300">Lyrics Offset (detik) <span className="font-normal opacity-60">positif = lirik lebih telat</span></span><input type="number" step="0.1" min={-15} max={15} value={state.lyricsOffset} onChange={e => update('lyricsOffset', parseFloat(e.target.value) || 0)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" /><span className="mt-1 block text-[10px] text-gray-500">Default dari URL/preview. Lyric Offset di Music Control (Dock) bisa mengubahnya realtime ke widget ini dan menggantikan nilai di atas saat diatur.</span></label>
                  <label className="block"><span className="text-[11px] font-bold text-gray-300">Visible Lines</span><select value={state.maxLyricsLines} onChange={e => update('maxLyricsLines', parseInt(e.target.value))} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white"><option value={1} className="bg-white text-zinc-900">1 - current only</option><option value={2} className="bg-white text-zinc-900">2</option><option value={3} className="bg-white text-zinc-900">3 (default)</option><option value={5} className="bg-white text-zinc-900">5</option><option value={7} className="bg-white text-zinc-900">7</option></select></label>
                  <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">Hanya lirik yang tampil (cover &amp; progress dihilangkan). Active line highlight pakai accent. Jika synced tidak ada → plain lyrics. Instrumental / tanpa lirik → tidak ada teks yang ditampilkan.</div>
                </div>
              </div>

              {/* General */}
              <div className="space-y-3">
                <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Settings2 className="w-4 h-4 text-blue-400" /> General</h2>
                <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                  <Toggle label="Show While Paused" desc="Visible even when track is paused." checked={state.showWhilePaused} onChange={v => update('showWhilePaused', v)} />
                  <Toggle label="Auto-Hide on Track Change" desc="Show for a set duration whenever a new track starts." checked={state.autoHide} onChange={v => update('autoHide', v)} />
                  {state.autoHide && <label className="block ml-4"><span className="text-[11px] font-bold text-gray-300">Display Duration (seconds)</span><input type="number" min={1} max={60} value={state.displayDuration} onChange={e => update('displayDuration', parseInt(e.target.value)||5)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" /></label>}
                  <label className="block"><span className="text-[11px] font-bold text-gray-300">Included Apps <span className="font-normal opacity-60">priority order, empty = focused app</span></span><span className="text-[10px] text-gray-500"> <a href="http://127.0.0.1:5000/sessions" target="_blank" className="text-gray-200 underline">View active sources</a></span><input value={state.includedApplications} onChange={e => update('includedApplications', e.target.value)} placeholder="Spotify.exe, vlc.exe" className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" /></label>
                  <label className="block"><span className="text-[11px] font-bold text-gray-300">Excluded Apps</span><input value={state.excludedApplications} onChange={e => update('excludedApplications', e.target.value)} placeholder="Chrome, vlc.exe" className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white" /></label>
                  <label className="block"><span className="text-[11px] font-bold text-gray-300">Show Animation</span><select value={state.showAnimation} onChange={e => update('showAnimation', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">{showAnimations.map(a => <option key={a} value={a} className="bg-white text-zinc-900">{a}</option>)}</select></label>
                  <label className="block"><span className="text-[11px] font-bold text-gray-300">Hide Animation</span><select value={state.hideAnimation} onChange={e => update('hideAnimation', e.target.value)} className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white">{hideAnimations.map(a => <option key={a} value={a} className="bg-white text-zinc-900">{a}</option>)}</select></label>
                </div>
              </div>

              {/* SMTC Bridge */}
              <div className="space-y-3">
                <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><Monitor className="w-4 h-4 text-emerald-400" /> SMTC Bridge</h2>
                <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-3">
                  <label className="block"><span className="text-[11px] font-bold text-gray-300">Address</span><input value={state.smtcBridgeAddress} onChange={e => update('smtcBridgeAddress', e.target.value)} placeholder="127.0.0.1" className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white font-mono" /></label>
                  <label className="block"><span className="text-[11px] font-bold text-gray-300">Port</span><input value={state.smtcBridgePort} onChange={e => update('smtcBridgePort', e.target.value)} placeholder="5000" className="mt-1 w-full h-9 bg-black/40 border border-white/10 rounded-xl px-3 text-sm text-white font-mono" /></label>
                  <div className="text-[10px] text-gray-500 bg-black/30 rounded-xl p-2 border border-white/5">Download SMTC Bridge: <a href="https://github.com/nuttylmao/smtc-bridge/releases" target="_blank" className="text-gray-200 underline">github.com/nuttylmao/smtc-bridge</a> • Test: <a href={`http://${state.smtcBridgeAddress}:${state.smtcBridgePort}/now-playing`} target="_blank" className="text-gray-200 underline">/now-playing</a> • LRCLIB: <a href="https://lrclib.net" target="_blank" className="text-gray-200 underline">lrclib.net</a></div>
                </div>
              </div>

              <div className="flex gap-2">
                <button onClick={() => setState({...defaults})} className="flex-1 h-9 btn-secondary border rounded-xl text-[11px] font-black uppercase ">Reset</button>
                <button onClick={handleCopy} className="flex-1 h-9 btn-primary rounded-xl font-black text-[11px] uppercase flex items-center justify-center gap-1.5 border "><Copy className="w-3.5 h-3.5" /> Copy URL</button>
              </div>
            </div>
          </div>

          {/* Preview */}
          <div className="flex-1 bg-[#0a0a0a] p-4 md:p-6 flex flex-col min-h-[400px]">
            <div className="flex items-center justify-between mb-3">
              <div className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2"><ImageIcon className="w-4 h-4 text-white" /> Live Preview</div>
              <span className="text-[10px] font-mono text-gray-500 hidden sm:inline">{state.theme} • {state.font} • {state.showLyrics ? `${state.maxLyricsLines} lines` : 'no lyrics'}</span>
            </div>
            <div className="flex-1 bg-black border border-white/10 rounded-2xl overflow-hidden relative shadow-2xl min-h-[380px] flex p-4" style={getPositionStyle((state as any).pos || state.verticalAlignment || 'center') as any}>
              <iframe key={previewSimulate} src={previewSimulate} className="w-full h-full border-0 bg-black" allow="autoplay" />
              <div className="absolute bottom-2 right-2 text-[9px] font-mono bg-black/60 backdrop-blur px-2 py-1 rounded-full text-white/60 border border-white/10 pointer-events-none">LYRICS {state.lrclibEnabled ? 'ON' : 'OFF'} • {state.lyricsFontSize}px • {state.lyricsAlign} • {(state as any).pos || state.verticalAlignment || 'center'}</div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-[10px]">
              <a href={obsUrl} target="_blank" className="h-9 btn-primary rounded-xl font-black uppercase flex items-center justify-center gap-1.5"><Monitor className="w-3 h-3" /> Buka OBS</a>
              <button onClick={() => window.open(`http://${state.smtcBridgeAddress}:${state.smtcBridgePort}/now-playing`, '_blank')} className="h-9 btn-secondary border rounded-xl font-black uppercase flex items-center justify-center gap-1.5 ">Test API</button>
              <Link href="/widgets" className="h-9 btn-secondary border rounded-xl font-black uppercase flex items-center justify-center gap-1.5 ">Widgets</Link>
            </div>
          </div>
        </div>

        <WidgetPageModals shell={shell} onReset={reset} />
      </div>
    </div>
  );
}

export default function LyricsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0a0a] grid place-items-center text-gray-500">Loading...</div>}>
      <LyricsSettingsInner />
    </Suspense>
  );
}

function Toggle({ label, desc, checked, onChange }: { label: string; desc?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 p-2.5 bg-black/30 border border-white/5 rounded-xl cursor-pointer hover:bg-white/5">
      <div className="flex-1 min-w-0">
        <div className="text-white font-bold text-[11px]">{label}</div>
        {desc && <div className="text-gray-500 text-[10px] leading-tight">{desc}</div>}
      </div>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="w-4 h-4 accent-white shrink-0" />
    </label>
  );
}
