'use client';

import { useEffect, useRef, useState } from 'react';

// Animasi angka naik (count-up) untuk widget Goals.
// Nilai `value` tetap nilai asli; yang dianimasikan hanya yang ditampilkan.
export function useCountUp(value: number, enabled = true, durationMs = 900): number {
  const target = Math.max(0, Math.floor(Number(value) || 0));
  const [display, setDisplay] = useState(target);
  const displayRef = useRef(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      displayRef.current = target;
      setDisplay(target);
      return;
    }

    const from = displayRef.current;
    if (from === target) return;

    const diff = target - from;
    const duration = Math.max(250, Math.min(1500, durationMs));
    let startedAt = 0;

    const step = (now: number) => {
      if (!startedAt) startedAt = now;
      const progress = Math.min(1, (now - startedAt) / duration);
      // easeOutCubic: cepat di awal, halus di akhir.
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + diff * eased);
      displayRef.current = next;
      setDisplay(next);
      if (progress < 1) rafRef.current = requestAnimationFrame(step);
      else rafRef.current = null;
    };

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [target, enabled, durationMs]);

  return display;
}
