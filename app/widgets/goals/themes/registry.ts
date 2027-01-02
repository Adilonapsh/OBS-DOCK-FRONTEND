import type { ComponentType } from 'react';
import type { GoalThemeProps } from './types';
import Standard from './Standard';
import Minimal from './Minimal';
import Plain from './Plain';
import Brutalist from './Brutalist';
import Passion from './Passion';
import NeonBar from './NeonBar';
import GameHud from './GameHud';

export const goalThemeComponents: Record<string, ComponentType<GoalThemeProps>> = {
  standard: Standard,
  minimal: Minimal,
  plain: Plain,
  brutalist: Brutalist,
  neonbar: NeonBar,
  gamehud: GameHud,
};

export const GOAL_THEME_OPTIONS = [
  { value: 'brutalist', label: 'Brutalist' },
  { value: 'gamehud', label: 'GTA 6 - Icon & Bar' },
  { value: 'minimal', label: 'Minimal - Bar' },
  { value: 'neonbar', label: 'Neon Bar - Video Progress' },
  { value: 'plain', label: 'Plain - Teks Polos' },
  { value: 'standard', label: 'Standard - Card' },
] as const;
