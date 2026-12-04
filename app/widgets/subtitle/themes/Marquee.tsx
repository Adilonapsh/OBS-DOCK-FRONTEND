'use client';

import { useEffect, useRef } from 'react';
import StandardTheme from './Standard';
import type { SubtitleThemeProps } from './types';

export const themeMeta = { value: 'marquee', label: 'Ticker Train (Marquee)' } as const;

const SPEED_PX_PER_SEC = 135;

// Ticker Train: bubble kalimat berjalan dari kanan ke kiri seperti kereta.
// Gaya bubble mengikuti tema yang dipilih di select "Gaya Bubble".
// Posisi X disimpan di ref supaya teks interim yang terus update tidak
// me-reset animasi (anti-glitch), sama seperti versi HTML referensi.
export default function MarqueeTheme(props: SubtitleThemeProps) {
  const {
    finalText,
    interimText,
    fontSize,
    textColor,
    interimColor,
    bgOpacity,
    accent,
    align,
    paddingScale,
    onRequestClear,
    Bubble,
    ...bubbleExtras
  } = props;
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const xRef = useRef<number | null>(null);
  const exitedRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const onClearRef = useRef(onRequestClear);
  useEffect(() => {
    onClearRef.current = onRequestClear;
  }, [onRequestClear]);

  const BubbleComp = Bubble || StandardTheme;
  const hasText = Boolean(finalText.trim() || interimText.trim());

  // Saat teks baru muncul (atau setelah teks lama keluar layar), mulai dari kanan.
  useEffect(() => {
    const track = trackRef.current;
    const viewport = viewportRef.current;
    if (!track || !viewport) return;

    if (!hasText) {
      if (exitTimerRef.current) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      exitedRef.current = false;
      xRef.current = null;
      return;
    }

    if (exitTimerRef.current) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }

    if (exitedRef.current || xRef.current === null) {
      exitedRef.current = false;
      xRef.current = viewport.clientWidth;
      track.style.transform = `translate3d(${xRef.current}px, 0, 0)`;
    }
  }, [hasText, finalText, interimText]);

  // Engine animasi rAF yang stabil (px/detik, tidak lompat saat kata bertambah).
  useEffect(() => {
    let raf = 0;
    let last = 0;

    const step = (ts: number) => {
      if (!last) last = ts;
      const dt = Math.min((ts - last) / 1000, 0.1);
      last = ts;

      const track = trackRef.current;
      if (track && xRef.current !== null) {
        xRef.current -= SPEED_PX_PER_SEC * dt;
        track.style.transform = `translate3d(${xRef.current}px, 0, 0)`;

        if (!exitedRef.current && xRef.current + track.offsetWidth < -24) {
          exitedRef.current = true;
          exitTimerRef.current = window.setTimeout(() => {
            exitTimerRef.current = null;
            exitedRef.current = false;
            xRef.current = null;
            onClearRef.current?.();
          }, 450);
        }
      }

      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  return (
    <div className="sub-marquee" style={{ fontSize, color: textColor }}>
      <style>{`
        .sub-marquee { width: 94vw; max-width: 94vw; }
        .sub-marquee-viewport {
          position: relative; width: 100%; overflow: hidden; padding: 10px 0 42px;
          -webkit-mask-image: linear-gradient(to right, transparent 0%, black 4%, black 96%, transparent 100%);
          mask-image: linear-gradient(to right, transparent 0%, black 4%, black 96%, transparent 100%);
        }
        .sub-marquee-track {
          display: inline-block; white-space: nowrap; will-change: transform;
        }
        .sub-marquee-track .sub-wrap { white-space: nowrap; }
      `}</style>
      <div ref={viewportRef} className="sub-marquee-viewport">
        <div ref={trackRef} className="sub-marquee-track">
          {hasText && (
            <BubbleComp
              {...bubbleExtras}
              finalText={finalText}
              interimText={interimText}
              mode="box"
              fontSize={fontSize}
              textColor={textColor}
              interimColor={interimColor}
              bgOpacity={bgOpacity}
              accent={accent}
              align={align}
              paddingScale={paddingScale}
            />
          )}
        </div>
      </div>
    </div>
  );
}
