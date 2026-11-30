'use client';

import { useEffect } from 'react';
import { loadGoogleFont } from '../../_shared/utils/font';
import { SubtitleContent } from './SubtitleContent';
import type { SubtitleThemeProps } from './types';

export const themeMeta = { value: 'brutalist', label: 'Brutalist - Blok Kontras' } as const;

export default function BrutalistTheme({ finalText, interimText, mode, fontSize, textColor, interimColor, bgOpacity, accent }: SubtitleThemeProps) {
  useEffect(() => {
    loadGoogleFont('Archivo', '700;900', 'subtitle-font');
  }, []);

  const accentColor = accent || '#ffe600';
  const o = Math.max(0, Math.min(100, bgOpacity)) / 100;

  return (
    <div
      className={`sub-brutalist mode-${mode}`}
      style={{ fontSize, color: textColor, ['--o' as string]: String(o), ['--sub-accent' as string]: accentColor } as React.CSSProperties}
    >
      <style>{`
        .sub-brutalist .sub-wrap { position: relative; padding: 16px 28px; line-height: 1.3; background: #ffffff; border: 4px solid #000; box-shadow: 8px 8px 0 #000; display: inline-block; }
        .sub-brutalist .sub-wrap::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 8px; background: var(--sub-accent); border-bottom: 3px solid #000; }
        .sub-brutalist .sub-wrap::after { content: ''; position: absolute; inset: 0; pointer-events: none; background-image: radial-gradient(#000 1.1px, transparent 1.1px); background-size: 10px 10px; opacity: 0.05; }
        .sub-brutalist .sub-box-text { position: relative; z-index: 1; display: inline-block; padding-top: 6px; font-family: 'Archivo', sans-serif; font-weight: 900; font-style: italic; text-transform: uppercase; letter-spacing: 0.01em; }
        .sub-brutalist .sub-box-text .interim-text { color: ${interimColor}; background: #000; padding: 0 6px; }
        .sub-brutalist .sub-word-wrap { display: flex; flex-wrap: wrap; gap: 10px 10px; align-items: baseline; padding-top: 6px; position: relative; z-index: 1; }
        .sub-brutalist .word-chip { font-family: 'Archivo', sans-serif; font-weight: 900; font-style: italic; text-transform: uppercase; padding: 5px 13px; background: #fff; border: 3px solid #000; box-shadow: 4px 4px 0 #000; }
        .sub-brutalist .word-chip:nth-child(odd) { transform: rotate(-1.4deg); }
        .sub-brutalist .word-chip:nth-child(even) { transform: rotate(1deg); }
        .sub-brutalist .word-chip.interim-text { color: #000; background: var(--sub-accent); border-color: #000; }
        .sub-brutalist.mode-word .sub-wrap { background: transparent; border: none; box-shadow: none; padding: 6px 12px; }
        .sub-brutalist.mode-word .sub-wrap::before, .sub-brutalist.mode-word .sub-wrap::after { display: none; }
      `}</style>
      <div className="sub-wrap">
        <SubtitleContent finalText={finalText} interimText={interimText} mode={mode} />
      </div>
    </div>
  );
}
