'use client';

import { useEffect } from 'react';
import { loadGoogleFont } from '../../_shared/utils/font';
import { isLightBg } from '../../_shared/utils/color';
import { SubtitleContent } from './SubtitleContent';
import type { SubtitleThemeProps } from './types';

export const themeMeta = { value: 'neon', label: 'Neon - Glow Glass' } as const;

export default function NeonTheme({ finalText, interimText, mode, fontSize, textColor, interimColor, bgOpacity, accent, paddingScale }: SubtitleThemeProps) {
  useEffect(() => {
    loadGoogleFont('Plus Jakarta Sans', '600;700;800', 'subtitle-font');
  }, []);

  const accentColor = accent || '#22d3ee';
  const o = Math.max(0, Math.min(100, bgOpacity)) / 100;
  const darkText = isLightBg(accentColor);
  const pad = Math.max(0.4, Math.min(2.5, (paddingScale ?? 100) / 100));

  return (
    <div
      className={`sub-neon mode-${mode}`}
      style={{ fontSize, color: textColor, ['--o' as string]: String(o), ['--sub-accent' as string]: accentColor, ['--sub-pad-scale' as string]: String(pad) } as React.CSSProperties}
    >
      <style>{`
        .sub-neon .sub-wrap { display: inline-block; padding: calc(16px * var(--sub-pad-scale, 1)) calc(28px * var(--sub-pad-scale, 1)); line-height: 1.35; background: rgba(8,15,25,var(--o)); border: 1.5px solid var(--sub-accent); border-radius: 16px; box-shadow: 0 0 24px color-mix(in srgb, var(--sub-accent) 35%, transparent), 0 14px 30px rgba(0,0,0,0.45); backdrop-filter: blur(8px); font-weight: 700; }
        .sub-neon .sub-box-text .interim-text { color: ${interimColor}; text-shadow: 0 0 12px ${accentColor}; }
        .sub-neon .sub-word-wrap { display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: baseline; }
        .sub-neon .word-chip { font-weight: 800; padding: calc(4px * var(--sub-pad-scale, 1)) calc(14px * var(--sub-pad-scale, 1)); background: rgba(8,15,25,var(--o)); border: 1.5px solid color-mix(in srgb, var(--sub-accent) 65%, transparent); border-radius: 12px; box-shadow: 0 0 14px color-mix(in srgb, var(--sub-accent) 22%, transparent); }
        .sub-neon .word-chip.interim-text { color: ${interimColor}; border-color: var(--sub-accent); box-shadow: 0 0 18px color-mix(in srgb, var(--sub-accent) 45%, transparent); }
        .sub-neon.mode-word .sub-wrap { background: transparent; border: none; box-shadow: none; backdrop-filter: none; padding: calc(6px * var(--sub-pad-scale, 1)) calc(10px * var(--sub-pad-scale, 1)); }
        .sub-neon .sub-wrap { font-family: 'Plus Jakarta Sans', sans-serif; }
        ${darkText ? `.sub-neon .sub-wrap { color: #0b1520; }` : ''}
      `}</style>
      <div className="sub-wrap">
        <SubtitleContent finalText={finalText} interimText={interimText} mode={mode} />
      </div>
    </div>
  );
}
