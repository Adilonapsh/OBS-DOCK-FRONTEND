'use client';

import { useEffect } from 'react';
import { loadGoogleFont } from '../../_shared/utils/font';
import { SubtitleContent } from './SubtitleContent';
import type { SubtitleThemeProps } from './types';

export const themeMeta = { value: 'headline', label: 'Bold Headline - Berita' } as const;

export default function HeadlineTheme({ finalText, interimText, mode, fontSize, textColor, interimColor, bgOpacity, accent, paddingScale }: SubtitleThemeProps) {
  useEffect(() => {
    loadGoogleFont('Montserrat', '800;900', 'subtitle-font');
  }, []);

  const accentColor = accent || '#ff3b30';
  const o = Math.max(0, Math.min(100, bgOpacity)) / 100;
  const pad = Math.max(0.4, Math.min(2.5, (paddingScale ?? 100) / 100));

  return (
    <div
      className={`sub-headline mode-${mode}`}
      style={{ fontSize, color: textColor, ['--o' as string]: String(o), ['--sub-accent' as string]: accentColor, ['--sub-pad-scale' as string]: String(pad) } as React.CSSProperties}
    >
      <style>{`
        .sub-headline .sub-wrap { display: inline-block; padding: calc(16px * var(--sub-pad-scale, 1)) calc(30px * var(--sub-pad-scale, 1)); line-height: 1.3; background: rgba(255,255,255,var(--o)); border-top: 6px solid var(--sub-accent); box-shadow: 0 14px 30px rgba(0,0,0,0.45); }
        .sub-headline .sub-box-text, .sub-headline .word-chip { font-family: 'Montserrat', sans-serif; font-style: italic; font-weight: 900; text-transform: uppercase; letter-spacing: 0.02em; }
        .sub-headline .sub-box-text .interim-text { color: ${interimColor}; }
        .sub-headline .sub-word-wrap { display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: baseline; }
        .sub-headline .word-chip { padding: calc(5px * var(--sub-pad-scale, 1)) calc(15px * var(--sub-pad-scale, 1)); background: rgba(255,255,255,var(--o)); box-shadow: 0 8px 18px rgba(0,0,0,0.4); }
        .sub-headline .word-chip.interim-text { background: var(--sub-accent); color: ${interimColor}; }
        .sub-headline.mode-word .sub-wrap { background: transparent; border-top: none; box-shadow: none; padding: calc(6px * var(--sub-pad-scale, 1)) calc(10px * var(--sub-pad-scale, 1)); }
      `}</style>
      <div className="sub-wrap">
        <SubtitleContent finalText={finalText} interimText={interimText} mode={mode} />
      </div>
    </div>
  );
}
