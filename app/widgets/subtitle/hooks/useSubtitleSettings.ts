'use client';

import { SUBTITLE_DEFAULTS } from '../config';
import { createUseWidgetSettings } from '../../_shared/hooks/useWidgetSettings';

const STORAGE_KEY = 'subtitle-settings';

// Kompatibilitas URL/simpanan lama: theme=marquee & theme=danmaku sekarang
// menjadi Tipe Tampilan, sedangkan Gaya Bubble kembali ke Standard.
function migrateLegacy<T extends Record<string, unknown>>(state: T): T {
  const theme = typeof state.theme === 'string' ? state.theme : '';
  if (theme === 'marquee' || theme === 'danmaku') {
    return {
      ...state,
      theme: 'standard',
      type: theme === 'marquee' ? 'ticker' : 'fullscreen',
    } as T;
  }
  return state;
}

export const useSubtitleSettings = createUseWidgetSettings(STORAGE_KEY, SUBTITLE_DEFAULTS, {
  extraParams: (get, s) => {
    const theme = typeof s.theme === 'string' ? s.theme : '';
    if (theme !== 'marquee' && theme !== 'danmaku') return;
    const explicitType = get('type');
    s.theme = 'standard';
    if (!explicitType) s.type = theme === 'marquee' ? 'ticker' : 'fullscreen';
  },
  validateLoaded: <T,>(loaded: T) => migrateLegacy(loaded as Record<string, unknown>) as T,
});
