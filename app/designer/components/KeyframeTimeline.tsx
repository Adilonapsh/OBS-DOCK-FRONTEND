'use client';
// Timeline ala After Effects (versi lite):
// - Header transport: play/pause, timecode, durasi, zoom canvas, skala waktu.
// - Kolom kiri = daftar layer (twirl, label warna, nama, show/hide, lock, z-order, hapus).
// - Kolom kanan = ruler + track per layer. Bar = span tampil [in → out]:
//   drag badan bar = geser span, drag tepi kiri/kanan = trim in/out.
// - Keyframe: stopwatch + tombol diamond di baris properti; diamond juga tampil
//   di bar layer saat tertutup. Drag = pindah waktu, klik = lompat, double-click = hapus.
// - Playhead biru melintasi semua track; scrub lewat ruler / playhead.
// - Skala waktu bisa di-zoom horizontal + scroll; playhead auto-follow saat play.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FaPlay, FaPause, FaCaretRight, FaCaretDown, FaStopwatch, FaDiamond,
  FaEye, FaEyeSlash, FaLock, FaUnlock, FaMinus, FaPlus,
  FaTrash, FaChevronUp, FaChevronDown, FaGripVertical,
  FaFont, FaImage, FaSquare, FaBullhorn, FaClock, FaLink,
} from 'react-icons/fa6';
import type { DesignerLayer, Keyframe, KeyProp } from '../lib/types';
import { KEY_PROP_LIST, evalStyleAt, getKeys, isArmed, propGroupsForLayer, EASE_OPTIONS } from '../lib/keyframes';
import { isAutoTextLayer } from './LayerRenderer';
import { ANIM_MAP, animDuration } from '../../widgets/_shared/constants/animations';

function animSeconds(animIn: string): number {
  const key = ANIM_MAP[animIn] || animIn;
  if (!key) return 0;
  const d = animDuration(key);
  const n = parseFloat(d);
  return isNaN(n) ? 0.45 : n;
}

export const TIMELINE_MAX_DELAY = 30;
export const TIMELINE_MIN_SECS = 4;
export const TIMELINE_MAX_SECS = 60;
export const TIMELINE_MAX_OUT = 300;

// Label warna layer ala AE (dipilih stabil dari hash id).
const AE_LABEL_RGB: Array<[number, number, number]> = [
  [224, 86, 86], // red
  [224, 134, 70], // orange
  [214, 180, 72], // yellow
  [104, 170, 96], // green
  [64, 166, 164], // aqua
  [76, 146, 214], // blue
  [212, 102, 122], // rose
  [150, 150, 156], // gray
];
function hashId(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
function rgba(c: [number, number, number], a: number): string {
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

const LEFT_W = 264;
const RULER_H = 28;
const ROW_H = 28;
const GROUP_H = 24;
const PROP_H = 24;
const TL_ZOOM_STEPS = [1, 1.5, 2, 3, 4, 6, 8, 12];
const TICK_STEPS = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60];
const TL_ICON_BTN =
  'p-1 rounded bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white transition-colors disabled:opacity-30 disabled:pointer-events-none';

const round1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function fmtClock(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(2).padStart(5, '0')}`;
}
function fmtTick(t: number): string {
  return `${Number(t.toFixed(2)).toString()}s`;
}

// Ikon tipe layer (gantikan badge tulisan) - selaras dengan toolbar editor.
const TYPE_ICONS: Record<string, React.ElementType> = {
  text: FaFont,
  image: FaImage,
  shape: FaSquare,
  ticker: FaBullhorn,
  clock: FaClock,
};

export type DiamondSel = { layerId: string; prop: KeyProp; keyId: string } | null;

function propMetaLabel(prop: KeyProp): string {
  return KEY_PROP_LIST.find((p) => p.id === prop)?.label ?? prop;
}

function propValueText(layer: DesignerLayer, prop: KeyProp, t: number): string {
  const meta = KEY_PROP_LIST.find((p) => p.id === prop);
  const s = evalStyleAt(layer, t);
  switch (prop) {
    case 'position': return `${Math.round(s.x)}, ${Math.round(s.y)}`;
    case 'size': return `${Math.round(s.w)}×${Math.round(s.h)}`;
    case 'opacity': return `${Math.round(s.opacity)}%`;
    case 'rotation': return `${Math.round(s.rotation)}°`;
    case 'fontSize': return `${Math.round(s.fontSize)}px`;
    case 'fontWeight': return `${Math.round(s.fontWeight)}`;
    case 'color': return s.color;
    case 'strokeWidth': return `${Math.round(s.strokeWidth * 10) / 10}px`;
    case 'stroke': return s.stroke;
    case 'borderWidth': return `${Math.round(s.borderWidth * 10) / 10}px`;
    case 'borderColor': return s.borderColor;
    case 'radius': return `${Math.round(s.radius * 10) / 10}px`;
    case 'speed': return `${Math.round(s.speed * 10) / 10}s`;
    case 'fontFamily': return s.fontFamily;
    case 'text': {
      const txt = s.text.length > 18 ? s.text.slice(0, 18) + '…' : s.text;
      return txt || '(kosong)';
    }
    case 'src': return s.src ? '✓' : '-';
    default: return meta?.unit ? `${meta.unit}` : '';
  }
}

export default function KeyframeTimeline({
  docId,
  layers,
  selectedId,
  multiIds,
  playing,
  scrub,
  durationSecs,
  windowSecs,
  selectedDiamond,
  zoom,
  zoomSteps,
  zoomText,
  onSelect,
  onToggleSelect,
  onGestureStart,
  onTiming,
  onPlay,
  onScrub,
  onDuration,
  onToggleWatch,
  onAddKey,
  onDiamondJump,
  onDiamondDelete,
  onKeyframeMove,
  onKeyframeCommit,
  onToggleVisible,
  onToggleLocked,
  onDelete,
  onMoveZ,
  onReorder,
  onZoom,
  onZoomStep,
}: {
  docId: string;
  layers: DesignerLayer[];
  selectedId: string | null;
  multiIds: string[];
  playing: boolean;
  scrub: number;
  durationSecs: number;
  windowSecs: number;
  selectedDiamond: DiamondSel;
  zoom: number | 'fit';
  zoomSteps: number[];
  zoomText: string;
  onSelect: (id: string) => void;
  onToggleSelect: (id: string) => void;
  /** Dipanggil sekali di awal tiap drag gesture (untuk commit undo). */
  onGestureStart?: () => void;
  /** Set in-point (delay) & out-point sekaligus. out null = tampil sampai akhir. */
  onTiming: (layerId: string, delay: number, out: number | null) => void;
  onPlay: () => void;
  onScrub: (t: number) => void;
  onDuration: (secs: number) => void;
  onToggleWatch: (layerId: string, prop: KeyProp) => void;
  onAddKey: (layerId: string, prop: KeyProp) => void;
  onDiamondJump: (layerId: string, prop: KeyProp, t: number, keyId: string) => void;
  onDiamondDelete: (layerId: string, prop: KeyProp, keyId: string) => void;
  onKeyframeMove: (layerId: string, prop: KeyProp, keyId: string, t: number) => void;
  onKeyframeCommit: (layerId: string, prop: KeyProp, keyId: string) => void;
  onToggleVisible: (layerId: string) => void;
  onToggleLocked: (layerId: string) => void;
  onDelete: (layerId: string) => void;
  onMoveZ: (layerId: string, dir: 1 | -1) => void;
  onReorder: (dragId: string, targetId: string) => void;
  onZoom: (z: number | 'fit') => void;
  onZoomStep: (dir: 1 | -1) => void;
}) {
  const rulerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // Accordion grup properti per layer (kunci: `${layerId}:${groupId}`).
  // Default tertutup ala AE; state diingat selama sesi editor.
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  // Skala waktu timeline (1 = fit seluruh durasi; >1 = horizontal scroll).
  const [tlZoom, setTlZoom] = useState(1);
  // Lebar area track yang terlihat (scroll container - kolom kiri), diukur via RO.
  const [availW, setAvailW] = useState(0);

  useEffect(() => {
    setExpanded(new Set());
    setOpenGroups(new Set());
  }, [docId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.max(120, el.clientWidth - LEFT_W);
      setAvailW((prev) => (Math.abs(next - prev) < 1 ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Urutan tampil: paling atas = zIndex terbesar (paling depan), ala Photoshop/AE.
  const ordered = useMemo(() => [...layers].sort((a, b) => b.zIndex - a.zIndex), [layers]);

  const baseW = availW > 0 ? availW : 800;
  const trackW = Math.max(120, Math.round(baseW * tlZoom));
  const pxPerSec = trackW / Math.max(0.1, windowSecs);
  const playheadPx = (scrub / windowSecs) * trackW;

  const tickStep = useMemo(
    () => TICK_STEPS.find((s) => s * pxPerSec >= 68) ?? 60,
    [pxPerSec]
  );
  const ticks = useMemo(() => {
    const arr: number[] = [];
    const n = Math.floor(windowSecs / tickStep + 1e-6);
    for (let i = 0; i <= n; i++) arr.push(Math.round(i * tickStep * 1000) / 1000);
    return arr;
  }, [windowSecs, tickStep]);
  const minorTicks = useMemo(() => {
    const out: number[] = [];
    const mStep = tickStep / 5;
    if (mStep * pxPerSec < 5) return out;
    const n = Math.floor(windowSecs / mStep + 1e-6);
    for (let i = 0; i <= n; i++) {
      if (i % 5 === 0) continue;
      out.push(Math.round(i * mStep * 1000) / 1000);
    }
    return out;
  }, [windowSecs, tickStep, pxPerSec]);

  const tlZoomIdx = Math.max(0, TL_ZOOM_STEPS.indexOf(tlZoom));
  const zoomAnchorRef = useRef<number | null>(null);
  const zoomToIndex = (idx: number) => {
    const next = TL_ZOOM_STEPS[clamp(idx, 0, TL_ZOOM_STEPS.length - 1)];
    if (next === tlZoom) return;
    const el = scrollRef.current;
    if (el) {
      // Jangkar: posisi playhead relatif terhadap viewport tetap sama setelah zoom.
      const x = (scrub / windowSecs) * trackW;
      zoomAnchorRef.current = clamp((x - el.scrollLeft) / baseW, 0, 1);
    }
    setTlZoom(next);
  };
  useEffect(() => {
    const ratio = zoomAnchorRef.current;
    zoomAnchorRef.current = null;
    const el = scrollRef.current;
    if (ratio == null || !el) return;
    const maxScroll = Math.max(0, trackW - baseW);
    el.scrollLeft = clamp((scrub / windowSecs) * trackW - ratio * baseW, 0, maxScroll);
    // Hanya saat level zoom berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tlZoom]);

  // Ctrl/Cmd + scroll di area timeline = zoom skala waktu (native listener agar bisa preventDefault).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomToIndex(tlZoomIdx + (e.deltaY < 0 ? 1 : -1));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tlZoomIdx, tlZoom, scrub, windowSecs, trackW, baseW]);

  // Playhead auto-follow saat play (page-flip di tepi kanan) & reveal saat seek.
  const prevScrubRef = useRef(scrub);
  useEffect(() => {
    const prev = prevScrubRef.current;
    prevScrubRef.current = scrub;
    const el = scrollRef.current;
    if (!el || trackW <= baseW + 1 || Math.abs(scrub - prev) < 1e-6) return;
    const x = (scrub / windowSecs) * trackW;
    const maxScroll = Math.max(0, trackW - baseW);
    if (playing) {
      const pad = 18;
      let s = el.scrollLeft;
      if (x > s + baseW - pad) s = x - (baseW - pad);
      else if (x < s + pad) s = x - pad;
      const next = clamp(s, 0, maxScroll);
      if (Math.abs(next - el.scrollLeft) > 0.5) el.scrollLeft = next;
    } else if (x < el.scrollLeft + 6 || x > el.scrollLeft + baseW - 6) {
      el.scrollLeft = clamp(x - baseW * 0.3, 0, maxScroll);
    }
  }, [scrub, playing, trackW, baseW, windowSecs]);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const trackWidthPx = () => rulerRef.current?.getBoundingClientRect().width || 1;

  // Drag badan bar: geser span [in → out] bareng (durasi tetap).
  // Layer "sampai akhir" (out null): cukup geser in-point, tetap tampil sampai akhir
  // (kalau dipaksa punya out eksplisit, ujungnya bisa melewati durasi timeline).
  const startBlockDrag = (e: React.MouseEvent, layer: DesignerLayer) => {
    if (layer.locked || e.button !== 0) return;
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      onToggleSelect(layer.id);
      return;
    }
    onSelect(layer.id);
    onGestureStart?.();
    const startX = e.clientX;
    const delay0 = layer.delay ?? 0;
    const openEnded = layer.out == null;
    const out0 = layer.out ?? windowSecs;
    const dur0 = Math.max(0.2, out0 - delay0);
    const widthPx = trackWidthPx();
    let moved = false;
    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 3) return;
      moved = true;
      const dt = (dx / widthPx) * windowSecs;
      // Span tidak boleh melewati ujung timeline saat drag: kalau window ikut melebar
      // di tengah gesture, skala px→detik berubah dan ujung bar jadi tidak sejajar kursor.
      // (Untuk memperpanjang timeline, pakai kontrol Durasi.)
      if (openEnded) {
        const d = round1(clamp(delay0 + dt, 0, Math.max(0, windowSecs - 0.3)));
        onTiming(layer.id, d, null);
        setHint(`${layer.name}  in ${d.toFixed(1)}s → akhir`);
        return;
      }
      const d = round1(clamp(delay0 + dt, 0, Math.max(0, windowSecs - dur0)));
      const o = round1(Math.min(windowSecs, d + dur0));
      onTiming(layer.id, d, o);
      setHint(`${layer.name}  in ${d.toFixed(1)}s → out ${o.toFixed(1)}s  (${(o - d).toFixed(1)}s)`);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (moved) setHint(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Drag tepi kiri bar: trim in-point (delay), out-point tetap.
  const startInDrag = (e: React.MouseEvent, layer: DesignerLayer) => {
    if (layer.locked || e.button !== 0) return;
    e.stopPropagation();
    onSelect(layer.id);
    onGestureStart?.();
    const startX = e.clientX;
    const delay0 = layer.delay ?? 0;
    const out0 = layer.out;
    // Batas atas tetap di dalam window saat gesture (lihat catatan di startBlockDrag).
    const maxD = Math.max(
      0,
      out0 != null ? Math.min(out0 - 0.2, windowSecs - 0.2) : windowSecs - 0.3
    );
    const widthPx = trackWidthPx();
    let moved = false;
    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 2) return;
      moved = true;
      const dt = (dx / widthPx) * windowSecs;
      const d = round1(clamp(delay0 + dt, 0, maxD));
      onTiming(layer.id, d, out0);
      setHint(`${layer.name}  in ${d.toFixed(1)}s → ${out0 != null ? `out ${out0.toFixed(1)}s  (${(out0 - d).toFixed(1)}s)` : 'akhir'}`);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (moved) setHint(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Drag tepi kanan bar: trim out-point (durasi tampil).
  const startOutDrag = (e: React.MouseEvent, layer: DesignerLayer) => {
    if (layer.locked || e.button !== 0) return;
    e.stopPropagation();
    onSelect(layer.id);
    onGestureStart?.();
    const startX = e.clientX;
    const delay0 = layer.delay ?? 0;
    const out0 = layer.out ?? windowSecs;
    const widthPx = trackWidthPx();
    let moved = false;
    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 2) return;
      moved = true;
      const dt = (dx / widthPx) * windowSecs;
      // Trim-out berhenti di ujung window (durasi timeline); perpanjang Durasi dulu untuk lebih jauh.
      const o = round1(clamp(out0 + dt, Math.min(windowSecs, delay0 + 0.2), windowSecs));
      onTiming(layer.id, delay0, o);
      setHint(`${layer.name}  in ${delay0.toFixed(1)}s → out ${o.toFixed(1)}s  (${(o - delay0).toFixed(1)}s)`);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (moved) setHint(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Scrub playhead lewat ruler (klik / drag).
  const scrubFromClientX = (clientX: number) => {
    const r = rulerRef.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    const t = clamp(((clientX - r.left) / r.width) * windowSecs, 0, windowSecs);
    onScrub(Math.round(t * 100) / 100);
  };

  const onRulerDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    scrubFromClientX(e.clientX);
    const onMove = (ev: MouseEvent) => scrubFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Drag diamond: pindahkan keyframe ke detik lain. Klik tanpa geser = lompat seeker.
  const startDiamondDrag = (e: React.MouseEvent, layer: DesignerLayer, prop: KeyProp, key: Keyframe) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onGestureStart?.();
    const startX = e.clientX;
    const t0 = key.t;
    const widthPx = trackWidthPx();
    let moved = false;
    const onMove = (ev: MouseEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) < 3) return;
      moved = true;
      const dt = ((ev.clientX - startX) / widthPx) * windowSecs;
      // Keyframe dibatasi 0..windowSecs supaya window tidak melebar di tengah drag.
      const nt = Math.min(windowSecs, Math.round(clamp(t0 + dt, 0, windowSecs) * 100) / 100);
      onKeyframeMove(layer.id, prop, key.id, nt);
      setHint(`${propMetaLabel(prop)}  keyframe ${nt.toFixed(2)}s`);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (!moved) onDiamondJump(layer.id, prop, key.t, key.id);
      else {
        setHint(null);
        onKeyframeCommit(layer.id, prop, key.id);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const leftBg = (sel: boolean, idx: number) =>
    sel
      ? 'bg-[#1b3a50] hover:bg-[#204560]'
      : idx % 2
        ? 'bg-[#141414] hover:bg-[#1c1c1c]'
        : 'bg-[#111111] hover:bg-[#1a1a1a]';
  const laneBg = (sel: boolean, idx: number) =>
    sel ? 'bg-[#12222e]' : idx % 2 ? 'bg-[#101010]' : 'bg-[#131313]';

  // Area di luar durasi timeline (muncul saat konten melebihi durasi).
  const outShade =
    durationSecs < windowSecs - 0.001 ? (
      <div
        className="pointer-events-none absolute top-0 bottom-0 right-0 border-l border-white/10 bg-black/25"
        style={{ left: `${(durationSecs / windowSecs) * 100}%` }}
      />
    ) : null;
  const gridLines = ticks.map((t) => (
    <div
      key={'g' + t}
      className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/[0.045]"
      style={{ left: `${(t / windowSecs) * 100}%` }}
    />
  ));

  return (
    <div className="tl-root bg-[#121212] border border-white/5 rounded-none p-3 h-full flex flex-col min-h-0 select-none">
      {/* Transport + kontrol */}
      <div className="flex items-center gap-x-2.5 gap-y-1.5 flex-wrap shrink-0 pb-2 mb-1.5 border-b border-white/5">
        <button
          type="button"
          onClick={onPlay}
          title={playing ? 'Jeda (spasi)' : 'Putar dari playhead (spasi)'}
          className="flex items-center gap-1.5 btn-primary text-[11px] font-black px-3 py-1.5 rounded-md"
        >
          {playing ? <FaPause className="w-3 h-3" /> : <FaPlay className="w-3 h-3" />} {playing ? 'Pause' : 'Play'}
        </button>
        <div className="flex items-baseline gap-1.5 font-mono tabular-nums" title="Waktu playhead / total durasi tampilan">
          <span className="text-[15px] font-bold leading-none text-white">{fmtClock(scrub)}</span>
          <span className="text-[10px] leading-none text-gray-500">/ {fmtClock(windowSecs)}</span>
        </div>
        <span className="text-[10px] font-mono text-[#8ecbf5] truncate min-w-0 max-w-[340px]" title={hint ?? undefined}>
          {hint ?? ''}
        </span>

        <div className="ml-auto flex items-center gap-x-3 gap-y-1.5 flex-wrap">
          {/* Zoom canvas */}
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <span className="text-[9px] font-black uppercase tracking-widest text-gray-500 mr-0.5">Canvas</span>
            <button type="button" onClick={() => onZoomStep(-1)} title="Perkecil canvas" className={TL_ICON_BTN}><FaMinus className="w-2.5 h-2.5" /></button>
            <select
              value={String(zoom)}
              onChange={(e) => onZoom(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
              title="Level zoom canvas"
              className="bg-black/40 border border-white/10 rounded px-1 py-0.5 text-[10px] text-white outline-none"
            >
              {zoomSteps.map((z) => (
                <option key={z} value={String(z)}>{z}%</option>
              ))}
              <option value="fit">Fit</option>
            </select>
            <button type="button" onClick={() => onZoomStep(1)} title="Perbesar canvas" className={TL_ICON_BTN}><FaPlus className="w-2.5 h-2.5" /></button>
            <span className="text-[10px] text-gray-500 tabular-nums w-[72px]">{zoomText}</span>
          </div>

          {/* Panjang timeline */}
          <div className="flex items-center gap-1">
            <span className="text-[9px] font-black uppercase tracking-widest text-gray-500 mr-0.5">Durasi</span>
            <button
              type="button"
              onClick={() => onDuration(Math.max(TIMELINE_MIN_SECS, Math.min(TIMELINE_MAX_SECS, durationSecs - 2)))}
              title="Perpendek timeline 2 detik"
              className={TL_ICON_BTN}
            >
              <FaMinus className="w-2.5 h-2.5" />
            </button>
            <input
              type="number"
              min={TIMELINE_MIN_SECS}
              max={TIMELINE_MAX_SECS}
              value={durationSecs}
              onChange={(e) => {
                const n = Math.round(Number(e.target.value));
                if (isNaN(n)) return;
                onDuration(clamp(n, TIMELINE_MIN_SECS, TIMELINE_MAX_SECS));
              }}
              title="Panjang timeline (detik) - bisa diketik langsung"
              className="w-12 bg-black/40 border border-white/10 rounded px-1 py-0.5 text-[11px] text-white text-center outline-none focus:border-[#3b9fe0]"
            />
            <button
              type="button"
              onClick={() => onDuration(Math.max(TIMELINE_MIN_SECS, Math.min(TIMELINE_MAX_SECS, durationSecs + 2)))}
              title="Perpanjang timeline 2 detik"
              className={TL_ICON_BTN}
            >
              <FaPlus className="w-2.5 h-2.5" />
            </button>
            <span className="text-[10px] text-gray-500">dtk</span>
          </div>

          {/* Skala waktu timeline (zoom horizontal) */}
          <div className="flex items-center gap-1" title="Skala waktu timeline (zoom horizontal) - playhead jadi jangkar">
            <span className="text-[9px] font-black uppercase tracking-widest text-gray-500 mr-0.5">Skala</span>
            <button type="button" onClick={() => zoomToIndex(tlZoomIdx - 1)} disabled={tlZoomIdx <= 0} title="Zoom waktu keluar" className={TL_ICON_BTN}>
              <FaMinus className="w-2.5 h-2.5" />
            </button>
            <input
              type="range"
              min={0}
              max={TL_ZOOM_STEPS.length - 1}
              step={1}
              value={tlZoomIdx}
              onChange={(e) => zoomToIndex(Number(e.target.value))}
              title={`Skala waktu ${tlZoom}×`}
              className="w-20 h-1 accent-[#3b9fe0] cursor-pointer"
            />
            <button type="button" onClick={() => zoomToIndex(tlZoomIdx + 1)} disabled={tlZoomIdx >= TL_ZOOM_STEPS.length - 1} title="Zoom waktu masuk" className={TL_ICON_BTN}>
              <FaPlus className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              onClick={() => zoomToIndex(0)}
              title="Muat seluruh timeline (fit)"
              className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-1 rounded transition-colors ${
                tlZoomIdx === 0 ? 'bg-white/5 text-gray-500' : 'bg-[#3b9fe0]/20 text-[#8ecbf5] hover:bg-[#3b9fe0]/30'
              }`}
            >
              Fit
            </button>
            <span className="text-[10px] text-gray-500 tabular-nums w-8">{Number(tlZoom.toFixed(2))}×</span>
          </div>
        </div>
      </div>

      {/* Area scroll: ruler sticky di atas, kolom kiri sticky di kiri */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-auto custom-scrollbar bg-[#0f0f0f] border border-white/5 rounded-none">
        <div className="relative min-h-full" style={{ width: LEFT_W + trackW }}>
          {/* Ruler detik - area scrub playhead */}
          <div className="sticky top-0 z-30 flex bg-[#171717] border-b border-white/10" style={{ height: RULER_H }}>
            <div
              className="sticky left-0 z-40 shrink-0 flex items-center gap-1.5 px-2 bg-[#171717] border-r border-white/10"
              style={{ width: LEFT_W }}
            >
              <span className="text-[9px] font-black uppercase tracking-widest text-gray-500">Layer</span>
              <span className="text-[9px] text-gray-600">•</span>
              <span className="text-[9px] text-gray-600">{ordered.length} item</span>
              <span className="ml-auto text-[9px] text-gray-600" title="Drag bar = geser span, tepi bar = trim in / out">
                in / out
              </span>
            </div>
            <div
              ref={rulerRef}
              onMouseDown={onRulerDown}
              title="Drag untuk scrub playhead"
              className="relative cursor-ew-resize"
              style={{ width: trackW }}
            >
              {outShade}
              {minorTicks.map((t) => (
                <div
                  key={'mn' + t}
                  className="pointer-events-none absolute bottom-0 h-[4px] w-px bg-white/20"
                  style={{ left: `${(t / windowSecs) * 100}%` }}
                />
              ))}
              {ticks.map((t) => (
                <div
                  key={'mj' + t}
                  className="pointer-events-none absolute top-0 bottom-0"
                  style={{ left: `${(t / windowSecs) * 100}%` }}
                >
                  <div className="absolute bottom-0 left-0 h-[8px] w-px bg-white/40" />
                  {t / windowSecs <= 0.94 && (
                    <span className="absolute left-[4px] top-[3px] text-[9px] leading-none font-mono text-gray-400 whitespace-nowrap">
                      {fmtTick(t)}
                    </span>
                  )}
                </div>
              ))}
              {/* Playhead: garis + kepala marker ala AE */}
              <div className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-[#3b9fe0]" style={{ left: playheadPx }} />
              <div
                className="pointer-events-none absolute top-0 z-20 -translate-x-1/2 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]"
                style={{ left: playheadPx }}
              >
                <div className="h-[13px] w-[13px] bg-[#3b9fe0]" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 60%, 50% 100%, 0 60%)' }} />
              </div>
            </div>
          </div>

          {ordered.length === 0 && (
            <div className="flex" style={{ height: 96 }}>
              <div className="sticky left-0 z-20 shrink-0 bg-[#111111] border-r border-white/5" style={{ width: LEFT_W }} />
              <div className="flex items-center justify-center text-[11px] text-gray-500" style={{ width: trackW }}>
                Belum ada layer — tambahkan dari toolbar kiri.
              </div>
            </div>
          )}

          {ordered.map((l, li) => {
            const delay = l.delay ?? 0;
            const end = l.out ?? windowSecs;
            const barLeftPct = clamp((delay / windowSecs) * 100, 0, 100);
            const barEndPct = clamp((Math.max(end, delay) / windowSecs) * 100, 0, 100);
            const barWidthPct = Math.min(100 - barLeftPct, Math.max(0.9, barEndPct - barLeftPct));
            const active = selectedId === l.id || multiIds.includes(l.id);
            const open = expanded.has(l.id);
            const TypeIcon = TYPE_ICONS[l.type] ?? FaSquare;
            const rgb = AE_LABEL_RGB[hashId(l.id) % AE_LABEL_RGB.length];
            const rgbCss = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
            const spanDur = Math.max(0.01, end - delay);
            const dur = animSeconds(l.animIn);
            const animHead = dur > 0 ? Math.min(1, dur / spanDur) : 0;
            const tailA = active ? 0.62 : 0.42;
            const headA = active ? 0.95 : 0.78;
            const barBg = !l.visible
              ? `repeating-linear-gradient(135deg, ${rgba(rgb, 0.28)} 0 4px, ${rgba(rgb, 0.09)} 4px 8px)`
              : animHead > 0
                ? `linear-gradient(to right, ${rgba(rgb, headA)} ${(animHead * 100).toFixed(1)}%, ${rgba(rgb, tailA)} ${(animHead * 100).toFixed(1)}%)`
                : rgba(rgb, tailA);
            const groups = propGroupsForLayer(l.type)
              .map((g) => ({ ...g, props: g.props.filter((propId) => propId !== 'size' || !isAutoTextLayer(l)) }))
              .filter((g) => g.props.length > 0);
            // Ringkasan keyframe di bar layer saat properti tertutup (unik per waktu).
            // Hanya key di dalam span tampil; posisinya di-clamp 10px masuk dari tepi bar
            // supaya tidak tertutup handle trim (7px) di in/out-point.
            const spanStartPx = (delay / windowSecs) * trackW;
            const spanEndPx = (Math.min(end, windowSecs) / windowSecs) * trackW;
            const markLo = spanStartPx + 10;
            const markHi = spanEndPx - 10;
            const summaryKeys: Array<{ prop: KeyProp; key: Keyframe; leftPct: number }> = [];
            if (!open) {
              const seen = new Set<number>();
              const spanCap = Math.min(end, windowSecs);
              for (const [prop, arr] of Object.entries(l.keyframes ?? {}) as Array<[KeyProp, Keyframe[]]>) {
                for (const k of arr ?? []) {
                  if (k.t < delay - 0.001 || k.t > spanCap + 0.001) continue;
                  const bucket = Math.round(k.t * 100);
                  if (seen.has(bucket)) continue;
                  seen.add(bucket);
                  const kPx = (k.t / windowSecs) * trackW;
                  const markPx = markHi >= markLo ? clamp(kPx, markLo, markHi) : (spanStartPx + spanEndPx) / 2;
                  summaryKeys.push({ prop, key: k, leftPct: clamp((markPx / trackW) * 100, 0.5, 99.5) });
                }
              }
            }
            const lLeftCls = leftBg(active, li);
            const lLaneCls = laneBg(active, li);
            return (
              <div key={l.id}>
                {/* Baris layer */}
                <div className="flex" style={{ height: ROW_H }}>
                  <div
                    className={`group sticky left-0 z-20 shrink-0 flex items-center gap-1 pl-1.5 pr-1 border-r border-white/5 cursor-grab active:cursor-grabbing transition-colors ${lLeftCls} ${
                      dropTarget === l.id ? 'ring-2 ring-inset ring-[#3b9fe0]' : ''
                    }`}
                    style={{ width: LEFT_W }}
                    onClick={(e) => ((e.ctrlKey || e.metaKey || e.shiftKey) ? onToggleSelect(l.id) : onSelect(l.id))}
                    draggable
                    title="Drag untuk susun ulang (z-order)"
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', l.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dropTarget !== l.id) setDropTarget(l.id);
                    }}
                    onDragLeave={() => setDropTarget((t) => (t === l.id ? null : t))}
                    onDrop={(e) => {
                      e.preventDefault();
                      const dragId = e.dataTransfer.getData('text/plain');
                      setDropTarget(null);
                      if (dragId && dragId !== l.id) onReorder(dragId, l.id);
                    }}
                    onDragEnd={() => setDropTarget(null)}
                  >
                    <FaGripVertical className="w-3 h-3 text-gray-600 shrink-0" />
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); toggleExpand(l.id); }}
                      className="text-gray-400 hover:text-white p-0.5 shrink-0"
                      title={open ? 'Tutup properti' : 'Buka properti'}
                    >
                      {open ? <FaCaretDown className="w-3 h-3" /> : <FaCaretRight className="w-3 h-3" />}
                    </button>
                    <span className="w-[3px] h-4 rounded-full shrink-0" style={{ backgroundColor: rgbCss }} title="Label warna layer" />
                    <span title={`Layer ${l.type}`} className="text-gray-300 bg-white/10 rounded-sm p-1 shrink-0">
                      <TypeIcon className="w-3 h-3" />
                    </span>
                    <span
                      className={`flex-1 min-w-0 truncate text-[11px] font-semibold ${
                        active ? 'text-white' : l.visible ? 'text-gray-300' : 'text-gray-500 line-through'
                      }`}
                      title={l.name}
                    >
                      {l.name}
                    </span>
                    {l.maskSource && (
                      <span
                        className="text-gray-300 shrink-0"
                        title={`Mask ← ${ordered.find((x) => x.id === l.maskSource)?.name ?? '(sumber hilang)'}`}
                      >
                        <FaLink className="w-3 h-3" />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onToggleVisible(l.id); }}
                      className={`shrink-0 p-0.5 ${l.visible ? 'text-gray-400 hover:text-white' : 'text-gray-600 hover:text-gray-300'}`}
                      title={l.visible ? 'Sembunyikan layer' : 'Tampilkan layer'}
                    >
                      {l.visible ? <FaEye className="w-3 h-3" /> : <FaEyeSlash className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onToggleLocked(l.id); }}
                      className={`shrink-0 p-0.5 ${l.locked ? 'text-[#8ecbf5]' : 'text-gray-400 hover:text-white'}`}
                      title={l.locked ? 'Buka kunci layer' : 'Kunci layer'}
                    >
                      {l.locked ? <FaLock className="w-3 h-3" /> : <FaUnlock className="w-3 h-3" />}
                    </button>
                    <span className={`${active ? 'flex' : 'hidden group-hover:flex'} items-center shrink-0`}>
                      <button type="button" onClick={(e) => { e.stopPropagation(); onMoveZ(l.id, 1); }} className="text-gray-500 hover:text-white p-0.5" title="Naik (lebih depan)"><FaChevronUp className="w-3 h-3" /></button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); onMoveZ(l.id, -1); }} className="text-gray-500 hover:text-white p-0.5" title="Turun (lebih belakang)"><FaChevronDown className="w-3 h-3" /></button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); onDelete(l.id); }} className="text-gray-500 hover:text-red-400 p-0.5" title="Hapus layer"><FaTrash className="w-3 h-3" /></button>
                    </span>
                  </div>

                  {/* Lane waktu layer */}
                  <div className={`relative ${lLaneCls}`} style={{ width: trackW }}>
                    {outShade}
                    {gridLines}
                    {/* Bar durasi tampil [in → out]; kepala lebih terang = porsi animasi masuk */}
                    <div
                      onMouseDown={(e) => startBlockDrag(e, l)}
                      title={`${l.name} — tampil ${delay.toFixed(1)}s → ${l.out != null ? `${l.out.toFixed(1)}s` : 'akhir'} • drag = geser span, tepi = trim in/out`}
                      className={`absolute top-1 bottom-1 z-0 rounded-[3px] transition-[filter] hover:brightness-110 ${
                        l.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                      }`}
                      style={{
                        left: `${barLeftPct}%`,
                        width: `${barWidthPct}%`,
                        background: barBg,
                        boxShadow: active ? 'inset 0 0 0 1px rgba(255,255,255,0.9)' : 'inset 0 0 0 1px rgba(0,0,0,0.25)',
                      }}
                    />
                    {/* Handle trim: kiri = in-point, kanan = out-point.
                        z-20 = di atas ringkasan diamond (z-10) supaya trim di tepi bar
                        tetap bisa diklik walau ada keyframe tepat di in/out-point. */}
                    {!l.locked && (
                      <>
                        <div
                          onMouseDown={(e) => startInDrag(e, l)}
                          title={`Trim in-point ${l.name} (sekarang ${delay.toFixed(1)}s)`}
                          className="absolute top-1 bottom-1 z-20 w-[7px] cursor-ew-resize rounded-l-[3px] bg-white/70 hover:bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
                          style={{ left: `${barLeftPct}%` }}
                        />
                        <div
                          onMouseDown={(e) => startOutDrag(e, l)}
                          title={`Trim out-point ${l.name} (sekarang ${l.out != null ? `${l.out.toFixed(1)}s` : 'akhir'})`}
                          className="absolute top-1 bottom-1 z-20 w-[7px] cursor-ew-resize rounded-r-[3px] bg-white/70 hover:bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
                          style={{ left: `${barEndPct}%`, transform: 'translateX(-100%)' }}
                        />
                      </>
                    )}
                    {/* Ringkasan keyframe di bar (saat properti tertutup): klik = lompat */}
                    {summaryKeys.map(({ prop, key, leftPct }) => (
                      <button
                        key={prop + key.id}
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDiamondJump(l.id, prop, key.t, key.id);
                        }}
                        title={`Keyframe ${key.t.toFixed(2)}s • ${propMetaLabel(prop)} — klik untuk lompat ke keyframe`}
                        className="absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 p-[3px] cursor-pointer"
                        style={{ left: `${leftPct}%` }}
                      >
                        <span className="block w-[6px] h-[6px] rotate-45 bg-white border border-black/60 pointer-events-none" />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Baris properti (twirl terbuka) - dikelompokkan accordion ala AE
                    (Transform / Teks / Gaya / Sumber). Grup tertutup tetap menampilkan
                    ringkasan keyframe di lane supaya mudah dilompati. */}
                {open && (
                  <div>
                    {groups.map((g) => {
                      const gKey = `${l.id}:${g.id}`;
                      const gOpen = openGroups.has(gKey);
                      const keyCount = g.props.reduce((m, propId) => m + getKeys(l, propId).length, 0);
                      const armedCount = g.props.filter((propId) => isArmed(l, propId)).length;
                      const groupKeys: Array<{ prop: KeyProp; key: Keyframe; leftPct: number }> = [];
                      if (!gOpen) {
                        const seen = new Set<number>();
                        const spanCap = Math.min(end, windowSecs);
                        for (const propId of g.props) {
                          for (const k of getKeys(l, propId)) {
                            if (k.t < delay - 0.001 || k.t > spanCap + 0.001) continue;
                            const bucket = Math.round(k.t * 100);
                            if (seen.has(bucket)) continue;
                            seen.add(bucket);
                            groupKeys.push({
                              prop: propId,
                              key: k,
                              leftPct: clamp((k.t / windowSecs) * 100, 0.4, 99.6),
                            });
                          }
                        }
                      }
                      return (
                        <div key={gKey} data-tl-group={g.id} data-tl-group-open={gOpen ? '1' : '0'}>
                          {/* Header grup (accordion) */}
                          <div className="flex" style={{ height: GROUP_H }}>
                            <div
                              role="button"
                              aria-expanded={gOpen}
                              onClick={() => toggleGroup(gKey)}
                              title={`${g.label} — klik untuk ${gOpen ? 'tutup' : 'buka'} grup properti`}
                              className={`sticky left-0 z-20 shrink-0 flex items-center gap-1 pl-9 pr-2 border-r border-white/5 cursor-pointer select-none ${lLeftCls}`}
                              style={{ width: LEFT_W }}
                            >
                              <span className="text-gray-500 shrink-0">
                                {gOpen ? <FaCaretDown className="w-2.5 h-2.5" /> : <FaCaretRight className="w-2.5 h-2.5" />}
                              </span>
                              <span className="text-[9px] font-black uppercase tracking-widest text-gray-400 flex-1 truncate">
                                {g.label}
                              </span>
                              {keyCount > 0 && (
                                <span
                                  className="text-[9px] font-mono tabular-nums text-[#8ecbf5]"
                                  title={`${keyCount} keyframe di grup ${g.label}`}
                                >
                                  {keyCount}
                                </span>
                              )}
                              {armedCount > 0 && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-[#3b9fe0] shrink-0"
                                  title={`${armedCount} stopwatch aktif`}
                                />
                              )}
                            </div>
                            <div
                              onClick={() => toggleGroup(gKey)}
                              title={`${g.label} — klik untuk ${gOpen ? 'tutup' : 'buka'} grup`}
                              className={`relative cursor-pointer ${lLaneCls}`}
                              style={{ width: trackW }}
                            >
                              {outShade}
                              {gridLines}
                              <div className="pointer-events-none absolute inset-x-0 top-[3px] bottom-[3px] bg-white/[0.02] border-y border-white/[0.04]" />
                              {groupKeys.map(({ prop, key, leftPct }) => (
                                <button
                                  key={prop + key.id}
                                  type="button"
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDiamondJump(l.id, prop, key.t, key.id);
                                  }}
                                  title={`Keyframe ${key.t.toFixed(2)}s • ${propMetaLabel(prop)} (grup ${g.label}) — klik untuk lompat`}
                                  className="absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 p-[4px] cursor-pointer"
                                  style={{ left: `${leftPct}%` }}
                                >
                                  <span className="block w-[5px] h-[5px] rotate-45 bg-[#8ecbf5]/80 border border-black/60 pointer-events-none" />
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Properti di dalam grup (hanya saat grup terbuka) */}
                          {gOpen && g.props.map((propId) => {
                            const p = KEY_PROP_LIST.find((x) => x.id === propId)!;
                            const armed = isArmed(l, p.id);
                            const keys = getKeys(l, p.id);
                            const hasKeyHere = keys.some((k) => Math.abs(k.t - scrub) < 0.051);
                            const valueTxt = propValueText(l, p.id, scrub);
                            return (
                              <div key={p.id} className="flex" style={{ height: PROP_H }}>
                                <div
                                  className={`sticky left-0 z-20 shrink-0 flex items-center gap-1 pl-[50px] pr-2 border-r border-white/5 ${lLeftCls}`}
                                  style={{ width: LEFT_W }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => onToggleWatch(l.id, p.id)}
                                    title={armed ? 'Matikan stopwatch (hapus semua keyframe properti ini)' : 'Nyalakan stopwatch (rekam keyframe)'}
                                    className={`p-1 rounded transition-colors ${
                                      armed ? 'text-white bg-[#3b9fe0]/30' : 'text-gray-600 hover:text-gray-300 hover:bg-white/5'
                                    }`}
                                  >
                                    <FaStopwatch className="w-2.5 h-2.5" />
                                  </button>
                                  <span className={`text-[10px] flex-1 truncate ${armed ? 'text-gray-200' : 'text-gray-400'}`}>{p.label}</span>
                                  <button
                                    type="button"
                                    onClick={() => onAddKey(l.id, p.id)}
                                    title={
                                      hasKeyHere
                                        ? `Keyframe ${p.label} sudah ada di ${scrub.toFixed(2)}s`
                                        : `Tambah keyframe ${p.label} di ${scrub.toFixed(2)}s`
                                    }
                                    className={`p-1 rounded transition-colors ${
                                      hasKeyHere ? 'text-[#8ecbf5]' : 'text-gray-600 hover:text-white hover:bg-white/5'
                                    }`}
                                  >
                                    <FaDiamond className="w-2.5 h-2.5" />
                                  </button>
                                  <span className="text-[9px] font-mono text-gray-500 w-[56px] text-right truncate" title={valueTxt}>
                                    {valueTxt}
                                  </span>
                                </div>
                                <div className={`relative ${lLaneCls}`} style={{ width: trackW }}>
                                  {outShade}
                                  {gridLines}
                                  {keys.map((k) => {
                                    const sel =
                                      selectedDiamond?.layerId === l.id &&
                                      selectedDiamond?.prop === p.id &&
                                      selectedDiamond?.keyId === k.id;
                                    const atPlayhead = Math.abs(k.t - scrub) < 0.051;
                                    return (
                                      <button
                                        key={k.id}
                                        type="button"
                                        onMouseDown={(e) => startDiamondDrag(e, l, p.id, k)}
                                        onDoubleClick={(e) => {
                                          e.stopPropagation();
                                          onDiamondDelete(l.id, p.id, k.id);
                                        }}
                                        title={`Keyframe ${k.t.toFixed(2)}s • ${EASE_OPTIONS.find((o) => o.id === (k.ease ?? 'linear'))?.label ?? ''} — drag = pindahkan, klik = lompat, double-click = hapus`}
                                        className="absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 p-[5px] cursor-ew-resize"
                                        style={{ left: `${clamp((k.t / windowSecs) * 100, 0.4, 99.6)}%` }}
                                      >
                                        <FaDiamond
                                          className={`w-2.5 h-2.5 pointer-events-none ${
                                            sel
                                              ? 'text-white drop-shadow-[0_0_5px_rgba(255,255,255,0.9)]'
                                              : atPlayhead
                                                ? 'text-[#8ecbf5]'
                                                : 'text-gray-300 hover:text-white'
                                          }`}
                                        />
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* Playhead melintasi semua track (di bawah kolom kiri & ruler yang sticky) */}
          <div className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-[#3b9fe0]/90" style={{ left: LEFT_W + playheadPx }} />
        </div>
      </div>
    </div>
  );
}
