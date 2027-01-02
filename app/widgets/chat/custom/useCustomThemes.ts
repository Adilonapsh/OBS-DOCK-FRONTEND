'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createDefaultCustomTheme } from './defaultTemplate';
import type { CustomChatTheme } from './types';
import { CUSTOM_THEME_LIMITS } from './types';
import {
  createCustomThemeId,
  normalizeCustomTheme,
  sanitizeCustomThemeName,
  uniqueCustomThemeName,
} from './validation';

const STORAGE_KEY = 'chat-custom-themes';

type ImportResult = { ok: true; count: number } | { ok: false; error: string };

export function useCustomThemes() {
  const [themes, setThemes] = useState<CustomChatTheme[]>([]);
  const [activeId, setActiveId] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [storageError, setStorageError] = useState('');

  useEffect(() => {
    let list: CustomChatTheme[] = [];
    let active = '';
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { activeId?: unknown; themes?: unknown };
        if (Array.isArray(parsed?.themes)) {
          for (const item of parsed.themes) {
            const theme = normalizeCustomTheme(item, { allowEmptyCode: true });
            if (theme) list.push(theme);
          }
        }
        if (typeof parsed?.activeId === 'string') active = parsed.activeId;
      }
    } catch {
      list = [];
    }

    // Dedupe id agar daftar tetap konsisten.
    const seen = new Set<string>();
    list = list.slice(0, CUSTOM_THEME_LIMITS.maxThemes).map((theme) => {
      let id = theme.id;
      if (seen.has(id)) id = createCustomThemeId();
      seen.add(id);
      return id === theme.id ? theme : { ...theme, id };
    });

    if (list.length === 0) {
      const def = createDefaultCustomTheme(createCustomThemeId(), 'Custom 1');
      list = [def];
      active = def.id;
    }
    if (!list.some((t) => t.id === active)) active = list[0].id;

    setThemes(list);
    setActiveId(active);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, activeId, themes }));
        setStorageError('');
      } catch {
        setStorageError('Gagal menyimpan tema ke penyimpanan browser. Penyimpanan lokal mungkin penuh.');
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [loaded, themes, activeId]);

  const activeTheme = useMemo(
    () => themes.find((t) => t.id === activeId) ?? themes[0] ?? null,
    [themes, activeId],
  );

  const selectTheme = useCallback((id: string) => {
    setActiveId(id);
  }, []);

  const createTheme = useCallback((): string | null => {
    if (themes.length >= CUSTOM_THEME_LIMITS.maxThemes) return null;
    const id = createCustomThemeId();
    setThemes((prev) => {
      if (prev.length >= CUSTOM_THEME_LIMITS.maxThemes) return prev;
      return [...prev, createDefaultCustomTheme(id, uniqueCustomThemeName('Custom', prev))];
    });
    setActiveId(id);
    return id;
  }, [themes.length]);

  const duplicateTheme = useCallback((id: string): string | null => {
    const source = themes.find((t) => t.id === id);
    if (!source || themes.length >= CUSTOM_THEME_LIMITS.maxThemes) return null;
    const newId = createCustomThemeId();
    const copy: CustomChatTheme = {
      ...source,
      id: newId,
      name: uniqueCustomThemeName(`${source.name} Copy`, themes),
      updatedAt: Date.now(),
    };
    setThemes((prev) => [...prev, copy]);
    setActiveId(newId);
    return newId;
  }, [themes]);

  const renameTheme = useCallback((id: string, name: string) => {
    const nextName = String(name ?? '').slice(0, CUSTOM_THEME_LIMITS.maxName);
    setThemes((prev) => prev.map((t) => (t.id === id ? { ...t, name: nextName } : t)));
  }, []);

  const updateThemeCode = useCallback((id: string, patch: Partial<Pick<CustomChatTheme, 'html' | 'css' | 'js'>>) => {
    setThemes((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: Date.now() } : t)));
  }, []);

  const resetTheme = useCallback((id: string) => {
    setThemes((prev) => prev.map((t) => {
      if (t.id !== id) return t;
      const def = createDefaultCustomTheme(t.id, t.name);
      return { ...t, html: def.html, css: def.css, js: def.js, updatedAt: Date.now() };
    }));
  }, []);

  const deleteTheme = useCallback((id: string) => {
    const remaining = themes.filter((t) => t.id !== id);
    if (remaining.length === 0) {
      const def = createDefaultCustomTheme(createCustomThemeId(), 'Custom 1');
      setThemes([def]);
      setActiveId(def.id);
      return;
    }
    setThemes(remaining);
    if (activeId === id) setActiveId(remaining[0].id);
  }, [themes, activeId]);

  const importFromJson = useCallback((raw: string): ImportResult => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'File JSON tidak valid.' };
    }
    const obj = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
    const listRaw: unknown[] | null = Array.isArray(parsed)
      ? parsed
      : obj && Array.isArray(obj.themes)
        ? (obj.themes as unknown[])
        : obj && ('html' in obj || 'css' in obj || 'js' in obj)
          ? [obj]
          : null;
    if (!listRaw || listRaw.length === 0) return { ok: false, error: 'File JSON tidak berisi daftar tema.' };
    if (themes.length + listRaw.length > CUSTOM_THEME_LIMITS.maxThemes) {
      return { ok: false, error: `Maksimal ${CUSTOM_THEME_LIMITS.maxThemes} tema custom. Hapus beberapa tema dulu.` };
    }
    const imported: CustomChatTheme[] = [];
    for (const item of listRaw) {
      // Impor wajib punya minimal satu kode (HTML/CSS/JS) agar file asal-asalan ditolak.
      const theme = normalizeCustomTheme(item);
      if (!theme) return { ok: false, error: 'Ada tema yang tidak valid atau melebihi batas ukuran kode.' };
      imported.push({ ...theme, id: createCustomThemeId(), updatedAt: Date.now() });
    }
    setThemes((prev) => [...prev, ...imported]);
    setActiveId(imported[0].id);
    return { ok: true, count: imported.length };
  }, [themes.length]);

  const upsertFromPayload = useCallback((payload: CustomChatTheme) => {
    setThemes((prev) => {
      const idx = prev.findIndex((t) => t.id === payload.id);
      if (idx >= 0) {
        const cur = prev[idx];
        if (cur.name === payload.name && cur.html === payload.html && cur.css === payload.css && cur.js === payload.js) {
          return prev;
        }
        const copy = [...prev];
        copy[idx] = {
          ...cur,
          name: sanitizeCustomThemeName(payload.name),
          html: payload.html,
          css: payload.css,
          js: payload.js,
          updatedAt: Date.now(),
        };
        return copy;
      }
      if (prev.length >= CUSTOM_THEME_LIMITS.maxThemes) {
        return [...prev.slice(0, CUSTOM_THEME_LIMITS.maxThemes - 1), payload];
      }
      return [...prev, payload];
    });
    setActiveId(payload.id);
  }, []);

  return {
    loaded,
    themes,
    activeId,
    activeTheme,
    storageError,
    selectTheme,
    createTheme,
    duplicateTheme,
    renameTheme,
    updateThemeCode,
    resetTheme,
    deleteTheme,
    importFromJson,
    upsertFromPayload,
  };
}

export type CustomThemesController = ReturnType<typeof useCustomThemes>;
