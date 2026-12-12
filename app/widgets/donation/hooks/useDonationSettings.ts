'use client';

import { DONATION_DEFAULTS } from '../config';
import { createUseWidgetSettings } from '../../_shared/hooks/useWidgetSettings';

const STORAGE_KEY = 'donation-settings';

export const useDonationSettings = createUseWidgetSettings(STORAGE_KEY, DONATION_DEFAULTS);
