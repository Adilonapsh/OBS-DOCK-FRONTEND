'use client';

import { useEffect, useState } from 'react';
import Editor from '@monaco-editor/react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Files,
  Monitor,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ThemeLibraryList } from './ThemeLibraryList';
import type { CustomThemesController } from './useCustomThemes';
import type { CustomChatTheme } from './types';
import { CUSTOM_THEME_LIMITS, customThemeTotalSize } from './types';
import { PRIMARY_TEXT, STATUS_CHIP_CLASS, formatCount, themeAvatarClass, themeInitial } from './ui';

type CodeTab = 'html' | 'css' | 'js';

const EDITOR_TABS: Array<{ key: CodeTab; label: string; language: string; file: string }> = [
  { key: 'html', label: 'HTML', language: 'html', file: 'template.html' },
  { key: 'css', label: 'CSS', language: 'css', file: 'style.css' },
  { key: 'js', label: 'JS', language: 'javascript', file: 'theme.js' },
];

const PRIMARY_ALERT = `text-[10px] ${PRIMARY_TEXT} bg-primary/10 border border-primary/25 rounded-xl`;
const PRIMARY_ALERT_SOLID = `text-[10px] ${PRIMARY_TEXT} bg-[#121212] border border-primary/25 rounded-xl`;

export function CustomThemeStudio({
  onClose,
  confirmOpen,
  library,
  query,
  onQueryChange,
  urlLength,
  encoding,
  urlReady,
  previewSrc,
  previewHref,
  obsHref,
  onCreate,
  onDuplicate,
  onCopyAi,
  onCopyCode,
  onExport,
  onRequestImport,
  onRequestReset,
  onRequestDelete,
}: {
  onClose: () => void;
  confirmOpen: boolean;
  library: CustomThemesController;
  query: string;
  onQueryChange: (value: string) => void;
  urlLength: number;
  encoding: boolean;
  urlReady: boolean;
  previewSrc?: string;
  previewHref?: string;
  obsHref?: string;
  onCreate: () => void;
  onDuplicate: () => void;
  onCopyAi: () => void;
  onCopyCode: () => void;
  onExport: () => void;
  onRequestImport: () => void;
  onRequestReset: (theme: CustomChatTheme) => void;
  onRequestDelete: (theme: CustomChatTheme) => void;
}) {
  const [tab, setTab] = useState<CodeTab>('html');
  const active = library.activeTheme;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (confirmOpen) return;
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose, confirmOpen]);

  const activeSize = active ? customThemeTotalSize(active) : 0;
  const sizeTooBig = !!active && (
    active.html.length > CUSTOM_THEME_LIMITS.maxHtml ||
    active.css.length > CUSTOM_THEME_LIMITS.maxCss ||
    active.js.length > CUSTOM_THEME_LIMITS.maxJs ||
    activeSize > CUSTOM_THEME_LIMITS.maxTotal
  );
  const urlTooLong = urlLength > CUSTOM_THEME_LIMITS.maxUrlParam;
  const sizePct = Math.min(100, Math.round((activeSize / CUSTOM_THEME_LIMITS.maxTotal) * 100));

  const urlStatus = urlTooLong
    ? { tone: 'primary' as const, label: `URL terlalu panjang (${formatCount(urlLength)}/${formatCount(CUSTOM_THEME_LIMITS.maxUrlParam)})` }
    : encoding
      ? { tone: 'muted' as const, label: 'Memperbarui URL...' }
      : urlReady
        ? { tone: 'primary' as const, label: 'URL OBS siap' }
        : { tone: 'muted' as const, label: 'Menyiapkan URL...' };

  const currentTabMeta = EDITOR_TABS.find((t) => t.key === tab) || EDITOR_TABS[0];

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-2 sm:p-4 bg-black/70 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Studio Tema Custom"
        className="w-full max-w-[1380px] h-[calc(100vh-1rem)] sm:h-[calc(100vh-2rem)] sm:max-h-[920px] min-h-[480px] rounded-2xl border border-white/10 bg-[#121212] shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header studio */}
        <div className="h-14 shrink-0 px-3 sm:px-4 border-b border-white/10 flex items-center justify-between gap-3 bg-black/20">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/25 grid place-items-center shrink-0">
              <Code2 className={`w-4 h-4 ${PRIMARY_TEXT}`} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[12px] font-black uppercase tracking-widest text-white truncate">Studio Tema Custom</span>
                {active && (
                  <span className="hidden md:inline-flex items-center gap-1.5 text-[9px] font-bold text-gray-400 truncate max-w-[180px]">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${themeAvatarClass(active.id)}`} />
                    {active.name || 'Custom'}
                  </span>
                )}
              </div>
              <div className="hidden sm:block text-[9px] text-gray-400 truncate">Edit kode, lihat preview langsung, lalu salin URL OBS terbaru</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup studio"
              className="h-9 px-2.5 sm:px-3 btn-secondary border rounded-xl text-[10px] font-black uppercase flex items-center gap-1.5"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tutup</span>
            </button>
          </div>
        </div>

        {/* Isi studio */}
        <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[236px_minmax(0,1fr)] xl:grid-cols-[236px_minmax(0,1fr)_336px]">
          {/* Perpustakaan tema */}
          <aside className="flex flex-col gap-2.5 min-h-0 max-h-[300px] lg:max-h-none p-3 border-b lg:border-b-0 lg:border-r border-white/10 bg-black/20">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">Perpustakaan</span>
              <span className="text-[9px] font-mono text-gray-400">{library.themes.length}/{CUSTOM_THEME_LIMITS.maxThemes}</span>
            </div>
            <button
              type="button"
              onClick={() => { onCreate(); setTab('html'); }}
              className="h-9 shrink-0 btn-primary rounded-xl text-[10px] font-black uppercase flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Tema Baru
            </button>
            <ThemeLibraryList
              library={library}
              query={query}
              onQueryChange={onQueryChange}
              variant="studio"
            />
            <div className="grid grid-cols-2 gap-2 shrink-0 pt-0.5">
              <button
                type="button"
                onClick={onExport}
                className="h-8 btn-secondary border rounded-lg text-[9px] font-black uppercase flex items-center justify-center gap-1.5"
              >
                <Download className="w-3 h-3" /> Ekspor
              </button>
              <button
                type="button"
                onClick={onRequestImport}
                className="h-8 btn-secondary border rounded-lg text-[9px] font-black uppercase flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3 h-3" /> Impor
              </button>
            </div>
          </aside>

          {/* Editor */}
          <main className="flex flex-col min-h-0 min-w-0 p-3 sm:p-4 gap-3 overflow-y-auto custom-scrollbar">
            {!active ? (
              <div className="flex-1 grid place-items-center text-center p-6">
                <div className="space-y-2 max-w-xs">
                  <div className="w-11 h-11 mx-auto rounded-2xl bg-primary/10 border border-primary/25 grid place-items-center">
                    <Code2 className={`w-5 h-5 ${PRIMARY_TEXT}`} />
                  </div>
                  <div className="text-[12px] font-black text-white">Belum ada tema custom</div>
                  <p className="text-[10px] text-gray-400 leading-relaxed">Klik Tema Baru untuk membuat tema dari template default, lalu mulai ubah HTML, CSS, dan JS.</p>
                </div>
              </div>
            ) : (
              <>
                {/* Nama + aksi utama */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className={`w-9 h-9 rounded-xl grid place-items-center text-[11px] font-black shrink-0 shadow-sm ${themeAvatarClass(active.id)}`}>
                      {themeInitial(active.name)}
                    </span>
                    <input
                      value={active.name}
                      maxLength={CUSTOM_THEME_LIMITS.maxName}
                      aria-label="Nama tema aktif"
                      onChange={(e) => library.renameTheme(active.id, e.target.value)}
                      onBlur={() => { if (!active.name.trim()) library.renameTheme(active.id, 'Custom'); }}
                      placeholder="Nama tema"
                      className="min-w-0 flex-1 h-10 bg-black/30 border border-white/10 rounded-xl px-3 text-[13px] font-bold text-white outline-none transition-colors focus:border-primary/60"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={onCopyAi}
                      title="Copy template + panduan untuk AI"
                      className="h-10 px-3 btn-primary rounded-xl text-[10px] font-black uppercase flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> Copy untuk AI
                    </button>
                    <button
                      type="button"
                      onClick={onCopyCode}
                      title="Copy Kode (HTML + CSS + JS)"
                      aria-label="Copy Kode"
                      className="h-10 w-10 grid place-items-center btn-secondary border rounded-xl"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => { onDuplicate(); setTab('html'); }}
                      title="Duplikat tema aktif"
                      aria-label="Duplikat tema aktif"
                      className="h-10 w-10 grid place-items-center btn-secondary border rounded-xl"
                    >
                      <Files className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestReset(active)}
                      title="Reset ke template default"
                      aria-label="Reset ke template default"
                      className="h-10 w-10 grid place-items-center btn-secondary border rounded-xl"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDelete(active)}
                      title="Hapus tema"
                      aria-label="Hapus tema"
                      className="h-10 w-10 grid place-items-center btn-secondary border rounded-xl"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Peringatan */}
                {library.storageError && (
                  <div className={`shrink-0 flex items-start gap-2 px-3 py-2 ${PRIMARY_ALERT}`}>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{library.storageError}</span>
                  </div>
                )}
                {urlTooLong && (
                  <div className={`shrink-0 flex items-start gap-2 px-3 py-2 ${PRIMARY_ALERT}`}>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>Parameter tema di URL OBS terlalu panjang ({formatCount(urlLength)} karakter, maksimal {formatCount(CUSTOM_THEME_LIMITS.maxUrlParam)}). Ringkas CSS/JS agar bisa disalin ke OBS.</span>
                  </div>
                )}
                {sizeTooBig && (
                  <div className={`shrink-0 flex items-start gap-2 px-3 py-2 ${PRIMARY_ALERT}`}>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>Kode tema melebihi batas ({formatCount(activeSize)} karakter). Batas: HTML {formatCount(CUSTOM_THEME_LIMITS.maxHtml)}, CSS {formatCount(CUSTOM_THEME_LIMITS.maxCss)}, JS {formatCount(CUSTOM_THEME_LIMITS.maxJs)}, total {formatCount(CUSTOM_THEME_LIMITS.maxTotal)} karakter.</span>
                  </div>
                )}

                {/* Tab + status */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/30 border border-white/10">
                    {EDITOR_TABS.map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setTab(t.key)}
                        className={`h-8 px-3 rounded-lg text-[10px] font-black uppercase flex items-center gap-1.5 transition-colors ${
                          tab === t.key
                            ? 'btn-primary'
                            : 'text-gray-400 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        {t.label}
                        <span className="text-[9px] font-mono">{formatCount(active[t.key].length)}</span>
                      </button>
                    ))}
                  </div>
                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                    <span className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-[9px] font-black uppercase tracking-wide ${STATUS_CHIP_CLASS.primary}`}>
                      <Check className="w-3 h-3" /> Tersimpan
                    </span>
                    <span className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-[9px] font-black uppercase tracking-wide max-w-[230px] truncate ${STATUS_CHIP_CLASS[urlStatus.tone]}`}>
                      {urlStatus.label}
                    </span>
                  </div>
                </div>

                {/* Editor Monaco */}
                <div className="flex-1 min-h-[300px] rounded-2xl overflow-hidden border border-white/10 bg-[#1e1e1e] shadow-inner flex flex-col">
                  <div
                    className="h-8 shrink-0 px-3 flex items-center justify-between gap-2 border-b"
                    style={{ background: '#18181b', borderColor: 'rgba(255,255,255,0.08)', color: '#a1a1aa' }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full bg-[var(--primary-muted)]" />
                        <span className="w-2.5 h-2.5 rounded-full bg-[var(--primary-muted)] opacity-60" />
                        <span className="w-2.5 h-2.5 rounded-full bg-[var(--primary-muted)] opacity-30" />
                      </span>
                      <span className="text-[10px] font-mono truncate" style={{ color: '#d4d4d8' }}>{currentTabMeta.file}</span>
                    </div>
                    <span className="text-[9px] font-mono uppercase tracking-wider shrink-0" style={{ color: '#a1a1aa' }}>Monaco Editor</span>
                  </div>
                  <div className="flex-1 min-h-0 relative">
                    <div className="absolute inset-0">
                      <Editor
                        key={`${active.id}-${tab}`}
                        height="100%"
                        language={currentTabMeta.language}
                        theme="vs-dark"
                        value={active[tab]}
                        onChange={(value) => library.updateThemeCode(active.id, { [tab]: value ?? '' })}
                        loading={<span className="text-[11px]" style={{ color: '#a1a1aa' }}>Memuat editor...</span>}
                        options={{
                          minimap: { enabled: false },
                          fontSize: 12.5,
                          fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
                          lineHeight: 19,
                          lineNumbers: 'on',
                          lineDecorationsWidth: 8,
                          lineNumbersMinChars: 3,
                          glyphMargin: false,
                          folding: true,
                          wordWrap: 'on',
                          scrollBeyondLastLine: false,
                          automaticLayout: true,
                          tabSize: 2,
                          insertSpaces: true,
                          padding: { top: 10, bottom: 10 },
                          smoothScrolling: true,
                          cursorBlinking: 'smooth',
                          renderLineHighlight: 'line',
                          bracketPairColorization: { enabled: true },
                          scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8, useShadows: false },
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Meter ukuran + hint */}
                <div className="shrink-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[9px]">
                    <span className="text-gray-400">Ukuran total kode</span>
                    <span className={`font-mono ${sizeTooBig || sizePct >= 80 ? PRIMARY_TEXT : 'text-gray-400'}`}>
                      {formatCount(activeSize)} / {formatCount(CUSTOM_THEME_LIMITS.maxTotal)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-300 bg-primary" style={{ width: `${sizePct}%` }} />
                  </div>
                  <p className="text-[10px] text-gray-400 leading-relaxed">
                    Preview dan URL OBS diperbarui otomatis setelah kode berhenti berubah. Kode tema hanya berjalan di iframe sandbox di halaman display, tanpa akses ke cookie, localStorage, atau halaman utama.
                  </p>
                </div>
              </>
            )}
          </main>

          {/* Preview langsung */}
          <aside className="hidden xl:flex flex-col min-h-0 p-3 gap-3 border-l border-white/10 bg-black/20">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 flex items-center gap-1.5">
                <Monitor className={`w-3.5 h-3.5 ${PRIMARY_TEXT}`} /> Preview Langsung
              </span>
              <span className={`inline-flex items-center gap-1.5 text-[9px] font-black uppercase tracking-wide ${PRIMARY_TEXT}`}>
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" /> Live
              </span>
            </div>
            <div className="flex-1 min-h-[220px] bg-black border border-primary/20 rounded-2xl overflow-hidden relative shadow-2xl">
              {urlTooLong && (
                <div className={`absolute top-2 inset-x-2 z-10 px-2.5 py-1.5 text-[10px] font-bold shadow-lg ${PRIMARY_ALERT_SOLID}`}>
                  URL terlalu panjang, preview memakai template default. Ringkas kode agar tema tampil di preview dan OBS.
                </div>
              )}
              {previewSrc ? (
                <iframe
                  key={previewSrc}
                  src={previewSrc}
                  className="absolute inset-0 w-full h-full border-0 bg-transparent"
                  title="Preview tema custom"
                />
              ) : (
                <div className="absolute inset-0 grid place-items-center text-[10px] text-gray-400">Preview belum siap...</div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 shrink-0">
              {previewHref ? (
                <a
                  href={previewHref}
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 btn-secondary border rounded-xl text-[9px] font-black uppercase flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Popout
                </a>
              ) : <span />}
              {obsHref ? (
                <a
                  href={obsHref}
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 btn-primary rounded-xl text-[9px] font-black uppercase flex items-center justify-center gap-1.5"
                >
                  <Monitor className="w-3.5 h-3.5" /> Buka OBS
                </a>
              ) : <span />}
            </div>
            <p className="shrink-0 text-[9px] text-gray-400 leading-relaxed text-center">
              Simulasi dummy mengalir otomatis seperti chat asli. Preview ikut berubah ±300ms setelah kode berhenti diedit.
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}
