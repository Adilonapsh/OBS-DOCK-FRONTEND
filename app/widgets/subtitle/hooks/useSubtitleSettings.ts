'use client';

import { SUBTITLE_DEFAULTS } from '../config';
import { createUseWidgetSettings } from '../../_shared/hooks/useWidgetSettings';

const STORAGE_KEY = 'subtitle-settings';

export const useSubtitleSettings = createUseWidgetSettings(STORAGE_KEY, SUBTITLE_DEFAULTS);
