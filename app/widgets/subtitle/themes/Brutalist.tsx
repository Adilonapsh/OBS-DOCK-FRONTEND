'use client';

import { useEffect } from 'react';
import { loadGoogleFont } from '../../_shared/utils/font';
import { SubtitleContent } from './SubtitleContent';
import type { SubtitleThemeProps } from './types';

export const themeMeta = { value: 'brutalist', label: 'Brutalist - Blok Kontras' } as const;

// Brutalist - disamakan dengan bubble Neo-Brutalist di widget Chat:
// kotak putih, border hitam 4px, shadow keras, font Outfit italic uppercase,
// halftone dots, dan ekor bubble di bawah.
export default function BrutalistTheme({
  finalText,
  interimText,
  mode,
  fontSize,
  textColor,
  interimColor,
  accent,
  align,
  paddingScale,
  brutalistBg,
  brutalistTextColor,
  brutalistBorderColor,
  brutalistShadow,
  brutalistHalftone,
  brutalistTail,
  brutalistItalic,
  brutalistUppercase,
}: SubtitleThemeProps) {
  useEffect(() => {
    loadGoogleFont('Outfit', '700;800;900', 'subtitle-font');
  }, []);

  const accentColor = accent || '#ffe600';
  const bubbleBg = brutalistBg || '#FFFFFF';
  const bubbleText = brutalistTextColor || textColor || '#000000';
  const borderColor = brutalistBorderColor || '#000000';
  const shadowOffset = brutalistShadow ?? 6;
  const hasHalftone = brutalistHalftone ?? true;
  const hasTail = brutalistTail ?? true;
  const isItalic = brutalistItalic ?? true;
  const isUppercase = brutalistUppercase ?? true;
  const pad = Math.max(0.4, Math.min(2.5, (paddingScale ?? 100) / 100));
  const tailSide = align === 'right' ? 'right' : 'left';

  return (
    <div
      className={`sub-brutalist mode-${mode} tail-${tailSide}`}
      style={{
        fontSize,
        color: bubbleText,
        fontStyle: isItalic ? 'italic' : 'normal',
        textTransform: isUppercase ? 'uppercase' : 'none',
        ['--sub-bg' as string]: bubbleBg,
        ['--sub-border' as string]: borderColor,
        ['--sub-shadow' as string]: `${shadowOffset}px`,
        ['--sub-accent' as string]: accentColor,
        ['--sub-pad-scale' as string]: String(pad),
      } as React.CSSProperties}
    >
      <style>{`
        .sub-brutalist .sub-wrap {
          position: relative; display: inline-block;
          padding: calc(16px * var(--sub-pad-scale, 1)) calc(26px * var(--sub-pad-scale, 1));
          line-height: 1.4; background: var(--sub-bg);
          border: 4px solid var(--sub-border);
          box-shadow: var(--sub-shadow) var(--sub-shadow) 0 0 var(--sub-border);
          font-family: 'Outfit', sans-serif; font-weight: 700; letter-spacing: -0.01em;
        }
        .sub-brutalist.mode-word .sub-wrap {
          padding: calc(4px * var(--sub-pad-scale, 1)) calc(8px * var(--sub-pad-scale, 1));
          background: transparent; border: none; box-shadow: none;
        }
        .sub-brutalist .sub-content { position: relative; z-index: 2; display: inline-block; }
        .sub-brutalist .sub-halftone {
          position: absolute; inset: 0; z-index: 1; pointer-events: none; opacity: 0.05;
          background-image: radial-gradient(#000 1px, transparent 1px);
          background-size: 6px 6px;
        }
        .sub-brutalist .sub-tail {
          position: absolute; width: 32px; height: 32px; bottom: -32px; z-index: 0;
          clip-path: polygon(0 0, 100% 0, 0 100%);
        }
        .sub-brutalist .sub-tail-border { background: var(--sub-border); }
        .sub-brutalist.tail-left .sub-tail-border { left: 40px; }
        .sub-brutalist.tail-left .sub-tail-fill { left: 42px; transform: translateY(-4px); }
        .sub-brutalist.tail-right .sub-tail-border { right: 40px; }
        .sub-brutalist.tail-right .sub-tail-fill { right: 42px; transform: translateY(-4px) scaleX(-1); }
        .sub-brutalist .sub-tail-fill { background: var(--sub-bg); }
        .sub-brutalist .sub-box-text .interim-text { color: ${interimColor}; }
        .sub-brutalist .sub-word-wrap { display: flex; flex-wrap: wrap; gap: 14px 18px; align-items: baseline; }
        .sub-brutalist .word-chip {
          padding: calc(6px * var(--sub-pad-scale, 1)) calc(14px * var(--sub-pad-scale, 1));
          background: var(--sub-bg); border: 4px solid var(--sub-border);
          box-shadow: calc(var(--sub-shadow) * 0.55) calc(var(--sub-shadow) * 0.55) 0 0 var(--sub-border);
          font-family: 'Outfit', sans-serif; font-weight: 700;
        }
        .sub-brutalist .word-chip.interim-text { color: #000; background: var(--sub-accent); border-color: var(--sub-border); }
      `}</style>
      <div className="sub-wrap">
        {hasHalftone && mode === 'box' && <span className="sub-halftone" aria-hidden="true" />}
        <span className="sub-content">
          <SubtitleContent finalText={finalText} interimText={interimText} mode={mode} />
        </span>
        {hasTail && mode === 'box' && (
          <>
            <span className="sub-tail sub-tail-border" aria-hidden="true" />
            <span className="sub-tail sub-tail-fill" aria-hidden="true" />
          </>
        )}
      </div>
    </div>
  );
}
