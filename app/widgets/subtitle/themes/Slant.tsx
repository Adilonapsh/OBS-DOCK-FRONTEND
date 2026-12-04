'use client';

import { useEffect } from 'react';
import { loadGoogleFont } from '../../_shared/utils/font';
import { SubtitleContent } from './SubtitleContent';
import type { SubtitleThemeProps } from './types';

export const themeMeta = { value: 'slant', label: 'Promo Slant - Pita Miring' } as const;

export default function SlantTheme({ finalText, interimText, mode, fontSize, textColor, interimColor, bgOpacity, accent, paddingScale }: SubtitleThemeProps) {
  useEffect(() => {
    loadGoogleFont('Montserrat', '800;900', 'subtitle-font');
  }, []);

  const accentColor = accent || '#ff3b30';
  const o = Math.max(0, Math.min(100, bgOpacity)) / 100;
  const pad = Math.max(0.4, Math.min(2.5, (paddingScale ?? 100) / 100));

  return (
    <div
      className={`sub-slant mode-${mode}`}
      style={{ fontSize, color: textColor, ['--o' as string]: String(o), ['--sub-accent' as string]: accentColor, ['--sub-pad-scale' as string]: String(pad) } as React.CSSProperties}
    >
      <style>{`
        .sub-slant .sub-wrap { display: inline-block; padding: calc(16px * var(--sub-pad-scale, 1)) calc(34px * var(--sub-pad-scale, 1)); line-height: 1.3; background: rgba(255,59,48,var(--o)); transform: rotate(-3deg); box-shadow: 0 14px 28px rgba(0,0,0,0.45); }
        .sub-slant .sub-box-text, .sub-slant .word-chip { font-family: 'Montserrat', sans-serif; font-style: italic; font-weight: 900; text-transform: uppercase; letter-spacing: 0.02em; }
        .sub-slant .sub-box-text .interim-text { color: ${interimColor}; }
        .sub-slant .sub-word-wrap { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: baseline; }
        .sub-slant .word-chip { padding: calc(5px * var(--sub-pad-scale, 1)) calc(17px * var(--sub-pad-scale, 1)); background: rgba(255,59,48,var(--o)); transform: rotate(-3deg); box-shadow: 0 8px 18px rgba(0,0,0,0.4); }
        .sub-slant .word-chip.interim-text { background: rgba(255,255,255,var(--o)); color: ${interimColor}; }
        .sub-slant.mode-word .sub-wrap { background: transparent; box-shadow: none; transform: none; padding: calc(6px * var(--sub-pad-scale, 1)) calc(10px * var(--sub-pad-scale, 1)); }
      `}</style>
      <div className="sub-wrap">
        <SubtitleContent finalText={finalText} interimText={interimText} mode={mode} />
      </div>
    </div>
  );
}
