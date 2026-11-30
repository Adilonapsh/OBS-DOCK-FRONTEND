'use client';

import { useEffect } from 'react';
import { loadGoogleFont } from '../../_shared/utils/font';
import { SubtitleContent } from './SubtitleContent';
import type { SubtitleThemeProps } from './types';

export const themeMeta = { value: 'journal', label: 'Journal Sketch - Tulisan Tangan' } as const;

export default function JournalTheme({ finalText, interimText, mode, fontSize, textColor, interimColor, bgOpacity }: SubtitleThemeProps) {
  useEffect(() => {
    loadGoogleFont('Patrick Hand', '400', 'subtitle-font');
  }, []);

  const o = Math.max(0, Math.min(100, bgOpacity)) / 100;

  return (
    <div className={`sub-journal mode-${mode}`} style={{ fontSize, color: textColor, ['--o' as string]: String(o) } as React.CSSProperties}>
      <style>{`
        .sub-journal .sub-wrap { display: inline-block; padding: 16px 32px; line-height: 1.4; background: rgba(250,246,238,var(--o)); border-radius: 255px 18px 225px 18px / 18px 225px 18px 255px; border: 2.5px solid #2c2925; box-shadow: 4px 5px 0 rgba(44,41,37,0.25); letter-spacing: 0.03em; }
        .sub-journal .sub-box-text, .sub-journal .word-chip { font-family: 'Patrick Hand', cursive; font-weight: 400; }
        .sub-journal .sub-box-text .interim-text { color: ${interimColor}; background: linear-gradient(104deg, rgba(252,200,68,0) 0.9%, rgba(252,200,68,0.95) 2.4%, rgba(252,200,68,0.75) 5.8%, rgba(252,200,68,0.9) 93%, rgba(252,200,68,0.6) 98%, rgba(252,200,68,0) 100%); padding: 0 8px; border-radius: 6px; }
        .sub-journal .sub-word-wrap { display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: baseline; }
        .sub-journal .word-chip { padding: 3px 13px; background: rgba(250,246,238,var(--o)); border-radius: 255px 15px 225px 15px / 15px 225px 15px 255px; border: 2px solid #2c2925; box-shadow: 2px 3px 0 rgba(44,41,37,0.2); letter-spacing: 0.03em; }
        .sub-journal .word-chip:nth-child(3n) { background: #fcc844; border-color: transparent; border-radius: 14px 4px 16px 6px / 6px 14px 4px 16px; transform: rotate(-1.5deg); }
        .sub-journal .word-chip.interim-text { color: ${interimColor}; background: #fcc844; border: 2px solid #2c2925; transform: rotate(1.5deg); }
        .sub-journal.mode-word .sub-wrap { background: transparent; border: none; box-shadow: none; padding: 6px 10px; }
      `}</style>
      <div className="sub-wrap">
        <SubtitleContent finalText={finalText} interimText={interimText} mode={mode} />
      </div>
    </div>
  );
}
