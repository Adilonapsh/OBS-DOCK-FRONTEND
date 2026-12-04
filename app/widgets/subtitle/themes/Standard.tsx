'use client';

import { useEffect } from 'react';
import { loadGoogleFont } from '../../_shared/utils/font';
import { SubtitleContent } from './SubtitleContent';
import type { SubtitleThemeProps } from './types';

export const themeMeta = { value: 'standard', label: 'Standard - Studio Emerald' } as const;

export default function StandardTheme({ finalText, interimText, mode, fontSize, textColor, interimColor, bgOpacity, accent, paddingScale }: SubtitleThemeProps) {
  useEffect(() => {
    loadGoogleFont('Fredoka', '600;700', 'subtitle-font');
  }, []);

  const o = Math.max(0, Math.min(100, bgOpacity)) / 100;
  const accentColor = accent || '#34d399';
  const pad = Math.max(0.4, Math.min(2.5, (paddingScale ?? 100) / 100));

  return (
    <div
      className={`sub-standard mode-${mode}`}
      style={{ fontSize, color: textColor, ['--o' as string]: String(o), ['--sub-accent' as string]: accentColor, ['--sub-pad-scale' as string]: String(pad) } as React.CSSProperties}
    >
      <style>{`
        .sub-standard .sub-wrap { padding: calc(14px * var(--sub-pad-scale, 1)) calc(28px * var(--sub-pad-scale, 1)); line-height: 1.35; border-radius: 20px; text-shadow: 0 2px 4px rgba(0,0,0,0.6); letter-spacing: 0.015em; font-weight: 600; }
        .sub-standard.mode-box .sub-wrap { display: inline-block; background: rgba(6, 36, 29, var(--o)); border: 2.5px solid var(--sub-accent); box-shadow: 0 6px 0 #059669, 0 14px 28px rgba(0,0,0,0.5); }
        .sub-standard.mode-word .sub-wrap { padding: calc(4px * var(--sub-pad-scale, 1)) calc(8px * var(--sub-pad-scale, 1)); }
        .sub-standard.mode-box .interim-text { color: ${interimColor}; }
        .sub-standard .sub-word-wrap { display: flex; flex-wrap: wrap; gap: 10px 12px; align-items: baseline; }
        .sub-standard .word-chip { padding: calc(6px * var(--sub-pad-scale, 1)) calc(16px * var(--sub-pad-scale, 1)); background: rgba(6, 36, 29, var(--o)); border: 2px solid var(--sub-accent); border-radius: 14px; box-shadow: 0 4px 0 #059669, 0 8px 16px rgba(0,0,0,0.45); text-shadow: 0 1px 3px rgba(0,0,0,0.6); }
        .sub-standard .word-chip:nth-child(odd) { transform: rotate(-1.2deg); }
        .sub-standard .word-chip:nth-child(even) { transform: rotate(1.2deg); border-color: #2dd4bf; box-shadow: 0 4px 0 #0d9488, 0 8px 16px rgba(0,0,0,0.45); }
        .sub-standard .word-chip.interim-text { color: ${interimColor}; }
      `}</style>
      <div className="sub-wrap" style={{ fontFamily: "'Fredoka', sans-serif" }}>
        <SubtitleContent finalText={finalText} interimText={interimText} mode={mode} />
      </div>
    </div>
  );
}
