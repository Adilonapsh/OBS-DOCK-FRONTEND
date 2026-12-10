'use client';

import {
  STINGER_DEFAULTS,
  normalizeStingerFont,
  normalizeStingerTheme,
  normalizeStingerTrigger,
  parseStingerEmotesParam,
  parseStingerUploads,
  type StingerSettings,
} from '../config';
import { createUseWidgetSettings } from '../../_shared/hooks/useWidgetSettings';

const STORAGE_KEY = 'stinger-settings';

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : parseInt(String(value), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function oneOf(value: unknown, allowed: readonly string[], fallback: string): string {
  return typeof value === 'string' && allowed.includes(value) ? value : fallback;
}

export const useStingerSettings = createUseWidgetSettings(STORAGE_KEY, STINGER_DEFAULTS, {
  // uploads disimpan sebagai JSON; URL publik memakai ?emotes= (JSON array).
  parseValue: (key) => (key === 'uploads' ? { skip: true } : undefined),
  extraParams: (get, s) => {
    const circle = get('circle');
    if (circle !== null) s.circleAvatar = circle === '1' || circle === 'true';

    const source = get('source');
    if (source !== null) s.imageSource = oneOf(source, ['auto', 'upload', 'default'], STINGER_DEFAULTS.imageSource);

    // Nilai lama (member/chat/all) dinormalisasi ke pemicu baru. Join & chat
    // hanya mengumpulkan avatar, bukan memicu animasi.
    const trigger = get('trigger');
    if (trigger !== null) s.trigger = normalizeStingerTrigger(trigger);

    const speed = get('speed');
    if (speed !== null) s.speed = oneOf(speed, ['fast', 'normal', 'slow'], STINGER_DEFAULTS.speed);

    const direction = get('direction');
    if (direction !== null) s.direction = oneOf(direction, ['bottom', 'top', 'left', 'right'], STINGER_DEFAULTS.direction);

    const theme = get('theme');
    if (theme !== null) s.theme = normalizeStingerTheme(theme);

    const font = get('font');
    if (font !== null) s.font = normalizeStingerFont(font);

    const emotes = get('emotes') || get('uploads');
    if (emotes) {
      const parsed = parseStingerEmotesParam(emotes);
      if (parsed.length) s.uploads = JSON.stringify(parsed);
    }
  },
  validateLoaded: (loaded) => {
    const l = loaded as StingerSettings;
    l.size = clampInt(l.size, 130, 350, STINGER_DEFAULTS.size);
    l.density = clampInt(l.density, 200, 550, STINGER_DEFAULTS.density);
    l.speed = oneOf(l.speed, ['fast', 'normal', 'slow'], STINGER_DEFAULTS.speed);
    l.direction = oneOf(l.direction, ['bottom', 'top', 'left', 'right'], STINGER_DEFAULTS.direction);
    l.trigger = normalizeStingerTrigger(l.trigger);
    l.imageSource = oneOf(l.imageSource, ['auto', 'upload', 'default'], STINGER_DEFAULTS.imageSource);
    l.theme = normalizeStingerTheme(l.theme);
    l.font = normalizeStingerFont(l.font);
    l.uploads = JSON.stringify(parseStingerUploads(l.uploads));
    return loaded;
  },
});
