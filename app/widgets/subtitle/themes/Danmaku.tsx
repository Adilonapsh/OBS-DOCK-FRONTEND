'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import StandardTheme from './Standard';
import type { SubtitleThemeProps } from './types';

export const themeMeta = { value: 'danmaku', label: 'Fullscreen Random Ticker' } as const;

type Pill = {
  id: number;
  text: string;
  isFinal: boolean;
  top: number;
  speed: number;
  startX: number;
};

// Fullscreen Random Ticker: setiap kalimat final muncul sebagai bubble terbang
// dari kanan ke kiri di posisi Y acak (danmaku). Gaya bubble mengikuti tema
// yang dipilih di select "Gaya Bubble". Teks interim meng-update pill yang
// sedang aktif, lalu "dikunci" saat hasil final datang.
export default function DanmakuTheme(props: SubtitleThemeProps) {
  const {
    finalText,
    interimText,
    finalChunk,
    finalChunkId,
    fontSize,
    textColor,
    interimColor,
    bgOpacity,
    accent,
    align,
    paddingScale,
    Bubble,
    ...bubbleExtras
  } = props;
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const BubbleComp = Bubble || StandardTheme;
  const [pills, setPills] = useState<Pill[]>([]);
  const pillsRef = useRef<Pill[]>([]);
  const activeIdRef = useRef<number | null>(null);
  const nextIdRef = useRef(1);
  const elRefs = useRef(new Map<number, HTMLDivElement>());
  const xRef = useRef(new Map<number, number>());
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef(0);
  const lastTopRef = useRef(-1);

  const syncPills = useCallback(() => {
    setPills(pillsRef.current.map((p) => ({ ...p })));
  }, []);

  const pickTop = useCallback(() => {
    const vw = window.innerWidth || 1080;
    const vh = window.innerHeight || 1080;
    const minTop = 90;
    const maxTop = Math.max(minTop + 120, vh - 160);
    const minGap = 95;
    const current = pillsRef.current;

    for (let attempt = 0; attempt < 15; attempt += 1) {
      const candidate = Math.floor(minTop + Math.random() * (maxTop - minTop));
      const tooCloseToLast = lastTopRef.current !== -1 && Math.abs(candidate - lastTopRef.current) < minGap;
      const overlaps = current.some((p) => {
        const x = xRef.current.get(p.id) ?? p.startX;
        return x > vw * 0.35 && Math.abs(p.top - candidate) < minGap;
      });
      if (!tooCloseToLast && !overlaps) {
        lastTopRef.current = candidate;
        return candidate;
      }
    }

    const fallback = Math.floor(minTop + Math.random() * (maxTop - minTop));
    lastTopRef.current = fallback;
    return fallback;
  }, []);

  const startLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    lastTsRef.current = 0;

    const step = (ts: number) => {
      if (!lastTsRef.current) lastTsRef.current = ts;
      const dt = Math.min((ts - lastTsRef.current) / 1000, 0.1);
      lastTsRef.current = ts;

      if (pillsRef.current.length === 0) {
        rafRef.current = null;
        lastTsRef.current = 0;
        return;
      }

      const dead = new Set<number>();
      for (const pill of pillsRef.current) {
        const el = elRefs.current.get(pill.id);
        if (!el) continue;
        const x = (xRef.current.get(pill.id) ?? pill.startX) - pill.speed * dt;
        xRef.current.set(pill.id, x);
        el.style.transform = `translate3d(${x}px, 0, 0)`;
        if (x + (el.offsetWidth || 300) < -60) dead.add(pill.id);
      }

      if (dead.size > 0) {
        pillsRef.current = pillsRef.current.filter((p) => !dead.has(p.id));
        dead.forEach((id) => {
          xRef.current.delete(id);
          elRefs.current.delete(id);
        });
        if (activeIdRef.current !== null && dead.has(activeIdRef.current)) activeIdRef.current = null;
        syncPills();
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [syncPills]);

  const spawn = useCallback(
    (text: string, isFinal: boolean) => {
      const clean = text.trim();
      if (!clean) return;

      const activeId = activeIdRef.current;
      const existingIdx = activeId !== null ? pillsRef.current.findIndex((p) => p.id === activeId) : -1;

      if (existingIdx >= 0) {
        pillsRef.current[existingIdx] = { ...pillsRef.current[existingIdx], text: clean, isFinal };
        if (isFinal) activeIdRef.current = null;
      } else {
        activeIdRef.current = null;
        const id = nextIdRef.current;
        nextIdRef.current += 1;
        const startX = (window.innerWidth || 1080) + 24;
        const pill: Pill = {
          id,
          text: clean,
          isFinal,
          top: pickTop(),
          speed: 165 + Math.random() * 55,
          startX,
        };
        pillsRef.current = [...pillsRef.current, pill];
        xRef.current.set(id, startX);
        activeIdRef.current = isFinal ? null : id;
      }

      syncPills();
      startLoop();
    },
    [pickTop, startLoop, syncPills],
  );

  // Spawn pill baru tiap potongan kalimat final.
  const hasChunks = Boolean(finalChunkId);
  useEffect(() => {
    if (!mounted || !hasChunks || !finalChunk) return;
    spawn(finalChunk, true);
  }, [mounted, hasChunks, finalChunk, finalChunkId, spawn]);

  // Tanpa finalChunk (misal preview lama), tetap tampilkan perubahan finalText.
  const lastFinalRef = useRef('');
  useEffect(() => {
    if (!mounted || hasChunks) return;
    if (!finalText.trim() || finalText === lastFinalRef.current) return;
    lastFinalRef.current = finalText;
    spawn(finalText, true);
  }, [mounted, hasChunks, finalText, spawn]);

  // Update pill aktif dengan teks interim.
  useEffect(() => {
    if (!mounted || !interimText.trim()) return;
    spawn(interimText, false);
  }, [mounted, interimText, spawn]);

  // Bersihkan semua pill saat tema diganti / unmount.
  useEffect(() => {
    const xMap = xRef.current;
    const elMap = elRefs.current;
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      pillsRef.current = [];
      xMap.clear();
      elMap.clear();
      activeIdRef.current = null;
      lastTsRef.current = 0;
    };
  }, []);

  if (!mounted) return null;

  return createPortal(
    <>
      <style>{`
        .subtitle-danmaku-stage {
          position: fixed; inset: 0; width: 100vw; height: 100vh;
          overflow: hidden; pointer-events: none; z-index: 60;
        }
        .sub-danmaku-pill {
          position: absolute; left: 0; top: 0; white-space: nowrap;
          will-change: transform;
        }
        .sub-danmaku-pill .sub-wrap { white-space: nowrap; }
      `}</style>
      <div className="subtitle-danmaku-stage" aria-hidden="true">
        {pills.map((pill) => (
          <div
            key={pill.id}
            ref={(el) => {
              if (el) {
                elRefs.current.set(pill.id, el);
                // Transform awal dipasang di commit (bukan saat render) supaya
                // React tidak membaca ref.current selama render.
                el.style.transform = `translate3d(${xRef.current.get(pill.id) ?? pill.startX}px, 0, 0)`;
              } else {
                elRefs.current.delete(pill.id);
              }
            }}
            className="sub-danmaku-pill"
            style={{ top: `${pill.top}px` }}
          >
            <BubbleComp
              {...bubbleExtras}
              finalText={pill.isFinal ? pill.text : ''}
              interimText={pill.isFinal ? '' : pill.text}
              mode="box"
              fontSize={fontSize}
              textColor={textColor}
              interimColor={interimColor}
              bgOpacity={bgOpacity}
              accent={accent}
              align={align}
              paddingScale={paddingScale}
            />
          </div>
        ))}
      </div>
    </>,
    document.body,
  );
}
