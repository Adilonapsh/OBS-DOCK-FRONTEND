'use client';

import { useCallback, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  Files,
  Maximize2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { gooeyToast } from 'goey-toast';
import type { CustomThemesController } from './useCustomThemes';
import type { CustomChatTheme } from './types';
import { CUSTOM_THEME_LIMITS, customThemeTotalSize } from './types';
import { buildCustomThemeAiPrompt, formatCustomThemeCode } from './defaultTemplate';
import { ThemeLibraryList } from './ThemeLibraryList';
import { CustomThemeStudio } from './CustomThemeStudio';
import {
  PRIMARY_TEXT,
  STATUS_CHIP_CLASS,
  copyText,
  downloadThemesJson,
  formatCount,
  themeAvatarClass,
  themeInitial,
} from './ui';

type ConfirmState = { kind: 'reset' | 'delete'; id: string; name: string };

const PRIMARY_ALERT = `flex items-start gap-2 text-[10px] ${PRIMARY_TEXT} bg-primary/10 border border-primary/25 rounded-xl p-2.5`;

export function CustomThemeManager({
  library,
  urlLength,
  encoding = false,
  urlReady = false,
  previewSrc,
  previewHref,
  obsHref,
}: {
  library: CustomThemesController;
  urlLength: number;
  encoding?: boolean;
  urlReady?: boolean;
  previewSrc?: string;
  previewHref?: string;
  obsHref?: string;
}) {
  const [studioOpen, setStudioOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [query, setQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const active = library.activeTheme;
  const activeSize = active ? customThemeTotalSize(active) : 0;
  const sizeTooBig = !!active && (
    active.html.length > CUSTOM_THEME_LIMITS.maxHtml ||
    active.css.length > CUSTOM_THEME_LIMITS.maxCss ||
    active.js.length > CUSTOM_THEME_LIMITS.maxJs ||
    activeSize > CUSTOM_THEME_LIMITS.maxTotal
  );
  const urlTooLong = urlLength > CUSTOM_THEME_LIMITS.maxUrlParam;
  const urlStatus = urlTooLong
    ? { tone: 'primary' as const, label: `URL terlalu panjang (${formatCount(urlLength)}/${formatCount(CUSTOM_THEME_LIMITS.maxUrlParam)})` }
    : encoding
      ? { tone: 'muted' as const, label: 'Memperbarui URL...' }
      : urlReady
        ? { tone: 'primary' as const, label: 'URL OBS siap' }
        : { tone: 'muted' as const, label: 'Menyiapkan URL...' };

  const closeStudio = useCallback(() => setStudioOpen(false), []);

  const handleCreate = () => {
    const id = library.createTheme();
    if (!id) {
      gooeyToast.error(`Maksimal ${CUSTOM_THEME_LIMITS.maxThemes} tema custom.`);
      return;
    }
    gooeyToast.success('Tema custom baru dibuat dari template default.');
  };

  const handleDuplicate = () => {
    if (!active) return;
    const id = library.duplicateTheme(active.id);
    if (!id) {
      gooeyToast.error(`Maksimal ${CUSTOM_THEME_LIMITS.maxThemes} tema custom.`);
      return;
    }
    gooeyToast.success('Tema berhasil diduplikat.');
  };

  const requestReset = (theme: CustomChatTheme) => {
    setConfirm({ kind: 'reset', id: theme.id, name: theme.name || 'Custom' });
  };

  const requestDelete = (theme: CustomChatTheme) => {
    setConfirm({ kind: 'delete', id: theme.id, name: theme.name || 'Custom' });
  };

  const runConfirm = () => {
    if (!confirm) return;
    if (confirm.kind === 'reset') {
      library.resetTheme(confirm.id);
      gooeyToast.info('Kode tema dikembalikan ke template default.');
    } else {
      library.deleteTheme(confirm.id);
      gooeyToast.info('Tema custom dihapus.');
    }
    setConfirm(null);
  };

  const copyAiPrompt = async () => {
    if (!active) return;
    const ok = await copyText(buildCustomThemeAiPrompt(active));
    if (ok) gooeyToast.success('Template dan panduan AI disalin.');
    else gooeyToast.error('Gagal menyalin ke clipboard.');
  };

  const copyCode = async () => {
    if (!active) return;
    const ok = await copyText(formatCustomThemeCode(active));
    if (ok) gooeyToast.success('Kode HTML, CSS, dan JS disalin.');
    else gooeyToast.error('Gagal menyalin ke clipboard.');
  };

  const exportJson = () => {
    downloadThemesJson(library.themes);
    gooeyToast.success(`${library.themes.length} tema diekspor ke JSON.`);
  };

  const requestImport = () => fileInputRef.current?.click();

  const importJsonFile = async (file: File) => {
    if (file.size > 2_000_000) {
      gooeyToast.error('File JSON terlalu besar (maksimal 2 MB).');
      return;
    }
    try {
      const text = await file.text();
      const res = library.importFromJson(text);
      if (res.ok) {
        gooeyToast.success(`${res.count} tema diimpor.`);
      } else {
        gooeyToast.error(res.error);
      }
    } catch {
      gooeyToast.error('Gagal membaca file JSON.');
    }
  };

  const secondaryBtn = 'h-9 px-2.5 btn-secondary border rounded-xl text-[10px] font-black uppercase flex items-center justify-center gap-1.5 disabled:opacity-40';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-white font-black uppercase text-[11px] tracking-widest flex items-center gap-2">
          <Code2 className={`w-4 h-4 ${PRIMARY_TEXT}`} /> Tema Custom
        </h2>
        <span className="text-[9px] font-mono text-gray-400">{library.themes.length}/{CUSTOM_THEME_LIMITS.maxThemes} tema</span>
      </div>

      {!active && !library.loaded ? (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-center text-[11px] text-gray-400">
          Memuat tema custom...
        </div>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-white/5 overflow-hidden">
          {/* Kartu tema aktif */}
          {active && (
            <div className="p-3.5 space-y-3 border-b border-white/10 bg-primary/[0.06]">
              <div className="flex items-start gap-2.5">
                <span className={`w-10 h-10 rounded-xl grid place-items-center text-[12px] font-black shrink-0 shadow-sm ${themeAvatarClass(active.id)}`}>
                  {themeInitial(active.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[13px] font-black text-white truncate max-w-full">{active.name || 'Custom'}</span>
                    <span className="inline-flex items-center gap-1 shrink-0 text-[9px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-primary text-[var(--primary-foreground)]">
                      <span className="w-1 h-1 rounded-full bg-[var(--primary-foreground)]" /> Aktif
                    </span>
                  </div>
                  <p className="text-[10px] text-gray-400 mt-1 leading-relaxed">
                    Tema custom dengan HTML, CSS, dan JS sendiri. Hanya tema aktif yang ikut ke URL OBS.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <span className={`inline-flex items-center gap-1 h-6 px-2 rounded-full border text-[9px] font-bold ${STATUS_CHIP_CLASS.primary}`}>
                  <Check className="w-2.5 h-2.5" /> Tersimpan otomatis
                </span>
                <span className={`inline-flex items-center h-6 px-2 rounded-full border text-[9px] font-bold ${STATUS_CHIP_CLASS[urlStatus.tone]}`}>
                  {urlStatus.label}
                </span>
                <span className={`inline-flex items-center h-6 px-2 rounded-full border text-[9px] font-bold ${STATUS_CHIP_CLASS.muted}`}>
                  {formatCount(activeSize)} karakter
                </span>
              </div>

              <button
                type="button"
                onClick={() => setStudioOpen(true)}
                className="w-full h-10 btn-primary rounded-xl text-[11px] font-black uppercase flex items-center justify-center gap-2 shadow-lg shadow-primary/10"
              >
                <Maximize2 className="w-4 h-4" /> Buka Studio Tema
              </button>
            </div>
          )}

          {/* Peringatan utama */}
          {(library.storageError || urlTooLong || sizeTooBig) && (
            <div className="p-3 pb-0 space-y-2">
              {library.storageError && (
                <div className={PRIMARY_ALERT}>
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{library.storageError}</span>
                </div>
              )}
              {urlTooLong && (
                <div className={PRIMARY_ALERT}>
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>Parameter tema di URL OBS terlalu panjang ({formatCount(urlLength)} karakter, maksimal {formatCount(CUSTOM_THEME_LIMITS.maxUrlParam)}). Ringkas CSS/JS agar bisa disalin ke OBS.</span>
                </div>
              )}
              {sizeTooBig && (
                <div className={PRIMARY_ALERT}>
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>Kode tema melebihi batas ({formatCount(activeSize)} karakter). Batas: HTML {formatCount(CUSTOM_THEME_LIMITS.maxHtml)}, CSS {formatCount(CUSTOM_THEME_LIMITS.maxCss)}, JS {formatCount(CUSTOM_THEME_LIMITS.maxJs)}, total {formatCount(CUSTOM_THEME_LIMITS.maxTotal)} karakter.</span>
                </div>
              )}
            </div>
          )}

          {/* Perpustakaan tema */}
          <div className="p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">Perpustakaan Tema</span>
              <button
                type="button"
                onClick={handleCreate}
                className="h-8 px-2.5 btn-primary rounded-lg text-[9px] font-black uppercase flex items-center gap-1.5"
              >
                <Plus className="w-3 h-3" /> Tema Baru
              </button>
            </div>

            <ThemeLibraryList
              library={library}
              query={query}
              onQueryChange={setQuery}
              variant="inline"
            />

            {active && (
              <div className="space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">Aksi Cepat</div>
                <button
                  type="button"
                  onClick={copyAiPrompt}
                  className="w-full h-9 px-3 btn-primary rounded-xl text-[10px] font-black uppercase flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Copy Template untuk AI
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={copyCode} className={secondaryBtn}>
                    <Copy className="w-3.5 h-3.5" /> Copy Kode
                  </button>
                  <button type="button" onClick={handleDuplicate} disabled={!active} className={secondaryBtn}>
                    <Files className="w-3.5 h-3.5" /> Duplikat
                  </button>
                  <button type="button" onClick={exportJson} className={secondaryBtn}>
                    <Download className="w-3.5 h-3.5" /> Ekspor JSON
                  </button>
                  <button type="button" onClick={requestImport} className={secondaryBtn}>
                    <Upload className="w-3.5 h-3.5" /> Impor JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => active && requestReset(active)}
                    disabled={!active}
                    className={secondaryBtn}
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset Default
                  </button>
                  <button
                    type="button"
                    onClick={() => active && requestDelete(active)}
                    disabled={!active}
                    className={secondaryBtn}
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void importJsonFile(file);
        }}
      />

      {/* Panduan singkat */}
      <details className="group rounded-2xl border border-white/10 bg-white/5 overflow-hidden">
        <summary className="flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-gray-300">
            <BookOpen className={`w-3.5 h-3.5 ${PRIMARY_TEXT}`} /> Panduan Singkat
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-3 pb-3 pt-2.5 space-y-2 text-[10px] text-gray-400 leading-relaxed border-t border-white/5">
          <p>
            Kode tema hanya berjalan di <b className="text-white">iframe sandbox</b> di halaman display, terpisah dari aplikasi. Tidak ada akses ke cookie, localStorage, atau halaman utama.
          </p>
          <p>
            Data chat dikirim ke <code className="bg-white/10 px-1 rounded text-white">window.renderChat(data)</code> berisi <code className="bg-white/10 px-1 rounded text-white">settings</code>, <code className="bg-white/10 px-1 rounded text-white">chats</code>, dan <code className="bg-white/10 px-1 rounded text-white">bttvMap</code>. Tulis data chat dengan <code className="bg-white/10 px-1 rounded text-white">textContent</code>.
          </p>
          <p>
            Preview dan parameter <code className="bg-white/10 px-1 rounded text-white">ct</code> di URL OBS diperbarui otomatis setelah kode berhenti berubah. Salin ulang URL OBS setiap kali mengganti tema aktif atau mengubah kode.
          </p>
          <p>
            Untuk AI: klik <b className="text-white">Copy Template untuk AI</b>, tempel ke AI, lalu masukkan hasil HTML, CSS, dan JS ke tab editor di Studio.
          </p>
        </div>
      </details>

      {/* Studio fullscreen */}
      {studioOpen && (
        <CustomThemeStudio
          onClose={closeStudio}
          confirmOpen={!!confirm}
          library={library}
          query={query}
          onQueryChange={setQuery}
          urlLength={urlLength}
          encoding={encoding}
          urlReady={urlReady}
          previewSrc={previewSrc}
          previewHref={previewHref}
          obsHref={obsHref}
          onCreate={handleCreate}
          onDuplicate={handleDuplicate}
          onCopyAi={copyAiPrompt}
          onCopyCode={copyCode}
          onExport={exportJson}
          onRequestImport={requestImport}
          onRequestReset={requestReset}
          onRequestDelete={requestDelete}
        />
      )}

      {/* Dialog konfirmasi */}
      {confirm && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirm(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setConfirm(null);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={confirm.kind === 'delete' ? 'Hapus tema custom' : 'Reset tema custom'}
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#121212] p-4 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl grid place-items-center shrink-0 bg-primary/10 border border-primary/25">
                <AlertTriangle className={`w-5 h-5 ${PRIMARY_TEXT}`} />
              </div>
              <div className="min-w-0">
                <h3 className="text-[13px] font-black text-white">
                  {confirm.kind === 'delete' ? 'Hapus tema custom?' : 'Reset ke template default?'}
                </h3>
                <p className="mt-1 text-[11px] text-gray-400 leading-relaxed">
                  {confirm.kind === 'delete' ? (
                    <>Tema <b className="text-white">&quot;{confirm.name}&quot;</b> akan dihapus permanen dari perpustakaan browser ini. Tindakan ini tidak bisa dibatalkan.</>
                  ) : (
                    <>Semua kode HTML, CSS, dan JS tema <b className="text-white">&quot;{confirm.name}&quot;</b> akan diganti dengan template default.</>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirm(null)}
                autoFocus
                className="h-9 px-3.5 btn-secondary border rounded-xl text-[10px] font-black uppercase"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={runConfirm}
                className="h-9 px-3.5 btn-primary rounded-xl text-[10px] font-black uppercase"
              >
                {confirm.kind === 'delete' ? 'Hapus Tema' : 'Reset Kode'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
