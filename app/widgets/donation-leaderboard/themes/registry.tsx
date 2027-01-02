import type { ComponentType } from 'react';
import type { DonationLeaderboardThemeProps } from './types';
import StandardTheme from './Standard';
import MinimalTheme from './Minimal';
import BrutalistTheme from './Brutalist';

export const donationLeaderboardThemeComponents: Record<string, ComponentType<DonationLeaderboardThemeProps>> = {
  standard: StandardTheme,
  minimal: MinimalTheme,
  brutalist: BrutalistTheme,
};

export const DONATION_LEADERBOARD_THEME_OPTIONS = [
  { value: 'brutalist', label: 'Brutalist' },
  { value: 'minimal', label: 'Minimal - Bar' },
  { value: 'standard', label: 'Standard - List Card' },
] as const;

export const DONATION_LEADERBOARD_THEME_DEFAULT = 'standard';
