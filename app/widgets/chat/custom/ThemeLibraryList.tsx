'use client';

import { useMemo, useState } from 'react';
import { Check, Pencil, Search, X } from 'lucide-react';
import type { CustomThemesController } from './useCustomThemes';
import type { CustomChatTheme } from './types';
import { CUSTOM_THEME_LIMITS, customThemeTotalSize } from './types';
import { PRIMARY_TEXT, formatCount, themeAvatarClass, themeInitial } from './ui';

export function ThemeLibraryList({
  library,
  query,
  onQueryChange,
  variant = 'inline',
}: {
  library: CustomThemesController;
  query: string;
  onQueryChange: (value: string) => void;
  variant?: 'inline' | 'studio';
}) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...library.themes].sort(
      (a, b) =>
        a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }) ||
        a.id.localeCompare(b.id),
    );
    if (!q) return sorted;
    return sorted.filter((t) => t.name.toLowerCase().includes(q));
  }, [library.themes, query]);

  const startRename = (theme: CustomChatTheme) => {
    setRenamingId(theme.id);
    setRenameDraft(theme.name);
  };

  const cancelRename = () => {
    setRenamingId(null);
    setRenameDraft('');
  };

  const commitRename = () => {
    if (!renamingId) return;
    const next = renameDraft.trim() || 'Custom';
    library.renameTheme(renamingId, next);
    cancelRename();
  };

  return (
    <>
      <div className="relative shrink-0">
        <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Cari tema custom..."
          aria-label="Cari tema custom"
          className="w-full h-9 rounded-xl border border-white/10 bg-black/30 pl-8 pr-8 text-[11px] text-white outline-none transition-colors placeholder:text-[#64748b] dark:placeholder:text-[#94a3b8] focus:border-primary/60"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            title="Hapus pencarian"
            aria-label="Hapus pencarian"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:bg-white/10 hover:text-white"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      <div
        className={`custom-scrollbar rounded-xl border border-white/10 bg-black/20 divide-y divide-white/5 overflow-y-auto ${
          variant === 'studio' ? 'flex-1 min-h-[120px]' : 'max-h-52'
        }`}
      >
        {filtered.map((theme) => {
          const isActive = theme.id === library.activeId;
          const isRenaming = renamingId === theme.id;
          const size = customThemeTotalSize(theme);
          return (
            <div
              key={theme.id}
              className={`group flex items-center gap-1.5 px-2 py-2 transition-colors ${
                isActive ? 'bg-primary/10' : 'hover:bg-white/5'
              }`}
            >
              {isRenaming ? (
                <>
                  <span className={`w-7 h-7 rounded-lg grid place-items-center text-[10px] font-black shrink-0 ${themeAvatarClass(theme.id)}`}>
                    {themeInitial(renameDraft || theme.name)}
                  </span>
                  <input
                    autoFocus
                    value={renameDraft}
                    maxLength={CUSTOM_THEME_LIMITS.maxName}
                    aria-label="Nama tema"
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        commitRename();
                      }
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        cancelRename();
                      }
                    }}
                    className="flex-1 min-w-0 h-8 bg-black/40 border border-primary/40 rounded-lg px-2 text-[11px] text-white outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={commitRename}
                    title="Simpan nama"
                    aria-label="Simpan nama"
                    className={`p-1.5 rounded-lg hover:bg-white/10 shrink-0 ${PRIMARY_TEXT}`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={cancelRename}
                    title="Batal"
                    aria-label="Batal ganti nama"
                    className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => library.selectTheme(theme.id)}
                    aria-pressed={isActive}
                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                  >
                    <span className={`w-7 h-7 rounded-lg grid place-items-center text-[10px] font-black shrink-0 shadow-sm ${themeAvatarClass(theme.id)}`}>
                      {themeInitial(theme.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[11px] font-bold text-white truncate">{theme.name || 'Custom'}</span>
                        {isActive && (
                          <span className="shrink-0 text-[9px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-primary text-[var(--primary-foreground)]">
                            Aktif
                          </span>
                        )}
                      </span>
                      <span className="block text-[9px] text-gray-400 truncate">
                        {formatCount(size)} karakter {isActive ? '· dipakai di preview & OBS' : '· klik untuk pakai'}
                      </span>
                    </span>
                    {isActive && <Check className={`w-3.5 h-3.5 shrink-0 ${PRIMARY_TEXT}`} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => startRename(theme)}
                    title="Ganti nama"
                    aria-label={`Ganti nama ${theme.name || 'Custom'}`}
                    className="p-1.5 rounded-lg text-gray-400 hover:bg-white/10 hover:text-white shrink-0"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="px-3 py-6 flex flex-col items-center gap-2 text-center">
            <div className="w-9 h-9 rounded-xl bg-white/5 grid place-items-center">
              <Search className="w-4 h-4 text-gray-400" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-white">Tidak ada tema yang cocok</div>
              <div className="text-[10px] text-gray-400 mt-0.5">Coba kata kunci lain atau buat tema baru.</div>
            </div>
            <button
              type="button"
              onClick={() => onQueryChange('')}
              className="h-7 px-2.5 rounded-lg btn-secondary border text-[9px] font-black uppercase flex items-center gap-1"
            >
              <X className="w-3 h-3" /> Hapus Pencarian
            </button>
          </div>
        )}
      </div>
    </>
  );
}
