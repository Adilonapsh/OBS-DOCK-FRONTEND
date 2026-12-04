'use client';

import type { SubtitleMode } from './types';

// Render isi subtitle untuk mode Per Kata / Per Kotak.
// Semua chip memakai `animate-pop`; CSS animation hanya jalan saat elemen baru
// di-mount, jadi kata lama tidak ikut beranimasi ulang.
export function SubtitleContent({
  finalText,
  interimText,
  mode,
}: {
  finalText: string;
  interimText: string;
  mode: SubtitleMode;
}) {
  const finalWords = finalText.trim() ? finalText.trim().split(/\s+/) : [];
  const interimWords = interimText.trim() ? interimText.trim().split(/\s+/) : [];

  if (mode === 'box') {
    return (
      <span className="sub-box-text">
        <span>{finalText}</span>
        {finalText && interimText ? ' ' : null}
        <span className="interim-text">{interimText}</span>
      </span>
    );
  }

  return (
    <span className="sub-word-wrap">
      {finalWords.map((word, i) => (
        <span key={`w-${i}`} className="word-chip animate-pop">
          {word}
        </span>
      ))}
      {interimWords.map((word, i) => {
        const gi = finalWords.length + i;
        return (
          <span key={`w-${gi}`} className="word-chip interim-text animate-pop">
            {word}
          </span>
        );
      })}
    </span>
  );
}
