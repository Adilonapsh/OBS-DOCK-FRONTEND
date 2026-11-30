'use client';

import { useEffect } from 'react';
import { loadGoogleFont } from '../../_shared/utils/font';
import { SubtitleContent } from './SubtitleContent';
import type { SubtitleThemeProps } from './types';

export const themeMeta = { value: 'puffy', label: 'Puffy Vlog - Hand Lettering' } as const;

export default function PuffyTheme({ finalText, interimText, mode, fontSize, textColor, interimColor }: SubtitleThemeProps) {
  useEffect(() => {
    loadGoogleFont('Modak', '400', 'subtitle-font');
  }, []);

  return (
    <div className={`sub-puffy mode-${mode}`} style={{ fontSize, color: textColor } as React.CSSProperties}>
      <style>{`
        .sub-puffy .sub-wrap { display: inline-block; padding: 6px 16px; line-height: 1.15; }
        .sub-puffy .sub-box-text, .sub-puffy .word-chip { font-family: 'Modak', cursive; font-weight: 400; text-transform: uppercase; letter-spacing: 0.04em; -webkit-text-stroke: 3px #1e1b18; paint-order: stroke fill; text-shadow: 0 6px 0 rgba(30,27,24,0.35), 0 10px 22px rgba(0,0,0,0.45); }
        .sub-puffy .sub-box-text .interim-text { color: ${interimColor}; }
        .sub-puffy .sub-word-wrap { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
        .sub-puffy .word-chip { padding: 2px 6px; line-height: 1.1; }
        .sub-puffy .word-chip:nth-child(odd) { transform: rotate(-2deg); }
        .sub-puffy .word-chip:nth-child(even) { transform: rotate(2deg); }
        .sub-puffy .word-chip.interim-text { color: ${interimColor}; transform: scale(1.08) rotate(-1deg); }
      `}</style>
      <div className="sub-wrap">
        <SubtitleContent finalText={finalText} interimText={interimText} mode={mode} />
      </div>
    </div>
  );
}
